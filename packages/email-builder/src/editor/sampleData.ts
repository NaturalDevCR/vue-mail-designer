import type { MergeTagDef } from '../options'
import { escapeHtml } from '../render/html'
import type { EmailDocument } from '../schema'

/** Sustituye `{{variable}}` por su valor de ejemplo. Solo para vista previa, nunca para exportar. */
export function applySampleData(html: string, tags: MergeTagDef[]): string {
  const samples = new Map(tags.flatMap((tag) => (tag.sample === undefined ? [] : [[tag.value.trim(), tag.sample] as const])))
  if (!samples.size) return html
  return html.replace(/(?<!\{)\{\{\s*([^{}]+?)\s*\}\}(?!\})/g, (match, name: string) => {
    const sample = samples.get(name)
    return sample === undefined ? match : escapeHtml(sample)
  })
}

/** Copia sin condiciones: su código es texto de la plataforma de envío y se vería en la vista previa. */
export function withoutConditions(doc: EmailDocument): EmailDocument {
  return {
    ...doc,
    rows: doc.rows.map((row) => ({
      ...row,
      displayCondition: undefined,
      columns: row.columns.map((column) => ({
        ...column,
        blocks: column.blocks.map((block) => ({ ...block, displayCondition: undefined })),
      })),
    })),
  }
}
