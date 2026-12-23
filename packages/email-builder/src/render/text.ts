import type { CustomBlockDef } from '../options'
import type { Block, DisplayCondition, EmailDocument } from '../schema'
import { convertMergeTags } from './html'

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®', trade: '™',
  hellip: '…', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', bull: '•', middot: '·',
}

/** Decodifica en una sola pasada, para que `&amp;lt;` quede como `&lt;` y no como `<`. */
function decodeEntities(value: string): string {
  return value.replace(/&(?:#x([\da-f]+)|#(\d+)|([a-z]+));/gi, (match, hex?: string, dec?: string, name?: string) => {
    if (name) return ENTITIES[name.toLowerCase()] ?? match
    const code = hex ? Number.parseInt(hex, 16) : Number(dec)
    if (code === 160) return ' '
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match
  })
}

function withLink(text: string, href?: string): string {
  if (!href) return text
  if (!text) return href
  return text === href || `mailto:${text}` === href || `tel:${text}` === href ? text : `${text} (${href})`
}

/** Convierte HTML a texto legible sin depender del DOM, para poder usarse también en servidor. */
export function htmlToText(html: string): string {
  const text = convertMergeTags(html)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/<img\b[^>]*?\balt\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>/gi, (_match, a?: string, b?: string) => a ?? b ?? '')
    .replace(
      /<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a\s*>/gi,
      (_match, a: string | undefined, b: string | undefined, label: string) =>
        withLink(label.replace(/<[^>]*>/g, '').trim(), (a ?? b ?? '').trim()),
    )
    .replace(/<br\b[^>]*>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<\/(p|div|h[1-6]|ul|ol|table|blockquote|pre)\s*>/gi, '\n\n')
    .replace(/<\/(li|tr)\s*>/gi, '\n')
    .replace(/<\/t[dh]\s*>/gi, ' ')
    .replace(/<\/?[a-z][^>]*>/gi, '')
  return tidy(decodeEntities(text))
}

function tidy(text: string): string {
  return text
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n(?:\n)+(?=- )/g, (gap, offset: number, all: string) => (/(^|\n)- [^\n]*$/.test(all.slice(0, offset)) ? '\n' : gap))
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function labelled(label: string, url: string): string {
  return [label, url].filter(Boolean).join(': ')
}

function blockText(block: Block, customBlocks?: CustomBlockDef[]): string {
  switch (block.type) {
    case 'heading': return block.text.trim()
    case 'text': return htmlToText(block.html)
    case 'image': return block.src && block.alt.trim() ? withLink(block.alt.trim(), block.href) : ''
    case 'button': return labelled(block.label, block.href)
    case 'divider': return '----------'
    case 'spacer': return ''
    case 'social': return block.networks.map((n) => labelled(n.kind, n.url)).join('\n')
    case 'menu': return block.items.map((item) => labelled(item.label, item.href)).join('\n')
    case 'html': return htmlToText(block.code)
    case 'video': return block.videoUrl ? labelled(block.alt, block.videoUrl) : ''
    case 'table': return block.rows.map((cells) => cells.join(' | ')).join('\n')
    case 'gallery':
      return block.images.filter((i) => i.src && i.alt.trim()).map((i) => withLink(i.alt.trim(), i.href)).join('\n')
    case 'timer': return labelled(block.alt, block.endDate)
    case 'custom': {
      const def = customBlocks?.find((d) => d.type === block.customType)
      return def ? htmlToText(def.render(block.data)) : ''
    }
  }
}

function wrapCondition(text: string, condition?: DisplayCondition): string {
  return text && condition ? [condition.before, text, condition.after].filter(Boolean).join('\n') : text
}

/** Alternativa text/plain del correo. Lo oculto en escritorio se omite para no duplicar variantes. */
export function renderText(doc: EmailDocument, customBlocks?: CustomBlockDef[]): string {
  const rows = doc.rows
    .filter((row) => !row.hideDesktop)
    .map((row) => {
      const blocks = row.columns
        .flatMap((column) => column.blocks)
        .filter((block) => !block.hideDesktop)
        .map((block) => wrapCondition(blockText(block, customBlocks), block.displayCondition))
      return wrapCondition(blocks.filter(Boolean).join('\n\n'), row.displayCondition)
    })
    .filter(Boolean)
  return rows.length ? `${rows.join('\n\n')}\n` : ''
}
