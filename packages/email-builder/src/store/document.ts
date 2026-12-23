import { defineStore } from 'pinia'
import { computed, ref, toRaw } from 'vue'
import type { Block, BlockType, Column, EmailDocument, EmailSettings, Row } from '../schema'
import { createBlock, createColumn, createId, createDocument, createRow, zEmailDocument } from '../schema'
import { readVersionHistory, writeVersionHistory, type VersionHistoryOptions, type VersionSnapshot } from '../versionHistory'

export type Selection = { kind: 'row' | 'block'; id: string }

export const HISTORY_LIMIT = 50
const COALESCE_MS = 600

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

function copyRow(row: Row): Row {
  const copy = clone(row)
  copy.id = createId('row')
  for (const col of copy.columns) {
    col.id = createId('col')
    for (const b of col.blocks) b.id = createId('blk')
  }
  return copy
}

/** Fila o bloque suelto que se puede insertar (portapapeles, bloques guardados). */
export type InsertableContent = { kind: 'row'; content: Row } | { kind: 'block'; content: Block }

export const useDocumentStore = defineStore('vmd-document', () => {
  const doc = ref<EmailDocument>(createDocument())
  const selection = ref<Selection | null>(null)
  const past = ref<string[]>([])
  const future = ref<string[]>([])

  let lastCommitKey: string | null = null
  let lastCommitAt = 0
  // commits acumulados desde que arrancó el store. Solo lo leen historyMark/mergeCommitsSince:
  // a diferencia de past.length, no se estanca al llegar a HISTORY_LIMIT.
  let commitCount = 0

  /** Guarda snapshot ANTES de mutar. `coalesceKey` agrupa ráfagas (p.ej. tipeo). */
  function commit(coalesceKey?: string) {
    const now = Date.now()
    if (coalesceKey && coalesceKey === lastCommitKey && now - lastCommitAt < COALESCE_MS) {
      lastCommitAt = now
      return
    }
    past.value.push(JSON.stringify(doc.value))
    if (past.value.length > HISTORY_LIMIT) past.value.shift()
    commitCount++
    future.value = []
    lastCommitKey = coalesceKey ?? null
    lastCommitAt = now
  }

  function findRow(id: string): Row | undefined {
    return doc.value.rows.find((r) => r.id === id)
  }

  function findColumn(columnId: string): { row: Row; column: Column } | undefined {
    for (const row of doc.value.rows) {
      const column = row.columns.find((c) => c.id === columnId)
      if (column) return { row, column }
    }
    return undefined
  }

  function findBlock(id: string): { row: Row; column: Column; index: number; block: Block } | undefined {
    for (const row of doc.value.rows) {
      for (const column of row.columns) {
        const index = column.blocks.findIndex((b) => b.id === id)
        if (index !== -1) return { row, column, index, block: column.blocks[index] }
      }
    }
    return undefined
  }

  const selectedBlock = computed<Block | null>(() =>
    selection.value?.kind === 'block' ? (findBlock(selection.value.id)?.block ?? null) : null,
  )
  const selectedRow = computed<Row | null>(() =>
    selection.value?.kind === 'row' ? (findRow(selection.value.id) ?? null) : null,
  )

  function addRow(widths: number[], index?: number): Row {
    commit()
    const row = createRow(widths)
    doc.value.rows.splice(index ?? doc.value.rows.length, 0, row)
    return row
  }

  function removeRow(id: string) {
    commit()
    doc.value.rows = doc.value.rows.filter((r) => r.id !== id)
    clearDanglingSelection()
  }

  function duplicateRow(id: string) {
    const idx = doc.value.rows.findIndex((r) => r.id === id)
    if (idx === -1) return
    commit()
    doc.value.rows.splice(idx + 1, 0, copyRow(doc.value.rows[idx]))
  }

  function replaceRows(rows: Row[]) {
    commit('dnd-rows')
    doc.value.rows = rows
  }

  /** Mueve una fila a `toIndex` (índice en la lista final tras quitarla). Un solo paso de historial. */
  function moveRow(rowId: string, toIndex: number) {
    const from = doc.value.rows.findIndex((r) => r.id === rowId)
    if (from === -1) return
    commit()
    const [row] = doc.value.rows.splice(from, 1)
    const clamped = Math.max(0, Math.min(toIndex, doc.value.rows.length))
    doc.value.rows.splice(clamped, 0, row)
  }

  /**
   * Cambia la estructura de columnas de una fila conservando el contenido:
   * reutiliza las columnas existentes (ajustando su ancho); si se reduce el número
   * de columnas, los bloques sobrantes se anexan a la última columna; si aumenta,
   * se agregan columnas vacías. Un solo paso de historial.
   */
  function setRowColumns(rowId: string, widths: number[]) {
    const row = findRow(rowId)
    if (!row || widths.length === 0) return
    const unchanged =
      row.columns.length === widths.length && row.columns.every((c, i) => c.widthPct === widths[i])
    if (unchanged) return
    commit()
    const old = row.columns
    const next: Column[] = widths.map((w, i) => {
      const existing = old[i]
      if (existing) {
        existing.widthPct = w
        return existing
      }
      return createColumn(w)
    })
    if (old.length > widths.length) {
      const last = next[next.length - 1]
      for (let i = widths.length; i < old.length; i++) last.blocks.push(...old[i].blocks)
    }
    row.columns = next
  }

  function addBlockToColumn(columnId: string, type: BlockType, index?: number): Block {
    const found = findColumn(columnId)
    if (!found) throw new Error(`Columna no encontrada: ${columnId}`)
    commit()
    const block = createBlock(type)
    found.column.blocks.splice(index ?? found.column.blocks.length, 0, block)
    return block
  }

  /** Inserta un bloque ya construido (se le asigna id nuevo) en `columnId` en `index`. */
  function insertBlockAt(columnId: string, block: Block, index?: number): Block | undefined {
    const found = findColumn(columnId)
    if (!found) return undefined
    commit()
    const copy = clone(block)
    copy.id = createId('blk')
    found.column.blocks.splice(index ?? found.column.blocks.length, 0, copy)
    return copy
  }

  function removeBlock(id: string) {
    const found = findBlock(id)
    if (!found) return
    commit()
    found.column.blocks.splice(found.index, 1)
    clearDanglingSelection()
  }

  function duplicateBlock(id: string) {
    const found = findBlock(id)
    if (!found) return
    commit()
    const copy = clone(found.block)
    copy.id = createId('blk')
    found.column.blocks.splice(found.index + 1, 0, copy)
  }

  /**
   * Inserta una copia (ids nuevos) después de la selección, o al final si no hay, y la selecciona.
   * Un solo paso de historial.
   */
  function insertContent(item: InsertableContent) {
    const selectedRowId = selection.value?.kind === 'block' ? findBlock(selection.value.id)?.row.id : selection.value?.id
    const rowIndex = doc.value.rows.findIndex((r) => r.id === selectedRowId)
    if (item.kind === 'row') {
      commit()
      const copy = copyRow(item.content)
      doc.value.rows.splice(rowIndex === -1 ? doc.value.rows.length : rowIndex + 1, 0, copy)
      select({ kind: 'row', id: copy.id })
      return
    }
    const target = selection.value?.kind === 'block' ? findBlock(selection.value.id) : undefined
    const row = rowIndex === -1 ? doc.value.rows.at(-1) : doc.value.rows[rowIndex]
    commit()
    const copy = clone(item.content)
    copy.id = createId('blk')
    if (target) {
      target.column.blocks.splice(target.index + 1, 0, copy)
    } else if (row?.columns.length) {
      row.columns[0].blocks.push(copy)
    } else {
      const created = createRow([100])
      created.columns[0].blocks.push(copy)
      doc.value.rows.push(created)
    }
    select({ kind: 'block', id: copy.id })
  }

  let clipboard: InsertableContent | null = null

  /** Copia la selección al portapapeles interno del editor. Devuelve false si no hay nada seleccionado. */
  function copySelection(): boolean {
    if (selectedBlock.value) clipboard = { kind: 'block', content: clone(selectedBlock.value) }
    else if (selectedRow.value) clipboard = { kind: 'row', content: clone(selectedRow.value) }
    else return false
    return true
  }
  function pasteClipboard(): boolean {
    if (!clipboard) return false
    insertContent(clipboard)
    return true
  }
  function duplicateSelection() {
    if (selection.value?.kind === 'block') duplicateBlock(selection.value.id)
    else if (selection.value) duplicateRow(selection.value.id)
  }
  function removeSelection() {
    if (selection.value?.kind === 'block') removeBlock(selection.value.id)
    else if (selection.value) removeRow(selection.value.id)
  }

  /** Mueve una columna completa (ancho, estilo y contenido) dentro de su fila. */
  function moveColumn(rowId: string, from: number, to: number) {
    const row = findRow(rowId)
    if (!row || from === to || !row.columns[from] || !row.columns[to]) return
    commit()
    row.columns.splice(to, 0, ...row.columns.splice(from, 1))
  }

  function replaceColumnBlocks(columnId: string, blocks: Block[]) {
    const found = findColumn(columnId)
    if (!found) return
    commit('dnd-blocks')
    found.column.blocks = blocks
  }

  /** Mueve un bloque a otra (o la misma) columna en `toIndex`. Un solo paso de historial. */
  function moveBlock(blockId: string, toColumnId: string, toIndex: number) {
    const src = findBlock(blockId)
    const dst = findColumn(toColumnId)
    if (!src || !dst) return
    commit()
    src.column.blocks.splice(src.index, 1)
    // si es la misma columna y el destino estaba después del origen, el índice se corrió al quitar
    let idx = toIndex
    if (src.column === dst.column && toIndex > src.index) idx -= 1
    dst.column.blocks.splice(Math.max(0, Math.min(idx, dst.column.blocks.length)), 0, src.block)
  }

  function updateBlock(id: string, patch: Record<string, unknown>) {
    const found = findBlock(id)
    if (!found) return
    commit(`block:${id}`)
    deepMerge(found.block as unknown as Record<string, unknown>, patch)
  }

  function updateRowStyle(id: string, patch: Record<string, unknown>) {
    const row = findRow(id)
    if (!row) return
    commit(`row:${id}`)
    deepMerge(row.style as unknown as Record<string, unknown>, patch)
  }

  function updateRow(id: string, patch: Record<string, unknown>) {
    const row = findRow(id)
    if (!row) return
    commit(`row:${id}`)
    deepMerge(row as unknown as Record<string, unknown>, patch)
  }

  function updateColumn(columnId: string, patch: Record<string, unknown>) {
    const found = findColumn(columnId)
    if (!found) return
    commit(`col:${columnId}`)
    deepMerge(found.column as unknown as Record<string, unknown>, patch)
  }

  function updateSettings(patch: Partial<EmailSettings>) {
    commit('settings')
    Object.assign(doc.value.settings, patch)
  }

  function select(sel: Selection | null) {
    selection.value = sel
  }

  function clearDanglingSelection() {
    if (!selection.value) return
    const { kind, id } = selection.value
    const exists = kind === 'row' ? Boolean(findRow(id)) : Boolean(findBlock(id))
    if (!exists) selection.value = null
  }

  function loadDesign(next: EmailDocument) {
    commit()
    // normaliza vía zod: documentos guardados antes de agregar un campo nuevo (con
    // .default()) llegan sin él — parse() lo completa en vez de dejarlo undefined.
    const parsed = zEmailDocument.safeParse(clone(next))
    doc.value = parsed.success ? parsed.data : clone(next)
    selection.value = null
  }

  const versions = ref<VersionSnapshot[]>([])
  const versionHistoryPersistent = ref(false)
  const versionHistoryError = ref<'load' | 'save' | 'delete' | null>(null)
  let versionDestination: VersionHistoryOptions | undefined

  function configureVersionHistory(options?: VersionHistoryOptions): boolean {
    const next = options?.key.trim() ? { key: options.key, storage: toRaw(options.storage) } : undefined
    if (next?.key === versionDestination?.key && next?.storage === versionDestination?.storage) return false

    versionDestination = next
    versionHistoryPersistent.value = next !== undefined
    versionHistoryError.value = null
    versions.value = []
    refreshVersions()
    return true
  }

  function refreshVersions(): boolean {
    if (!versionDestination) return true

    try {
      versions.value = readVersionHistory(versionDestination)
      versionHistoryError.value = null
      return true
    } catch {
      versionHistoryError.value = 'load'
      return false
    }
  }

  function updateVersions(operation: 'save' | 'delete', update: (current: VersionSnapshot[]) => VersionSnapshot[]): boolean {
    if (!refreshVersions()) return false

    try {
      const next = update(versions.value)
      if (versionDestination) writeVersionHistory(versionDestination, next)
      versions.value = next
      versionHistoryError.value = null
      return true
    } catch {
      versionHistoryError.value = operation
      return false
    }
  }

  function saveVersion(name: string) {
    const trimmed = name.trim()
    if (!trimmed) return false

    return updateVersions('save', (current) => [
      ...current,
      { id: createId('ver'), name: trimmed, at: Date.now(), doc: clone(doc.value) },
    ])
  }
  function loadVersion(id: string) {
    const v = versions.value.find((x) => x.id === id)
    if (v) loadDesign(v.doc)
  }
  function deleteVersion(id: string) {
    return updateVersions('delete', (current) => current.filter((x) => x.id !== id))
  }

  const canUndo = computed(() => past.value.length > 0)
  const canRedo = computed(() => future.value.length > 0)

  function undo() {
    const prev = past.value.pop()
    if (prev === undefined) return
    future.value.push(JSON.stringify(doc.value))
    doc.value = JSON.parse(prev) as EmailDocument
    lastCommitKey = null
    clearDanglingSelection()
  }

  function redo() {
    const next = future.value.pop()
    if (next === undefined) return
    past.value.push(JSON.stringify(doc.value))
    doc.value = JSON.parse(next) as EmailDocument
    lastCommitKey = null
    clearDanglingSelection()
  }

  function resetHistory() {
    past.value = []
    future.value = []
    lastCommitKey = null
  }

  /** Corta la coalescencia sin tocar past/future: el próximo commit(coalesceKey) no fusiona con el anterior. */
  function sealHistory() {
    lastCommitKey = null
  }

  /**
   * Marca el estado actual del historial. Se llama JUSTO DESPUÉS del `commit()` cuyo snapshot
   * debe sobrevivir; `mergeCommitsSince(marca)` descarta después todo lo que se haya apilado
   * a partir de ahí. Ver `mergeCommitsSince`.
   */
  function historyMark(): number {
    return commitCount
  }

  /**
   * Descarta de `past` todos los commits apilados después de `marca`, de modo que la operación
   * completa se deshaga con un solo undo. Se usa cuando un drop dispara varios `commit()`
   * internos (crear fila + insertar bloque; o escribir destino + vaciar origen al mover una
   * imagen) y el usuario espera revertirlo de una sola vez.
   *
   * Contamos commits en vez de comparar longitudes de `past`: al llegar a `HISTORY_LIMIT`,
   * cada `commit()` hace `push` e inmediatamente `shift`, así que la longitud DEJA DE CRECER
   * y cualquier truco basado en "cuántas entradas había antes" nunca vuelve a cumplirse — el
   * recorte no se ejecuta, sobrevive un snapshot intermedio y el primer undo deja el documento
   * a mitad de la operación (p. ej. la imagen visible en origen y destino a la vez). Tampoco
   * comparamos el CONTENIDO del snapshot: dos entradas pueden ser iguales si el documento pasó
   * dos veces por el mismo estado, y ahí la búsqueda por valor recortaría de menos.
   *
   * La marca solo vale dentro de una misma operación síncrona, y se consume una sola vez: la
   * invalidan tanto un `undo()`/`redo()` intercalado (no tocan el contador, así que el recorte
   * se pasaría o se quedaría corto) como otro `mergeCommitsSince` intermedio (que rebobina el
   * contador y deja a la marca externa contando de menos). Ningún llamador hace ninguna de las
   * dos cosas: todos marcan y fusionan dentro de la misma función, sin anidar.
   */
  function mergeCommitsSince(mark: number) {
    // acotado por past.length: si los commits intermedios empujaron las entradas viejas fuera
    // del límite, se descarta lo que quede en vez de vaciar el array de más.
    let extra = Math.min(commitCount - mark, past.value.length)
    while (extra-- > 0) past.value.pop()
    commitCount = mark
  }

  function exportJson(): string {
    return JSON.stringify(doc.value, null, 2)
  }

  function importJson(text: string): { ok: true } | { ok: false; error: string } {
    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch {
      return { ok: false, error: 'El archivo no es JSON válido.' }
    }
    const result = zEmailDocument.safeParse(parsed)
    if (!result.success) {
      const issues = result.error.issues
        .slice(0, 3)
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; ')
      return { ok: false, error: `El diseño no es válido — ${issues}` }
    }
    loadDesign(result.data)
    return { ok: true }
  }

  return {
    doc, selection, past, future,
    selectedBlock, selectedRow,
    commit, findRow, findColumn, findBlock,
    addRow, removeRow, duplicateRow, replaceRows, moveRow, setRowColumns,
    addBlockToColumn, insertBlockAt, removeBlock, duplicateBlock, replaceColumnBlocks, moveBlock,
    insertContent, copySelection, pasteClipboard, duplicateSelection, removeSelection, moveColumn,
    updateBlock, updateRowStyle, updateRow, updateColumn, updateSettings,
    select, loadDesign,
    canUndo, canRedo, undo, redo, resetHistory, sealHistory, historyMark, mergeCommitsSince, exportJson, importJson,
    versions, versionHistoryPersistent, versionHistoryError, configureVersionHistory, refreshVersions,
    saveVersion, loadVersion, deleteVersion,
  }
})

function deepMerge(target: Record<string, unknown>, patch: Record<string, unknown>) {
  for (const [key, value] of Object.entries(patch)) {
    const current = target[key]
    if (
      value && typeof value === 'object' && !Array.isArray(value) &&
      current && typeof current === 'object' && !Array.isArray(current)
    ) {
      deepMerge(current as Record<string, unknown>, value as Record<string, unknown>)
    } else {
      target[key] = value as unknown
    }
  }
}
