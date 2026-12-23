import { z } from 'zod'
import { zBlock, zRow } from './schema'

const zSavedBlock = z.discriminatedUnion('kind', [
  z.object({ id: z.string().min(1), name: z.string().min(1), kind: z.literal('row'), content: zRow }),
  z.object({ id: z.string().min(1), name: z.string().min(1), kind: z.literal('block'), content: zBlock }),
])

/** Fila o bloque guardado para reutilizar en otros correos. */
export type SavedBlock = z.infer<typeof zSavedBlock>

/** Almacenamiento del integrador para bloques guardados. */
export type SavedBlocksOptions = {
  list: () => Promise<SavedBlock[]>
  save: (item: SavedBlock) => Promise<void>
  delete: (id: string) => Promise<void>
}

/** Descarta entradas que no cumplen el esquema actual. */
export function parseSavedBlocks(items: unknown): SavedBlock[] {
  if (!Array.isArray(items)) return []
  return items.flatMap((item) => {
    const result = zSavedBlock.safeParse(item)
    return result.success ? [result.data] : []
  })
}

/** Adaptador listo para usar sobre `localStorage` (u otro `Storage`). */
export function createLocalSavedBlocks(key: string, storage?: Storage): SavedBlocksOptions {
  const target = () => storage ?? window.localStorage
  const readRaw = (): unknown[] => {
    const raw = target().getItem(key)
    if (raw === null) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) throw new Error('Saved blocks storage is not a list.')
    return parsed
  }
  const hasId = (item: unknown, id: string) => (item as { id?: unknown } | null)?.id === id
  return {
    list: async () => parseSavedBlocks(readRaw()),
    save: async (item) => {
      target().setItem(key, JSON.stringify([...readRaw().filter((entry) => !hasId(entry, item.id)), item]))
    },
    delete: async (id) => {
      target().setItem(key, JSON.stringify(readRaw().filter((entry) => !hasId(entry, id))))
    },
  }
}
