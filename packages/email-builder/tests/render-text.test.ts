import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import EmailBuilder from '../src/components/EmailBuilder.vue'
import { htmlToText, renderText } from '../src/render/text'
import { createBlock, createCustomBlock, createDocument, createRow } from '../src/schema'
import type { Block } from '../src/schema'

function docWith(...blocks: Block[]) {
  const doc = createDocument()
  const row = createRow([100])
  row.columns[0].blocks.push(...blocks)
  doc.rows.push(row)
  return doc
}
function block<T extends Block['type']>(type: Exclude<T, 'custom'>, patch: Partial<Extract<Block, { type: T }>>): Block {
  return { ...createBlock(type), ...patch } as Block
}

describe('htmlToText', () => {
  it('keeps structure, links, merge tags and decoded entities', () => {
    expect(htmlToText(
      '<style>p{color:red}</style><!-- note --><p>Hi&nbsp;<span data-mt="first_name" class="vmd-mt">Name</span> &amp; co</p><ul><li>One</li><li>Two<br>more</li></ul><p><a href="https://a.test/?x=1&amp;y=2">Shop <b>now</b></a></p>',
    )).toBe('Hi {{first_name}} & co\n\n- One\n- Two\nmore\n\nShop now (https://a.test/?x=1&y=2)')
  })

  it('does not repeat a link whose text is its URL', () => {
    expect(htmlToText('<a href="https://a.test">https://a.test</a> <a href="mailto:a@b.test">a@b.test</a>')).toBe('https://a.test a@b.test')
  })

  it('decodes each entity once', () => {
    expect(htmlToText('&amp;lt;b&amp;gt; &#39;x&#x27; &lt;i&gt;')).toBe("&lt;b&gt; 'x' <i>")
  })
})

describe('renderText', () => {
  it('renders every kind of content in reading order', () => {
    const doc = docWith(
      block('heading', { text: 'Sale' }),
      block('image', { src: 'https://a.test/i.png', alt: 'Shoes', href: 'https://a.test/shoes' }),
      block('button', { label: 'Buy', href: 'https://a.test/buy' }),
      block('divider', {}),
      block('menu', { items: [{ label: 'Home', href: 'https://a.test' }] }),
      block('social', { networks: [{ kind: 'x', url: 'https://x.com/a' }] }),
      block('table', { rows: [['Item', 'Price'], ['Shoe', '$5']] }),
    )
    expect(renderText(doc)).toBe([
      'Sale', 'Shoes (https://a.test/shoes)', 'Buy: https://a.test/buy', '----------',
      'Home: https://a.test', 'x: https://x.com/a', 'Item | Price\nShoe | $5',
    ].join('\n\n') + '\n')
  })

  it('skips images without alt text and content hidden on desktop', () => {
    const doc = docWith(
      block('image', { src: 'https://a.test/i.png', alt: '' }),
      block('heading', { text: 'Mobile copy', hideDesktop: true }),
      block('heading', { text: 'Desktop copy', hideMobile: true }),
    )
    expect(renderText(doc)).toBe('Desktop copy\n')
  })

  it('converts registered custom blocks', () => {
    const doc = docWith(createCustomBlock('promo', { code: 'SAVE' }))
    const def = { type: 'promo', label: 'Promo', defaultData: {}, fields: [], render: (d: Record<string, unknown>) => `<p>Code ${d.code}</p>` }
    expect(renderText(doc, [def])).toBe('Code SAVE\n')
    expect(renderText(doc)).toBe('')
  })

  it('is available from the component ref and the Export tab', async () => {
    const wrapper = mount(EmailBuilder, { props: { design: docWith(block('heading', { text: 'Hello' })) } })
    expect((wrapper.vm as unknown as { exportText(): string }).exportText()).toBe('Hello\n')
    await wrapper.get('[data-tab="export"]').trigger('click')
    expect(wrapper.find('[data-action="export-text"]').exists()).toBe(true)
  })
})
