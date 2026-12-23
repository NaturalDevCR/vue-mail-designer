import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import EmailBuilder from '../src/components/EmailBuilder.vue'
import { htmlToDocument } from '../src/import/html'
import { renderHtml } from '../src/render/html'
import { createBlock, createDocument, createRow, zEmailDocument, type Block, type EmailDocument } from '../src/schema'
import { findInBody, hasInBody } from './modal-test-utils'

const blocks = (doc: EmailDocument): Block[] => doc.rows.flatMap((r) => r.columns.flatMap((c) => c.blocks))
const types = (html: string) => blocks(htmlToDocument(html).document).map((b) => b.type)

describe('htmlToDocument', () => {
  it('reads document settings', () => {
    const { document } = htmlToDocument(`<html lang="es"><head><title>Hola</title></head>
      <body style="background-color:#101010;color:#222222"><div style="display:none">Avance</div>
      <table width="640" align="center"><tr><td><p>Texto</p></td></tr></table></body></html>`)
    expect(document.settings).toMatchObject({
      language: 'es', htmlTitle: 'Hola', backgroundColor: '#101010', textColor: '#222222', preheader: 'Avance', contentWidth: 640,
    })
    expect(zEmailDocument.safeParse(document).success).toBe(true)
  })

  it('maps common elements in order', () => {
    expect(types(`<h1>Title</h1><p>Hello <b>you</b></p><img src="https://a.test/i.png" alt="x"><hr>
      <ul><li>One</li></ul>
      <a href="https://a.test" style="background-color:#ff0000;color:#fff;padding:10px 20px">Buy</a>
      <table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>`))
      .toEqual(['heading', 'text', 'image', 'divider', 'text', 'button', 'table'])
  })

  it('keeps inherited typography, links and image dimensions', () => {
    const list = blocks(htmlToDocument(`<table><tr><td align="center" style="color:#123456;font-size:20px">
      <p>See <a href="https://a.test">this</a></p>
      <a href="https://a.test/p"><img src="https://a.test/i.png" alt="Photo" width="200"></a></td></tr></table>`).document)
    expect(list[0]).toMatchObject({ type: 'text', style: { color: '#123456', fontSize: 20, align: 'center' } })
    expect(list[0].type === 'text' && list[0].html).toContain('<a href="https://a.test">this</a>')
    expect(list[1]).toMatchObject({ type: 'image', alt: 'Photo', href: 'https://a.test/p', align: 'center', widthAuto: true })
  })

  it('recognises buttons styled on the table cell', () => {
    const [button] = blocks(htmlToDocument('<table><tr><td bgcolor="#00aa00" style="border-radius:8px"><a href="https://a.test" style="color:#ffffff;font-size:18px">Go</a></td></tr></table>').document)
    expect(button).toMatchObject({ type: 'button', label: 'Go', href: 'https://a.test', style: { backgroundColor: '#00aa00', color: '#ffffff', fontSize: 18, borderRadius: 8 } })
  })

  it('keeps section and column backgrounds without leaking button colours', () => {
    const { document } = htmlToDocument(`<body style="background-color:#eeeeee"><table bgcolor="#ffffff"><tr><td><p>White</p>
      <table><tr><td bgcolor="#00aa00"><a href="https://a.test">Go</a></td></tr></table></td></tr></table>
      <table><tr><td style="background-color:#112233"><p>Dark</p></td></tr></table><p>Plain</p>
      <table><tr><td bgcolor="#ffeeee"><p>L</p></td><td><p>R</p></td></tr></table></body>`)
    expect(document.rows.map((r) => [r.style.contentBackgroundColor, r.columns.map((c) => c.blocks.length)])).toEqual([
      ['#ffffff', [2]], ['#112233', [1]], ['transparent', [1]], ['transparent', [1, 1]],
    ])
    expect(document.rows[3].columns.map((c) => c.style.backgroundColor)).toEqual(['#ffeeee', 'transparent'])
  })

  it('turns side-by-side cells into columns that add up to 100', () => {
    const { document } = htmlToDocument('<p>Top</p><table width="600"><tr><td width="200"><p>L</p></td><td width="400"><p>R</p></td></tr></table><p>End</p>')
    expect(document.rows.map((r) => r.columns.map((c) => c.widthPct))).toEqual([[100], [33, 67], [100]])
  })

  it('drops scripts, handlers and unsafe links', () => {
    const { document } = htmlToDocument('<script>alert(1)</script><p onclick="x()">Hi <a href="javascript:alert(1)">bad</a></p><a href="javascript:alert(1)" style="background:#f00">Go</a>')
    expect(JSON.stringify(document)).not.toMatch(/script|onclick/)
  })

  it('removes script URLs split with control characters', () => {
    const { document } = htmlToDocument('<svg><a href="java\nscript:alert(1)"><circle r="1"/></a></svg>')
    expect(JSON.stringify(document)).not.toContain('alert')
  })

  it('treats th cells used for layout as columns', () => {
    const { document } = htmlToDocument('<table><tr><th width="50%"><p>L</p></th><th width="50%"><p>R</p></th></tr></table>')
    expect(document.rows[0].columns.map((c) => c.blocks.map((b) => b.type))).toEqual([['text'], ['text']])
  })

  it('warns about images it cannot load', () => {
    const { document, warnings } = htmlToDocument('<p>x</p><img src="cid:logo"><img src="/logo.png">')
    expect(blocks(document).map((b) => b.type)).toEqual(['text'])
    expect(warnings).toEqual(['images'])
  })

  it('keeps content it cannot map as an HTML block and warns', () => {
    const { document, warnings } = htmlToDocument('<style>.a{color:red}</style><p>x</p><svg><circle r="1"/></svg>')
    expect(blocks(document).map((b) => b.type)).toEqual(['text', 'html'])
    expect(warnings).toEqual(['styles', 'html'])
  })

  it('returns no rows for empty input', () => {
    expect(htmlToDocument('   ').document.rows).toEqual([])
  })

  it('recovers the structure of an email exported by this editor', () => {
    const doc = createDocument()
    const first = createRow([100])
    first.columns[0].blocks.push(createBlock('heading'), createBlock('text'), createBlock('button'), createBlock('divider'))
    const second = createRow([50, 50])
    second.columns[0].blocks.push(createBlock('text'))
    second.columns[1].blocks.push(createBlock('table'))
    doc.rows.push(first, second)
    const { document } = htmlToDocument(renderHtml(doc))
    expect(document.settings).toMatchObject({ contentWidth: 600, backgroundColor: '#f4f4f5' })
    expect(document.rows.map((r) => r.columns.map((c) => c.blocks.map((b) => b.type)))).toEqual([
      [['heading', 'text', 'button', 'divider']], [['text'], ['table']],
    ])
  })
})

describe('HTML import dialog', () => {
  it('previews warnings and applies as one undo step', async () => {
    const wrapper = mount(EmailBuilder)
    const design = () => (wrapper.vm as unknown as { getDesign(): EmailDocument }).getDesign()
    await wrapper.get('[data-tab="export"]').trigger('click')
    await wrapper.get('[data-action="import-html"]').trigger('click')
    await findInBody('#vmd-import-html').setValue('<style>a{}</style><h1>Hi</h1>')
    await findInBody('[data-action="html-load"]').trigger('click')
    await flushPromises()
    expect(findInBody('.vmd-import-warnings').text()).toContain('<style>')
    expect(design().rows).toHaveLength(0)
    await findInBody('[data-action="html-apply"]').trigger('click')
    expect(design().rows).toHaveLength(1)
    expect(hasInBody('#vmd-import-html')).toBe(false)
    await wrapper.get('[data-action="undo"]').trigger('click')
    expect(design().rows).toHaveLength(0)
  })

  it('reports HTML without usable content', async () => {
    const wrapper = mount(EmailBuilder)
    await wrapper.get('[data-tab="export"]').trigger('click')
    await wrapper.get('[data-action="import-html"]').trigger('click')
    await findInBody('#vmd-import-html').setValue('<!-- nothing -->')
    await findInBody('[data-action="html-load"]').trigger('click')
    expect(findInBody('[role="alert"]').text()).toBe('No content found in this HTML.')
    expect(hasInBody('[data-action="html-apply"]')).toBe(false)
  })
})
