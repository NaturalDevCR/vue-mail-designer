import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { version } from '../package.json'
import EmailBuilder from '../src/components/EmailBuilder.vue'
import { defaultSocialIconUrl, renderHtml } from '../src/render/html'
import { createBlock, createDocument, createRow, zEmailDocument, zSocialNetworkKind } from '../src/schema'
import type { Block, HeadingBlock, TableBlock } from '../src/schema'

const iconFiles = import.meta.glob<string>('../public/social/*.png', { query: '?inline', import: 'default', eager: true })

function render(block: Block): Document {
  const doc = createDocument()
  const row = createRow([100])
  row.columns[0].blocks.push(block)
  doc.rows.push(row)
  return new DOMParser().parseFromString(renderHtml(doc), 'text/html')
}

describe('exported email accessibility and client support', () => {
  it.each(zSocialNetworkKind.options)('serves the %s icon as a PNG shipped with this package version', (kind) => {
    expect(defaultSocialIconUrl(kind)).toBe(
      `https://cdn.jsdelivr.net/npm/@naturaldevcr/vue-mail-designer@${version}/dist/social/${kind}.png`,
    )
    expect(iconFiles[`../public/social/${kind}.png`]).toMatch(/^data:image\/png;base64,iVBORw0KGgo/)
  })

  it('uses the document language', () => {
    const doc = createDocument()
    doc.settings.language = 'pt-BR'
    expect(renderHtml(doc)).toContain('<html lang="pt-BR" ')
  })

  it('omits lang when the document has no language, instead of guessing one', () => {
    const doc = createDocument()
    expect(zEmailDocument.safeParse(doc).success).toBe(true)
    expect(renderHtml(doc)).toContain('<html xmlns:v=')
  })

  it('escapes the document language', () => {
    const doc = createDocument()
    doc.settings.language = 'en" onload="x'
    expect(renderHtml(doc)).toContain('lang="en&quot; onload=&quot;x"')
  })

  it.each([1, 2, 3, 4] as const)('exports heading level %i as a semantic heading without default margins', (level) => {
    const block = createBlock('heading') as HeadingBlock
    block.level = level
    block.text = 'A & B'
    block.fontWeight = 'normal'
    const heading = render(block).querySelector<HTMLElement>(`h${level}`)!
    expect(heading.textContent).toBe('A & B')
    expect(heading.style.margin).toBe('0px')
    expect(heading.style.fontSize).toBe(`${block.style.fontSize}px`)
    expect(heading.style.fontWeight).toBe('normal')
  })

  it('keeps data tables exposed to assistive technology with column headers', () => {
    const block = createBlock('table') as TableBlock
    block.headerRow = true
    const table = render(block).querySelector('th')!.closest('table')!
    expect(table.hasAttribute('role')).toBe(false)
    expect(table.querySelector('th')!.getAttribute('scope')).toBe('col')
  })

  it('edits the email language from the Body tab', async () => {
    const wrapper = mount(EmailBuilder)
    await wrapper.find('[data-tab="body"]').trigger('click')
    await wrapper.find('[data-field="language"]').setValue('es')
    expect((wrapper.vm as unknown as { getDesign(): ReturnType<typeof createDocument> }).getDesign().settings.language).toBe('es')
    wrapper.unmount()
  })
})
