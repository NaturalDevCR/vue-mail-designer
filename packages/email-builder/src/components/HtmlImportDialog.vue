<template>
  <div class="vmd-modal" @click.self="close">
    <div class="vmd-modal-box vmd-import-box">
      <div class="vmd-preview-bar">
        <h3 class="vmd-inspector-title" style="margin: 0">{{ t('dialog.htmlTitle') }}</h3>
        <button type="button" class="vmd-btn vmd-btn--icon" :title="t('common.close')" @click="close"><span class="vmd-ico" v-html="ICONS.close" /></button>
      </div>
      <div class="vmd-import-body">
        <p class="vmd-field-hint">{{ t('dialog.htmlHelp') }}</p>
        <label class="vmd-field-label" for="vmd-import-html">{{ t('dialog.htmlLabel') }}</label>
        <textarea id="vmd-import-html" v-model="source" class="vmd-import-json" rows="10" spellcheck="false" @input="result = null" />
        <input type="file" accept="text/html,.html,.htm" :aria-label="t('dialog.htmlFile')" @change="onFile" />
        <div class="vmd-toolbar-group">
          <button type="button" class="vmd-btn" data-action="html-load" :disabled="!source.trim()" @click="convert">{{ t('dialog.htmlConvert') }}</button>
        </div>
        <p v-if="error" class="vmd-import-error" role="alert">{{ error }}</p>
        <template v-if="result">
          <p>{{ t('dialog.htmlReady').replace('{rows}', String(result.document.rows.length)) }}</p>
          <ul v-if="result.warnings.length" class="vmd-import-warnings">
            <li v-for="warning in result.warnings" :key="warning">{{ t(`dialog.htmlWarning.${warning}`) }}</li>
          </ul>
          <div class="vmd-toolbar-group">
            <button type="button" class="vmd-btn vmd-btn--primary" data-action="html-apply" @click="apply">{{ t('common.apply') }}</button>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from '../i18n/useI18n'
import { htmlToDocument } from '../import/html'
import { useDocumentStore } from '../store/document'
import { useBuilderPinia } from '../store/keys'
import { useUiStore } from '../store/ui'
import { ICONS } from './icons'

const pinia = useBuilderPinia()
const store = useDocumentStore(pinia)
const ui = useUiStore(pinia)
const { t } = useI18n()
const source = ref('')
const error = ref('')
const result = ref<ReturnType<typeof htmlToDocument> | null>(null)

function close() {
  ui.htmlImportOpen = false
}

function convert() {
  error.value = ''
  const converted = htmlToDocument(source.value)
  if (converted.document.rows.length) {
    result.value = converted
  } else {
    result.value = null
    error.value = t('dialog.htmlEmpty')
  }
}

async function onFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  source.value = await file.text()
  convert()
}

function apply() {
  if (!result.value) return
  store.loadDesign(result.value.document)
  close()
}
</script>
