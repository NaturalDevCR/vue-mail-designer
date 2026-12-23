export type EmailReview = {
  missingAlt: { position: number; label?: string }[]
  variables: { name: string; configured: boolean }[]
  emptyLinks: string[]
  missingUnsubscribe: boolean
  sizeBytes: number
  sizeStatus: 'ok' | 'near' | 'over'
  lowContrast: { text: string; ratio: number }[]
}

// Gmail recorta los mensajes cuyo HTML supera ~102 KB.
export const GMAIL_CLIP_BYTES = 102 * 1024
const GMAIL_WARN_BYTES = 90 * 1024

const EMPTY_HREF = /^(?:#|https?:\/{0,2}|javascript:.*)?$/i
const UNSUBSCRIBE = /unsubscri|opt[-_ ]?out|desuscri|darse de baja|cancelar (?:la )?suscripci|email[-_ ]preferences|preferencias de correo/i

type Rgb = [number, number, number]

/** `undefined` si el color no es sólido o no se reconoce: en ese caso no se puede medir. */
function parseColor(value: string): Rgb | undefined {
  const color = value.trim().toLowerCase()
  if (color === 'white') return [255, 255, 255]
  if (color === 'black') return [0, 0, 0]
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/.exec(color)?.[1]
  if (hex) {
    const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex
    return [0, 2, 4].map((i) => Number.parseInt(full.slice(i, i + 2), 16)) as Rgb
  }
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*(?:[,/]\s*([\d.]+)\s*)?\)$/.exec(color)
  if (!rgb || (rgb[4] !== undefined && Number(rgb[4]) < 1)) return undefined
  return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
}

function luminance(color: Rgb): number {
  const [r, g, b] = color.map((channel) => {
    const v = channel / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrastRatio(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

/** Busca el primer valor inline en el elemento o sus ancestros. */
function inherited(element: Element, read: (style: CSSStyleDeclaration) => string): string {
  for (let el: Element | null = element; el; el = el.parentElement) {
    const value = read((el as HTMLElement).style)
    if (value && value !== 'inherit') return value
  }
  return ''
}

function solidBackground(element: Element): Rgb | undefined {
  for (let el: Element | null = element; el; el = el.parentElement) {
    const { backgroundImage, backgroundColor } = (el as HTMLElement).style
    if ((backgroundImage && backgroundImage !== 'none') || el.hasAttribute('background')) return undefined
    const value = backgroundColor || el.getAttribute('bgcolor') || ''
    // un fondo translúcido casi no altera el resultado: se sigue con el que tiene debajo
    if (value && value !== 'transparent' && !/^rgba\(/i.test(value)) return parseColor(value)
  }
  return undefined
}

function isHidden(element: Element): boolean {
  for (let el: Element | null = element; el; el = el.parentElement) {
    if ((el as HTMLElement).style.display === 'none') return true
  }
  return false
}

function findLowContrast(root: DocumentFragment): EmailReview['lowContrast'] {
  const found = new Map<string, EmailReview['lowContrast'][number]>()
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeValue?.trim()
    const parent = node.parentElement
    if (!text || !parent || parent.closest('style, script, title, template') || isHidden(parent)) continue
    const color = parseColor(inherited(parent, (style) => style.color))
    const background = solidBackground(parent)
    if (!color || !background) continue
    const size = Number.parseFloat(inherited(parent, (style) => style.fontSize)) || 16
    const weight = inherited(parent, (style) => style.fontWeight)
    const bold = weight === 'bold' || Number(weight) >= 700 || parent.closest('strong, b') !== null
    const ratio = contrastRatio(color, background)
    // umbrales WCAG AA: 3:1 para texto grande, 4.5:1 para el resto
    if (ratio < (size >= 24 || (bold && size >= 18.66) ? 3 : 4.5)) found.set(text, { text: text.slice(0, 80), ratio })
  }
  return Array.from(found.values())
}

function linkLabel(link: Element): string {
  const label = link.textContent?.trim() || link.querySelector('img')?.alt.trim() || link.getAttribute('href')?.trim() || 'link'
  return label.slice(0, 80)
}

const mergeVariable = /(?<!\{)\{\{\s*([\p{L}\p{N}_][\p{L}\p{N}_.-]*)\s*\}\}(?!\})/gu

export function mergeVariableNames(value: string): string[] {
  return Array.from(value.matchAll(mergeVariable), (match) => match[1])
}

function imageLabel(image: HTMLImageElement): string | undefined {
  const src = image.getAttribute('src')?.trim()
  const filename = src && !/^(data|blob):/i.test(src) ? src.split(/[?#]/, 1)[0].split('/').at(-1) : undefined
  return (image.getAttribute('title')?.trim() || filename)?.slice(0, 80)
}

export function reviewEmailHtml(html: string, configuredVariables: ReadonlySet<string> = new Set()): EmailReview {
  // Parsing in a detached template keeps email markup inert while inspecting it.
  const template = document.createElement('template')
  template.innerHTML = html

  const missingAlt: EmailReview['missingAlt'] = []
  for (const [index, image] of Array.from(template.content.querySelectorAll('img')).entries()) {
    const role = image.getAttribute('role')?.trim().toLowerCase()
    if (image.alt.trim() || role === 'presentation' || role === 'none' || image.closest('[aria-hidden="true" i]')) continue
    missingAlt.push({ position: index + 1, label: imageLabel(image) })
  }

  const names = new Set<string>()
  const addVariables = (value: string) => {
    for (const name of mergeVariableNames(value)) names.add(name)
  }
  const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => node instanceof Element && node.matches('script, style, template')
      ? NodeFilter.FILTER_REJECT
      : NodeFilter.FILTER_ACCEPT,
  })

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof Element) {
      for (const attribute of node.attributes) addVariables(attribute.value)
    } else {
      addVariables(node.nodeValue ?? '')
    }
  }

  const links = Array.from(template.content.querySelectorAll('a'))
    .filter((link) => link.hasAttribute('href') || !(link.hasAttribute('name') || link.id))
  const body = template.content.cloneNode(true) as DocumentFragment
  for (const element of body.querySelectorAll('style, script, title, template')) element.remove()
  const hasContent = Boolean(body.textContent?.trim()) || body.querySelector('img') !== null
  const sizeBytes = new TextEncoder().encode(html).length

  return {
    emptyLinks: links.filter((link) => EMPTY_HREF.test((link.getAttribute('href') ?? '').trim())).map(linkLabel),
    missingUnsubscribe: hasContent
      && !links.some((link) => UNSUBSCRIBE.test(link.getAttribute('href') ?? '') || UNSUBSCRIBE.test(link.textContent ?? '')),
    sizeBytes,
    sizeStatus: sizeBytes > GMAIL_CLIP_BYTES ? 'over' : sizeBytes > GMAIL_WARN_BYTES ? 'near' : 'ok',
    lowContrast: findLowContrast(template.content),
    missingAlt,
    variables: Array.from(names, (name) => ({ name, configured: configuredVariables.has(name) })),
  }
}
