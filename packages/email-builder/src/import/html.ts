import { sanitizeRichText } from '../editor/previewHtml'
import {
  createBlock, createDocument, createRow,
  type Align, type Block, type EmailDocument,
} from '../schema'

/** `styles`: CSS en <style> que no se aplica. `html`: contenido conservado como bloque HTML. `images`: imágenes omitidas por no tener URL absoluta. */
export type HtmlImportWarning = 'styles' | 'html' | 'images'

type Inherited = { color?: string; fontSize?: number; align?: Align; background?: string }
type Section = { widths: number[]; columns: Block[][]; background?: string; columnBackgrounds?: (string | undefined)[] }
type Ctx = { sections: Section[]; flat: boolean; warnings: Set<HtmlImportWarning> }

const SKIP = new Set(['script', 'style', 'link', 'meta', 'title', 'head', 'template', 'noscript', 'base'])
const INLINE = new Set([
  'a', 'abbr', 'b', 'bdi', 'bdo', 'br', 'cite', 'code', 'del', 'em', 'font', 'i', 'ins', 'kbd', 'mark',
  'q', 's', 'small', 'span', 'strike', 'strong', 'sub', 'sup', 'time', 'u',
])
const TEXT_BLOCKS = new Set(['p', 'ul', 'ol', 'blockquote', 'pre', 'dl'])
const CONTAINERS = new Set([
  'body', 'div', 'center', 'table', 'tbody', 'thead', 'tfoot', 'tr', 'td', 'th', 'section', 'article',
  'main', 'header', 'footer', 'aside', 'nav', 'figure', 'figcaption', 'address',
])
const STRUCTURE = 'img, table, hr, h1, h2, h3, h4, h5, h6, p, ul, ol, div, svg, video, form'

// el navegador ignora espacios y caracteres de control al leer el esquema de una URL
const URL_IGNORED = /[\u0000-\u0020]+/g
const SCRIPT_URL = /^(?:javascript|vbscript):/i

const tagOf = (el: Element) => el.tagName.toLowerCase()
const styleOf = (el: Element) => (el as HTMLElement).style

function toHex(value: string | null | undefined): string | undefined {
  const color = value?.trim().toLowerCase()
  if (!color || color === 'transparent' || color === 'inherit') return undefined
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*(?:[,/]\s*([\d.]+)\s*)?\)$/.exec(color)
  if (!rgb) return color
  if (rgb[4] !== undefined && Number(rgb[4]) === 0) return undefined
  return `#${rgb.slice(1, 4).map((c) => Math.min(255, Number(c)).toString(16).padStart(2, '0')).join('')}`
}

function px(value: string | null | undefined): number | undefined {
  const match = /^\s*([\d.]+)(?:px)?\s*$/.exec(value ?? '')
  return match ? Number(match[1]) : undefined
}

function backgroundOf(el: Element): string | undefined {
  return toHex(styleOf(el).backgroundColor || el.getAttribute('bgcolor'))
}

function isHidden(el: Element): boolean {
  return styleOf(el).display === 'none'
}

function inherit(el: Element, parent: Inherited): Inherited {
  const style = styleOf(el)
  const align = (style.textAlign || el.getAttribute('align') || (tagOf(el) === 'center' ? 'center' : '')).toLowerCase()
  // align en <table> posiciona la tabla, no su texto
  const usesAlign = align === 'left' || align === 'center' || align === 'right'
  return {
    color: toHex(style.color || el.getAttribute('color')) ?? parent.color,
    fontSize: px(style.fontSize) || parent.fontSize,
    align: usesAlign && (tagOf(el) !== 'table' || style.textAlign) ? (align as Align) : parent.align,
    background: backgroundOf(el) ?? parent.background,
  }
}

/** URL utilizable en un correo; descarta javascript:, data: y similares. Las variables {{x}} se conservan. */
function safeUrl(value: string | null): string {
  const url = value?.trim() ?? ''
  return /^(https?:|mailto:|tel:|#|\/|\{\{|\{%|\*\|)/i.test(url) ? url : ''
}

function safeImage(value: string | null): string {
  const url = value?.trim() ?? ''
  return /^(https?:|\/\/|\{\{|data:image\/(?:png|jpe?g|gif|webp);)/i.test(url) ? url : ''
}

function hasContent(node: Node): boolean {
  if (node.nodeType === Node.TEXT_NODE) return Boolean(node.nodeValue?.trim())
  if (!(node instanceof Element) || SKIP.has(tagOf(node)) || isHidden(node)) return false
  if (['img', 'hr', 'svg', 'video'].includes(tagOf(node))) return true
  return Array.from(node.childNodes).some(hasContent)
}

function push(ctx: Ctx, block: Block, background: string | undefined): void {
  const last = ctx.sections.at(-1)
  if (last && last.columns.length === 1 && last.background === background) last.columns[0].push(block)
  else ctx.sections.push({ widths: [100], columns: [[block]], background })
}

function typography(style: { color: string; fontSize: number; align: Align }, from: Inherited): void {
  if (from.color) style.color = from.color
  if (from.fontSize) style.fontSize = from.fontSize
  style.align = from.align ?? 'left'
}

function pushText(ctx: Ctx, html: string, from: Inherited): void {
  const clean = sanitizeRichText(html).trim()
  if (!clean) return
  const block = createBlock('text')
  if (block.type !== 'text') return
  block.html = clean
  typography(block.style, from)
  push(ctx, block, from.background)
}

function pushHeading(ctx: Ctx, el: Element, from: Inherited): void {
  const block = createBlock('heading')
  if (block.type !== 'heading') return
  block.text = el.textContent?.replace(/\s+/g, ' ').trim() ?? ''
  block.level = Math.min(4, Number(tagOf(el)[1])) as 1 | 2 | 3 | 4
  const own = inherit(el, { ...from, fontSize: undefined })
  typography(block.style, { ...own, fontSize: own.fontSize ?? [32, 26, 22, 18][block.level - 1] })
  if (['normal', '400'].includes(styleOf(el).fontWeight)) block.fontWeight = 'normal'
  if (block.text) push(ctx, block, from.background)
}

function pushImage(ctx: Ctx, img: Element, from: Inherited, link?: Element): void {
  const block = createBlock('image')
  const src = safeImage(img.getAttribute('src'))
  if (block.type !== 'image') return
  if (!src) {
    ctx.warnings.add('images')
    return
  }
  block.src = src
  block.alt = img.getAttribute('alt') ?? ''
  block.align = from.align ?? 'left'
  const href = link && safeUrl(link.getAttribute('href'))
  if (href) block.href = href
  const width = (styleOf(img).width || img.getAttribute('width') || '').trim()
  const pct = /^([\d.]+)%$/.exec(width)
  if (pct) block.widthPct = Math.round(Math.max(10, Math.min(100, Number(pct[1]))))
  // con ancho en px se usa el tamaño natural: el modelo solo guarda porcentajes
  else block.widthAuto = px(width) !== undefined
  push(ctx, block, from.background)
}

/** Fondo del botón: en el propio <a> o en la celda que solo lo contiene a él. */
function buttonSource(link: Element): Element | undefined {
  if (!link.textContent?.trim() || link.querySelector(STRUCTURE)) return undefined
  if (backgroundOf(link)) return link
  const parent = link.parentElement
  const alone = parent?.textContent?.trim() === link.textContent.trim()
  return parent && alone && tagOf(parent) === 'td' && backgroundOf(parent) ? parent : undefined
}

function pushButton(ctx: Ctx, link: Element, source: Element, from: Inherited): void {
  const block = createBlock('button')
  if (block.type !== 'button') return
  const own = inherit(link, from)
  const style = styleOf(link)
  block.label = link.textContent?.replace(/\s+/g, ' ').trim() ?? ''
  block.href = safeUrl(link.getAttribute('href'))
  block.align = from.align ?? 'left'
  block.style.backgroundColor = backgroundOf(source) ?? block.style.backgroundColor
  if (own.color) block.style.color = own.color
  if (own.fontSize) block.style.fontSize = own.fontSize
  block.style.borderRadius = px(style.borderRadius) ?? px(styleOf(source).borderRadius) ?? 0
  block.style.innerPaddingX = px(style.paddingLeft) ?? block.style.innerPaddingX
  block.style.innerPaddingY = px(style.paddingTop) ?? block.style.innerPaddingY
  push(ctx, block, from.background)
}

function pushTable(ctx: Ctx, table: HTMLTableElement, from: Inherited): void {
  const block = createBlock('table')
  if (block.type !== 'table') return
  const rows = Array.from(table.rows, (row) => Array.from(row.cells, (cell) => cell.textContent?.replace(/\s+/g, ' ').trim() ?? ''))
  const columns = Math.max(...rows.map((row) => row.length))
  block.rows = rows.map((row) => [...row, ...Array<string>(columns - row.length).fill('')])
  block.headerRow = Array.from(table.rows[0].cells).every((cell) => tagOf(cell) === 'th')
  const header = table.querySelector('th')
  const cell = table.querySelector('td') ?? header
  const headerBackground = header && (backgroundOf(header) ?? backgroundOf(header.parentElement!))
  if (headerBackground) block.style.headerBackground = headerBackground
  const own = cell ? inherit(cell, from) : from
  if (own.color) block.style.color = own.color
  if (own.fontSize) block.style.fontSize = own.fontSize
  push(ctx, block, from.background)
}

function pushHtml(ctx: Ctx, el: Element, from: Inherited): void {
  const copy = el.cloneNode(true) as Element
  for (const node of [copy, ...copy.querySelectorAll('*')]) {
    if (SKIP.has(tagOf(node)) && node !== copy) node.remove()
    for (const { name, value } of Array.from(node.attributes)) {
      if (/^on/i.test(name) || SCRIPT_URL.test(value.replace(URL_IGNORED, ''))) node.removeAttribute(name)
    }
  }
  const block = createBlock('html')
  if (block.type !== 'html') return
  block.code = copy.outerHTML
  ctx.warnings.add('html')
  push(ctx, block, from.background)
}

/** Celdas o bloques inline-block contiguos que forman columnas. */
function columnElements(el: Element): Element[] {
  const children = Array.from(el.children).filter(hasContent)
  if (children.length < 2) return []
  if (tagOf(el) === 'tr') return children
  const sideBySide = children.every((child) =>
    tagOf(child) === 'div' && /inline-block|table-cell/.test(styleOf(child).display))
  return sideBySide ? children : []
}

function columnWidths(cells: Element[]): number[] {
  const sizes = cells.map((cell) => Number.parseFloat(styleOf(cell).width || cell.getAttribute('width') || ''))
  const total = sizes.reduce((sum, size) => sum + size, 0)
  const raw = sizes.every((size) => size > 0) ? sizes.map((size) => (size / total) * 100) : cells.map(() => 100 / cells.length)
  const widths = raw.map((width) => Math.max(5, Math.round(width)))
  widths[widths.indexOf(Math.max(...widths))] += 100 - widths.reduce((sum, width) => sum + width, 0)
  return widths
}

function walkChildren(el: Element, from: Inherited, ctx: Ctx): void {
  let inline: Node[] = []
  const flush = () => {
    if (inline.some(hasContent)) {
      const holder = el.ownerDocument.createElement('p')
      for (const node of inline) holder.append(node.cloneNode(true))
      pushText(ctx, holder.outerHTML, from)
    }
    inline = []
  }
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      inline.push(node)
    } else if (node instanceof Element && !SKIP.has(tagOf(node)) && !isHidden(node)) {
      const isInline = INLINE.has(tagOf(node)) && !node.querySelector(STRUCTURE) && !(tagOf(node) === 'a' && buttonSource(node))
      if (isInline) {
        inline.push(node)
      } else {
        flush()
        walk(node, from, ctx)
      }
    }
  }
  flush()
}

function walk(el: Element, parent: Inherited, ctx: Ctx): void {
  const tag = tagOf(el)
  if (/^h[1-6]$/.test(tag)) {
    for (const img of el.querySelectorAll('img')) pushImage(ctx, img, inherit(el, parent), img.closest('a') ?? undefined)
    return pushHeading(ctx, el, parent)
  }
  const own = inherit(el, parent)
  // la celda que solo pinta un botón no es fondo de sección
  if (tag === 'td' && Array.from(el.querySelectorAll(':scope > a')).some((a) => buttonSource(a) === el)) own.background = parent.background
  if (tag === 'img') return pushImage(ctx, el, parent)
  if (tag === 'hr') return push(ctx, createBlock('divider'), parent.background)
  if (tag === 'a') {
    const source = buttonSource(el)
    if (source) return pushButton(ctx, el, source, parent)
    const image = el.querySelector('img')
    if (image && !el.textContent?.trim()) return pushImage(ctx, image, own, el)
    return walkChildren(el, own, ctx)
  }
  if (TEXT_BLOCKS.has(tag)) {
    if (el.querySelector('img, table, svg, video') || Array.from(el.querySelectorAll('a')).some(buttonSource)) return walkChildren(el, own, ctx)
    if (hasContent(el)) pushText(ctx, el.outerHTML, own)
    return
  }
  if (tag === 'table' && el.querySelector(':scope > thead > tr > th, :scope > tbody > tr > th, :scope > tr > th') && el.getAttribute('role') !== 'presentation' && !el.querySelector(STRUCTURE)) {
    return pushTable(ctx, el as HTMLTableElement, own)
  }
  if (INLINE.has(tag)) return walkChildren(el, own, ctx)
  if (!CONTAINERS.has(tag)) {
    if (hasContent(el)) pushHtml(ctx, el, own)
    return
  }
  const borderOnly = !hasContent(el) && Number.parseFloat(styleOf(el).borderTopWidth) > 0
  if (borderOnly) {
    const divider = createBlock('divider')
    if (divider.type === 'divider') {
      divider.style.color = toHex(styleOf(el).borderTopColor) ?? divider.style.color
      divider.style.thickness = Number.parseFloat(styleOf(el).borderTopWidth)
    }
    return push(ctx, divider, own.background)
  }

  const cells = ctx.flat ? [] : columnElements(el)
  if (cells.length) {
    const columns = cells.map((cell) => {
      const inner: Ctx = { sections: [], flat: true, warnings: ctx.warnings }
      walk(cell, own, inner)
      return inner.sections.flatMap((section) => section.columns.flat())
    })
    ctx.sections.push({
      widths: columnWidths(cells),
      columns,
      background: own.background,
      columnBackgrounds: cells.map((cell) => backgroundOf(cell)),
    })
    return
  }
  walkChildren(el, own, ctx)
}

function contentWidth(body: Element): number | undefined {
  for (const el of body.querySelectorAll('table, div')) {
    const width = px(styleOf(el).maxWidth) ?? px(styleOf(el).width) ?? px(el.getAttribute('width'))
    if (width && width >= 320 && width <= 900) return Math.round(width)
  }
  return undefined
}

/**
 * Convierte HTML de correo en un diseño editable. Es una aproximación: usa estilos inline y
 * atributos, no CSS de <style>, y conserva como bloque HTML lo que no sabe mapear.
 */
export function htmlToDocument(html: string): { document: EmailDocument; warnings: HtmlImportWarning[] } {
  const parsed = new DOMParser().parseFromString(html, 'text/html')
  const document = createDocument()
  const { body } = parsed
  const { settings } = document
  const warnings = new Set<HtmlImportWarning>()
  if (Array.from(parsed.querySelectorAll('style')).some((style) => style.textContent?.trim())) warnings.add('styles')

  const language = parsed.documentElement.getAttribute('lang')?.trim()
  if (language) settings.language = language
  settings.htmlTitle = parsed.title.trim()
  settings.contentWidth = contentWidth(body) ?? settings.contentWidth
  settings.backgroundColor = backgroundOf(body) ?? settings.backgroundColor
  settings.textColor = toHex(styleOf(body).color) ?? settings.textColor
  if (styleOf(body).fontFamily) settings.fontFamily = styleOf(body).fontFamily
  const preheader = Array.from(body.children).slice(0, 3).find((el) => isHidden(el) && el.textContent?.trim())
  if (preheader) settings.preheader = preheader.textContent!.replace(/[\s\u200c\u00a0\u034f]+/g, ' ').trim()

  const ctx: Ctx = { sections: [], flat: false, warnings }
  walk(body, {}, ctx)
  document.rows = ctx.sections.map((section) => {
    const row = createRow(section.widths)
    if (section.background && section.background !== settings.backgroundColor) {
      row.style.contentBackgroundColor = section.background
    }
    row.columns.forEach((column, i) => {
      column.blocks = section.columns[i]
      column.style.backgroundColor = section.columnBackgrounds?.[i] ?? 'transparent'
    })
    return row
  })
  return { document, warnings: Array.from(warnings) }
}
