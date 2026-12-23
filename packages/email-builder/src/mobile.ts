import type { Align, Block } from './schema'

/** Tipos cuyo tamaño de fuente / alineación se puede sobrescribir en móvil. El padding aplica a todos. */
const FONT_SIZE_TYPES: readonly Block['type'][] = ['heading', 'text', 'button', 'menu']
const ALIGN_TYPES: readonly Block['type'][] = ['heading', 'text', 'image', 'button', 'menu', 'social']

export function supportsMobileFontSize(block: Block): boolean {
  return FONT_SIZE_TYPES.includes(block.type)
}
export function supportsMobileAlign(block: Block): boolean {
  return ALIGN_TYPES.includes(block.type)
}

export function blockAlign(block: Block): Align {
  if ('align' in block) return block.align
  return 'align' in block.style ? block.style.align : 'left'
}
export function blockFontSize(block: Block): number {
  return 'fontSize' in block.style ? block.style.fontSize : 14
}

/** Bloque con los valores móviles aplicados, para el lienzo. Devuelve el mismo objeto si no hay cambios. */
export function withMobileStyles<T extends Block>(block: T): T {
  const mobile = block.mobile
  if (!mobile) return block
  const align = supportsMobileAlign(block) ? mobile.align : undefined
  const fontSize = supportsMobileFontSize(block) ? mobile.fontSize : undefined
  const alignOnBlock = 'align' in block
  return {
    ...block,
    ...(align && alignOnBlock ? { align } : {}),
    style: {
      ...block.style,
      ...(mobile.padding ? { padding: mobile.padding } : {}),
      ...(fontSize ? { fontSize } : {}),
      ...(align && !alignOnBlock ? { align } : {}),
    },
  }
}

/** Reglas para la media query móvil. Lista vacía si el bloque no sobrescribe nada. */
export function mobileCssRules(block: Block, className: string): string[] {
  const { padding, align, fontSize } = block.mobile ?? {}
  const text = [
    align && supportsMobileAlign(block) ? `text-align:${align} !important;` : '',
    fontSize && supportsMobileFontSize(block) ? `font-size:${fontSize}px !important;` : '',
  ].filter(Boolean)
  const cell = [
    padding ? `padding:${padding.top}px ${padding.right}px ${padding.bottom}px ${padding.left}px !important;` : '',
    ...text,
  ].filter(Boolean)
  if (!cell.length) return []

  const rules = [`.${className} { ${cell.join(' ')} }`]
  if (block.type === 'heading' && text.length) rules.push(`.${className} h${block.level} { ${text.join(' ')} }`)
  if ((block.type === 'button' || block.type === 'menu') && fontSize) {
    rules.push(`.${className} a { font-size:${fontSize}px !important; }`)
  }
  // las tablas anidadas se alinean con márgenes: text-align no las mueve en todos los clientes
  if (align && (block.type === 'button' || block.type === 'image' || block.type === 'social')) {
    const left = align === 'left' ? '0' : 'auto'
    const right = align === 'right' ? '0' : 'auto'
    rules.push(`.${className} > table { margin-left:${left} !important; margin-right:${right} !important; }`)
  }
  return rules
}
