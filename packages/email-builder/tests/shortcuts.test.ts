import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import EmailBuilder from '../src/components/EmailBuilder.vue'
import { createBlock, createDocument, createRow, type EmailDocument } from '../src/schema'

function setup() {
  const doc = createDocument()
  for (let i = 0; i < 2; i++) {
    const row = createRow([100])
    const heading = createBlock('heading')
    if (heading.type === 'heading') heading.text = `H${i}`
    row.columns[0].blocks.push(heading)
    doc.rows.push(row)
  }
  const wrapper = mount(EmailBuilder, { props: { design: doc }, attachTo: document.body })
  const design = () => (wrapper.vm as unknown as { getDesign(): EmailDocument }).getDesign()
  const texts = () => design().rows.map((r) => r.columns[0].blocks.map((b) => (b.type === 'heading' ? b.text : b.type)))
  const press = (key: string, meta = false, selector = '.vmd-canvas-area') =>
    wrapper.get(selector).trigger('keydown', { key, metaKey: meta })
  return { wrapper, design, texts, press }
}

describe('canvas shortcuts', () => {
  it('copies and pastes a block after the selected block', async () => {
    const { wrapper, texts, press } = setup()
    await wrapper.findAll('.vmd-block')[0].trigger('click')
    await press('c', true)
    await wrapper.findAll('.vmd-block')[1].trigger('click')
    await press('v', true)
    expect(texts()).toEqual([['H0'], ['H1', 'H0']])
    wrapper.unmount()
  })

  it('cuts a row and pastes it at the end, one undo step each', async () => {
    const { wrapper, texts, press } = setup()
    await wrapper.findAll('.vmd-row')[0].trigger('click')
    await press('x', true)
    expect(texts()).toEqual([['H1']])
    await press('v', true)
    expect(texts()).toEqual([['H1'], ['H0']])
    await press('z', true)
    expect(texts()).toEqual([['H1']])
    wrapper.unmount()
  })

  it('duplicates, deletes and deselects', async () => {
    const { wrapper, texts, press } = setup()
    await wrapper.findAll('.vmd-block')[0].trigger('click')
    await press('d', true)
    expect(texts()).toEqual([['H0', 'H0'], ['H1']])
    await press('Delete')
    expect(texts()).toEqual([['H0'], ['H1']])
    await wrapper.findAll('.vmd-block')[0].trigger('click')
    await press('Escape')
    await press('Delete')
    expect(texts()).toEqual([['H0'], ['H1']])
    wrapper.unmount()
  })

  it('ignores destructive keys pressed outside the canvas', async () => {
    const { wrapper, texts, press } = setup()
    await wrapper.findAll('.vmd-block')[0].trigger('click')
    await press('Backspace', false, '.vmd-rail button')
    expect(texts()).toEqual([['H0'], ['H1']])
    wrapper.unmount()
  })

  it('makes the canvas focusable so shortcuts work after a click', () => {
    const { wrapper } = setup()
    expect(wrapper.get('.vmd-canvas-area').attributes('tabindex')).toBe('-1')
    wrapper.unmount()
  })
})
