import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import EmailBuilder from '../src/components/EmailBuilder.vue'
import { reviewEmailHtml } from '../src/export/review'
import { createBlock, createDocument, createRow } from '../src/schema'
import { findInBody, hasInBody } from './modal-test-utils'

describe('email review', () => {
  it('reports missing or blank alt text and skips images explicitly marked decorative', () => {
    const result = reviewEmailHtml(`
      <img src="https://example.test/banner.png?cache=123">
      <img src="detail.png" alt="&nbsp;">
      <img src="product.png" alt="Product photo">
      <img src="rule.png" alt="" role="presentation">
      <div aria-hidden="true"><img src="decoration.png"></div>
    `)

    expect(result.missingAlt).toEqual([
      { position: 1, label: 'banner.png' },
      { position: 2, label: 'detail.png' },
    ])
  })

  it('deduplicates variables in visible text and attributes and identifies configured names', () => {
    const result = reviewEmailHtml(`
      <title>News for {{first_name}}</title>
      <p>Hi {{ first_name }}. Your code is {{ coupon.id }}.</p>
      <a href="{{unsubscribe_url}}">Unsubscribe</a>
      <img src="{{ asset-url }}" alt="A product">
      <style>/* {{not_content}} */</style>
      <!-- {{comment_word}} -->
    `, new Set(['first_name', 'unsubscribe_url']))

    expect(result.variables).toEqual([
      { name: 'first_name', configured: true },
      { name: 'coupon.id', configured: false },
      { name: 'unsubscribe_url', configured: true },
      { name: 'asset-url', configured: false },
    ])
  })

  it('checks what the editor will export, including rich-text tags and custom markup', async () => {
    const design = createDocument()
    design.settings.preheader = 'Offer {{discount_code}}'
    const row = createRow([100])
    const richText = createBlock('text')
    const image = createBlock('image')
    const raw = createBlock('html')
    if (richText.type !== 'text' || image.type !== 'image' || raw.type !== 'html') throw new Error('Unexpected block types')
    richText.html = '<p>Hello <span class="vmd-mt" data-mt="first_name">Name</span></p>'
    image.src = 'https://example.test/header.png'
    raw.code = '<a href="{{unsubscribe_url}}">Unsubscribe</a><img src="footer.png">'
    row.columns[0].blocks.push(richText, image, raw)
    design.rows.push(row)
    const wrapper = mount(EmailBuilder, {
      props: { design, mergeTags: [{ name: 'Contact', tags: [{ name: 'Name', value: 'first_name' }] }] },
    })

    await wrapper.get('[data-tab="export"]').trigger('click')
    await wrapper.get('[data-action="email-review"]').trigger('click')
    const review = findInBody('[aria-label="Pre-send review"]')

    expect(review.text()).toContain('header.png')
    expect(review.text()).toContain('footer.png')
    expect(review.get('[data-variable="first_name"]').text()).toContain('Configured')
    expect(review.get('[data-variable="unsubscribe_url"]').text()).toContain('Configured')
    expect(review.get('[data-variable="discount_code"]').text()).toContain('Unrecognized')
    expect(wrapper.emitted('change')).toBeUndefined()
    expect(wrapper.get('[data-action="export-html"]').attributes('disabled')).toBeUndefined()

    await review.trigger('cancel')
    expect(hasInBody('[aria-label="Pre-send review"]')).toBe(false)
  })

  it('shows a clear result for an email without issues', async () => {
    const wrapper = mount(EmailBuilder, { props: { locale: 'es' } })
    await wrapper.get('[data-tab="export"]').trigger('click')
    await wrapper.get('[data-action="email-review"]').trigger('click')

    expect(findInBody('[aria-label="Revisión previa al envío"]').text())
      .toContain('No hay imágenes sin texto alternativo ni variables pendientes.')
  })

  it('reports links without a real destination', () => {
    const result = reviewEmailHtml(`
      <a href="#">Shop</a><a href=" ">Blank</a><a>Missing</a><a href="https://">Half</a>
      <a href="javascript:void(0)"><img src="a.png" alt="Banner"></a>
      <a href="https://a.test">Good</a><a href="{{url}}">Tag</a><a href="mailto:a@b.test">Mail</a><a name="top"></a>
    `)
    expect(result.emptyLinks).toEqual(['Shop', 'Blank', 'Missing', 'Half', 'Banner'])
  })

  it.each([
    ['<p>Hi</p>', true],
    ['', false],
    ['<p>Hi</p><a href="{{unsubscribe_url}}">Click</a>', false],
    ['<p>Hola</p><a href="https://a.test/x">Darse de baja</a>', false],
    ['<p>Unsubscribe any time</p>', true],
  ])('detects a missing unsubscribe link in %s', (html, missing) => {
    expect(reviewEmailHtml(html).missingUnsubscribe).toBe(missing)
  })

  it('measures UTF-8 bytes and warns near the Gmail clipping limit', () => {
    expect(reviewEmailHtml('ñ')).toMatchObject({ sizeBytes: 2, sizeStatus: 'ok' })
    expect(reviewEmailHtml('a'.repeat(95 * 1024)).sizeStatus).toBe('near')
    expect(reviewEmailHtml('a'.repeat(103 * 1024)).sizeStatus).toBe('over')
  })

  it('reports low contrast against the nearest solid background', () => {
    const result = reviewEmailHtml(`
      <table style="background-color:#ffffff"><tr>
        <td style="color:#cccccc;font-size:14px">Faint text</td>
        <td style="color:#111111">Dark</td>
        <td style="color:#888888;font-size:32px">Large grey</td>
        <td style="background-color:#000000;color:#ffffff"><a style="color:#222222">Lost link</a></td>
      </tr></table>
      <div style="background-image:url(a.png);background-color:#fff"><p style="color:#eeeeee">On image</p></div>
      <div style="display:none;color:#fff;background-color:#fff">Preheader</div>
    `)
    expect(result.lowContrast.map((item) => item.text)).toEqual(['Faint text', 'Lost link'])
    expect(result.lowContrast[0].ratio).toBeCloseTo(1.61, 1)
  })

  it('lists the new findings in the dialog', async () => {
    const design = createDocument()
    const row = createRow([100])
    const button = createBlock('button')
    if (button.type !== 'button') throw new Error('Unexpected block type')
    Object.assign(button, { label: 'Buy now', href: '#' })
    Object.assign(button.style, { backgroundColor: '#ffffff', color: '#eeeeee' })
    row.columns[0].blocks.push(button)
    design.rows.push(row)
    const wrapper = mount(EmailBuilder, { props: { design } })
    await wrapper.get('[data-tab="export"]').trigger('click')
    await wrapper.get('[data-action="email-review"]').trigger('click')
    const review = findInBody('[aria-label="Pre-send review"]')
    expect(review.get('[data-review="links"]').text()).toContain('Buy now')
    expect(review.get('[data-review="contrast"]').text()).toContain('Buy now')
    expect(review.find('[data-review="unsubscribe"]').exists()).toBe(true)
    expect(review.get('[data-review="size"]').text()).toMatch(/\d+(\.\d+)? KB/)
  })
})
