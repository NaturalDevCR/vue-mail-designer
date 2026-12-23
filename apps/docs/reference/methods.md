# Methods (via ref)

Accessed by mounting the component with `ref`:

```vue
<template>
  <EmailBuilder ref="builder" v-model:design="design" />
  <button @click="handleExport">Export</button>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { EmailBuilder } from '@naturaldevcr/vue-mail-designer'

const builder = ref<InstanceType<typeof EmailBuilder>>()

function handleExport() {
  const html = builder.value?.exportHtml()
  // ...
}
</script>
```

| Method | Signature | Description |
|---|---|---|
| `exportHtml` | `(): string` | Full email HTML, ready for your sending provider. |
| `exportText` | `(): string` | Plain text version of the email, for the `text/plain` part. Content hidden on desktop is left out. |
| `exportJson` | `(): string` | The current `EmailDocument`, serialized to JSON. |
| `getDesign` | `(): EmailDocument` | The current `EmailDocument`, unserialized. |
| `loadDesign` | `(doc: EmailDocument): void` | Replaces the current document with `doc`. Undo restores the previous document. |
| `getAutosaveStatus` | `(): AutosaveStatus` | Current autosave lifecycle state: `'disabled'`, `'idle'`, `'restoring'`, `'saving'`, `'saved'`, or `'error'`. |
| `exportImage` | `(): Promise<string>` | PNG of the design, as a data URL. The browser may omit externally loaded images and fonts. Embedded images can be rendered without fetching external assets. |

The right rail's **Export** tab exposes the same HTML, JSON, import, PNG, and version workflows for users who prefer the built-in UI. Use the ref methods when the host application needs to save or load designs from its own backend.

## Pre-send review

Open **Export → Pre-send review** to check the generated email for:

- images with missing or blank alt text, except those marked as decorative
- links without a destination, such as `#` or `https://`
- a missing unsubscribe link
- text with low contrast against a solid background
- HTML close to or above about 102 KB, the size at which Gmail clips messages
- unresolved `{{variable}}` placeholders, marking the names recognized by your merge tags and special links

Check that your sending service supplies a value for every placeholder. The review only reports; it does not change the design or block the export. Use `reviewEmailHtml(html, configuredNames?)` to run the same checks from code in the browser.

## Keyboard shortcuts

These work while the canvas has focus. Use Ctrl instead of ⌘ on Windows and Linux.

| Shortcut | Action |
|---|---|
| ⌘Z / ⌘⇧Z | Undo / redo |
| ⌘C / ⌘X / ⌘V | Copy / cut / paste the selected row or block within this editor |
| ⌘D | Duplicate |
| Delete or Backspace | Delete |
| Esc | Clear the selection |

## Versions

Open **Export → Versions…** to save, restore, or delete named snapshots. Restoring a snapshot replaces the canvas and creates an entry in the undo history. Versions are kept in memory by default.

Pass `versionHistory` to keep snapshots between editor sessions. Use a stable key for each campaign and a separate key for its autosave draft.

```vue
<EmailBuilder :version-history="{ key: `campaign:${campaignId}:versions` }" />
```

The history uses browser `localStorage` by default. Pass `storage` in the options to use another `Storage` implementation. The dialog reports read and write errors and leaves malformed stored histories untouched.

## Autosave status

Use `getAutosaveStatus()` when your host UI needs a synchronous status read in addition to the autosave events:

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { EmailBuilder, type AutosaveStatus } from '@naturaldevcr/vue-mail-designer'

const builder = ref<InstanceType<typeof EmailBuilder>>()

function readAutosaveStatus(): AutosaveStatus | undefined {
  return builder.value?.getAutosaveStatus()
}
</script>
```

Pair it with `autosave-status` when you want reactive updates. See [Autosave](/guide/autosave) for the full lifecycle.
