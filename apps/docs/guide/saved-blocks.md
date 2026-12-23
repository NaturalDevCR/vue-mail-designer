# Saved blocks

Pass `savedBlocks` to let people save a row or block, such as a header or footer, and reuse it in other emails.

```vue
<script setup lang="ts">
import { EmailBuilder, createLocalSavedBlocks } from '@naturaldevcr/vue-mail-designer'

const savedBlocks = createLocalSavedBlocks('my-app:saved-blocks')
</script>

<template>
  <EmailBuilder :saved-blocks="savedBlocks" />
</template>
```

Select a row or block and use the save button in the inspector. Saved items appear in the **Blocks** tab. Inserting one adds an independent copy after the selection, or at the end when nothing is selected. Later changes to one copy do not affect the others.

`createLocalSavedBlocks(key, storage?)` keeps items in `localStorage`, so they stay in one browser. To share them with a team, implement the same shape against your backend:

```ts
import type { SavedBlocksOptions } from '@naturaldevcr/vue-mail-designer'

const savedBlocks: SavedBlocksOptions = {
  list: () => api.get('/saved-blocks'),
  save: (item) => api.post('/saved-blocks', item),
  delete: (id) => api.delete(`/saved-blocks/${id}`),
}
```

Each item is `{ id, name, kind: 'row' | 'block', content }`. Items that do not match the current schema are skipped when listed.
