import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import EmailBuilder from '../src/components/EmailBuilder.vue'
import { AI_EMAIL_DOCUMENT_SCHEMA } from '../src/ai/templateSchema'
import { applySampleData } from '../src/editor/sampleData'
import { withMobileStyles } from '../src/mobile'
import { renderHtml } from '../src/render/html'
import { renderText } from '../src/render/text'
import { createBlock, createDocument, createRow, zEmailDocument, type Block, type EmailDocument } from '../src/schema'
import { findInBody } from './modal-test-utils'

function docWith(...blocks: Block[]) {
  const doc = createDocument()
  const row = createRow([100])
  row.columns[0].blocks.push(...blocks)
  doc.rows.push(row)
  return doc
}
const mobileBlock = (type: Exclude<Block['type'], 'custom'>, mobile: Block['mobile']): Block => ({ ...createBlock(type), mobile })
const media = (html: string) => html.slice(html.indexOf('@media'), html.indexOf('</style>'))
const flushTransition = async () => { await flushPromises(); await new Promise((r) => setTimeout(r)); await flushPromises() }

describe('mobile styles', () => {
  const padding = { top: 1, right: 2, bottom: 3, left: 4 }

  it('emits overrides only inside the media query', () => {
    const html = renderHtml(docWith(mobileBlock('heading', { fontSize: 20, align: 'center', padding })))
    const dom = new DOMParser().parseFromString(html, 'text/html')
    const cell = dom.querySelector('h1')!.closest('td')!
    expect(cell.className).toBe('vmd-m-1')
    expect(cell.style.fontSize).toBe('28px')
    expect(media(html)).toContain('.vmd-m-1 { padding:1px 2px 3px 4px !important; text-align:center !important; font-size:20px !important; }')
    expect(media(html)).toContain('.vmd-m-1 h1 { text-align:center !important; font-size:20px !important; }')
  })

  it('targets the button link and moves nested tables when aligning', () => {
    const css = media(renderHtml(docWith(mobileBlock('button', { fontSize: 18, align: 'right' }))))
    expect(css).toContain('.vmd-m-1 a { font-size:18px !important; }')
    expect(css).toContain('.vmd-m-1 > table { margin-left:auto !important; margin-right:0 !important; }')
  })

  it('numbers blocks independently and leaves other emails unchanged', () => {
    const html = renderHtml(docWith(mobileBlock('text', { fontSize: 12 }), createBlock('text'), mobileBlock('timer', { padding })))
    expect(html).toContain('class="vmd-m-1"')
    expect(html).toContain('class="vmd-m-2 vmd-timer-static"')
    expect(renderHtml(docWith(createBlock('text'), mobileBlock('text', {})))).not.toContain('vmd-m-')
  })

  it('resolves effective styles for the mobile canvas without touching the source', () => {
    const block = mobileBlock('button', { fontSize: 18, align: 'left', padding })
    const result = withMobileStyles(block)
    expect(result).toMatchObject({ align: 'left', style: { fontSize: 18, padding } })
    expect(block).toMatchObject({ align: 'center', style: { fontSize: 14 } })
    expect(withMobileStyles(mobileBlock('text', { align: 'right' }))).toMatchObject({ style: { align: 'right' } })
    const spacer = createBlock('spacer')
    expect(withMobileStyles(spacer)).toBe(spacer)
  })

  it('is edited from the inspector and survives JSON validation', async () => {
    const wrapper = mount(EmailBuilder, { props: { design: docWith(createBlock('heading')) } })
    const design = () => (wrapper.vm as unknown as { getDesign(): EmailDocument }).getDesign()
    await wrapper.get('.vmd-block').trigger('click')
    await flushTransition()
    await wrapper.get('[data-section="mobile"] input[type="checkbox"]').setValue(true)
    await wrapper.get('[data-section="mobile"] input[type="number"]').setValue(19)
    expect(design().rows[0].columns[0].blocks[0].mobile?.fontSize).toBe(19)
    expect(zEmailDocument.parse(design())).toEqual(design())
    await wrapper.get('[data-section="mobile"] input[type="checkbox"]').setValue(false)
    expect(design().rows[0].columns[0].blocks[0].mobile).toBeUndefined()
  })
})

describe('display conditions', () => {
  const displayCondition = { before: '{{#if vip}}', after: '{{/if}}' }

  it('wraps blocks and rows in exported HTML and text', () => {
    const doc = docWith({ ...createBlock('heading'), displayCondition })
    doc.rows[0].displayCondition = { before: '{% if a %}', after: '{% endif %}' }
    const html = renderHtml(doc)
    expect(html).toMatch(/\{% if a %\}<table[\s\S]*\{\{#if vip\}\}<table[\s\S]*<\/table>\{\{\/if\}\}[\s\S]*<\/table>\{% endif %\}/)
    expect(renderText(doc)).toBe('{% if a %}\n{{#if vip}}\nEscribe un título\n{{/if}}\n{% endif %}\n')
  })

  it('is edited from the inspector, offers presets and stays out of the preview', async () => {
    const wrapper = mount(EmailBuilder, {
      props: { design: docWith(createBlock('heading')), displayConditions: [{ name: 'VIP', ...displayCondition }] },
    })
    await wrapper.get('.vmd-block').trigger('click')
    await flushTransition()
    await wrapper.get('[data-section="condition"] select').setValue('0')
    const vm = wrapper.vm as unknown as { exportHtml(): string }
    expect(vm.exportHtml()).toContain('{{#if vip}}')
    expect(wrapper.find('.vmd-condition-badge').exists()).toBe(true)
    await wrapper.get('[data-action="preview"]').trigger('click')
    expect(findInBody('iframe.vmd-preview-frame').attributes('srcdoc')).not.toContain('#if vip')
  })
})

describe('sample data', () => {
  const tags = [{ name: 'Name', value: 'first_name', sample: 'Ana <b> $& "x"' }, { name: 'Other', value: 'other' }]

  it('replaces known variables with escaped samples and keeps the rest', () => {
    expect(applySampleData('Hi {{first_name}} {{ first_name }} {{other}} {{{first_name}}}', tags))
      .toBe('Hi Ana &lt;b&gt; $&amp; &quot;x&quot; Ana &lt;b&gt; $&amp; &quot;x&quot; {{other}} {{{first_name}}}')
  })

  it('is applied in the preview, can be turned off and never reaches the export', async () => {
    const heading = createBlock('heading')
    if (heading.type === 'heading') heading.text = 'Hi {{first_name}}'
    const wrapper = mount(EmailBuilder, { props: { design: docWith(heading), mergeTags: [{ name: 'Name', value: 'first_name', sample: 'Ana' }] } })
    await wrapper.get('[data-action="preview"]').trigger('click')
    expect(findInBody('iframe.vmd-preview-frame').attributes('srcdoc')).toContain('Hi Ana')
    await findInBody('[data-action="toggle-sample-data"]').trigger('click')
    expect(findInBody('iframe.vmd-preview-frame').attributes('srcdoc')).toContain('Hi {{first_name}}')
    expect((wrapper.vm as unknown as { exportHtml(): string }).exportHtml()).toContain('Hi {{first_name}}')
  })
})

describe('auto theme', () => {
  it('follows the system preference and stops listening on unmount', async () => {
    let listener: ((e: { matches: boolean }) => void) | undefined
    const query = {
      matches: true,
      addEventListener: (_: string, fn: typeof listener) => { listener = fn },
      removeEventListener: vi.fn(),
    }
    vi.stubGlobal('matchMedia', vi.fn(() => query))
    const wrapper = mount(EmailBuilder, { props: { theme: 'auto' } })
    expect(wrapper.classes()).toContain('vmd-dark')
    query.matches = false
    listener!({ matches: false })
    await flushPromises()
    expect(wrapper.classes()).not.toContain('vmd-dark')
    wrapper.unmount()
    expect(query.removeEventListener).toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
})

describe('column order', () => {
  it('moves the active column with its width and content as one undo step', async () => {
    const doc = createDocument()
    const row = createRow([34, 66])
    row.columns[0].blocks.push(createBlock('heading'))
    doc.rows.push(row)
    const wrapper = mount(EmailBuilder, { props: { design: doc } })
    const widths = () => (wrapper.vm as unknown as { getDesign(): EmailDocument }).getDesign().rows[0].columns.map((c) => [c.widthPct, c.blocks.length])
    await wrapper.get('.vmd-row').trigger('click')
    await flushTransition()
    expect(wrapper.get('[data-action="column-left"]').attributes('disabled')).toBeDefined()
    await wrapper.get('[data-action="column-right"]').trigger('click')
    expect(widths()).toEqual([[66, 0], [34, 1]])
    expect(wrapper.findAll('.vmd-col-tab')[1].classes()).toContain('vmd-active')
    await wrapper.get('[data-action="undo"]').trigger('click')
    expect(widths()).toEqual([[34, 1], [66, 0]])
  })
})

it('lets AI proposals keep mobile styles and conditions', () => {
  const schema = JSON.stringify(AI_EMAIL_DOCUMENT_SCHEMA)
  expect(schema).toContain('"mobile"')
  expect(schema).toContain('"displayCondition"')
})
