import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import EmailBuilder from '../src/components/EmailBuilder.vue'
import { createLocalSavedBlocks, type SavedBlock, type SavedBlocksOptions } from '../src/savedBlocks'
import { createBlock, createDocument, createRow, type EmailDocument } from '../src/schema'

type Vm = { getDesign(): EmailDocument }
function design(): EmailDocument {
  const doc = createDocument()
  const row = createRow([100])
  row.columns[0].blocks.push(createBlock('heading'))
  doc.rows.push(row)
  return doc
}
const flushTransition = async () => { await flushPromises(); await new Promise((r) => setTimeout(r)); await flushPromises() }

describe('saved blocks', () => {
  beforeEach(() => localStorage.clear())

  it('round-trips items through localStorage and ignores malformed entries', async () => {
    const saved = createLocalSavedBlocks('k')
    const item: SavedBlock = { id: 'a', name: 'Header', kind: 'row', content: createRow([100]) }
    await saved.save(item)
    expect(await saved.list()).toEqual([item])
    localStorage.setItem('k', JSON.stringify([item, { id: 'b', name: 'Bad', kind: 'block', content: { type: 'nope' } }]))
    expect(await saved.list()).toEqual([item])
    await saved.delete('a')
    expect(await saved.list()).toEqual([])
  })

  it('refuses to overwrite storage it cannot read', async () => {
    localStorage.setItem('k', '{broken')
    const saved = createLocalSavedBlocks('k')
    await expect(async () => saved.save({ id: 'a', name: 'x', kind: 'row', content: createRow([100]) })).rejects.toThrow()
    expect(localStorage.getItem('k')).toBe('{broken')
  })

  it('saves the selected row and inserts it again with fresh ids', async () => {
    vi.spyOn(window, 'prompt').mockReturnValue(' Header ')
    const wrapper = mount(EmailBuilder, { props: { design: design(), savedBlocks: createLocalSavedBlocks('k') } })
    await wrapper.get('.vmd-row').trigger('click')
    await flushTransition()
    await wrapper.get('[data-action="save-block"]').trigger('click')
    await flushPromises()
    await wrapper.get('[data-tab="blocks"]').trigger('click')
    await flushTransition()
    const entry = wrapper.get('[data-saved-block]')
    expect(entry.text()).toContain('Header')
    await entry.get('[data-action="insert-saved"]').trigger('click')

    const { rows } = (wrapper.vm as unknown as Vm).getDesign()
    expect(rows).toHaveLength(2)
    const ids = rows.flatMap((r) => [r.id, ...r.columns.flatMap((c) => [c.id, ...c.blocks.map((b) => b.id)])])
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('hides the feature without the option and reports storage errors', async () => {
    const plain = mount(EmailBuilder, { props: { design: design() } })
    await plain.get('.vmd-row').trigger('click')
    await flushTransition()
    expect(plain.find('[data-action="save-block"]').exists()).toBe(false)

    const savedBlocks: SavedBlocksOptions = {
      list: () => Promise.reject(new Error('offline')), save: async () => {}, delete: async () => {},
    }
    const failing = mount(EmailBuilder, { props: { savedBlocks } })
    await failing.get('[data-tab="blocks"]').trigger('click')
    await flushTransition()
    expect(failing.get('.vmd-saved [role="alert"]').text()).toBe('Could not load or change saved blocks.')
  })
})
