<template>
  <section class="vmd-saved">
    <div class="vmd-props-section-title">{{ t('saved.title') }}</div>
    <p v-if="failed" class="vmd-import-error" role="alert">{{ t('saved.error') }}</p>
    <p v-if="loading" class="vmd-field-hint">{{ t('common.loading') }}</p>
    <p v-else-if="!items.length && !failed" class="vmd-field-hint">{{ t('saved.empty') }}</p>
    <ul v-if="items.length" class="vmd-versions-list">
      <li v-for="item in items" :key="item.id" class="vmd-versions-item" data-saved-block>
        <button type="button" class="vmd-btn vmd-saved-insert" data-action="insert-saved" :title="t('saved.insert')" @click="store.insertContent(item)">
          <span class="vmd-ico" aria-hidden="true" v-html="ICONS.plus" />
          <span>{{ item.name }}</span>
        </button>
        <button type="button" class="vmd-mini-btn vmd-mini-btn--danger" data-action="delete-saved" :title="t('props.delete')" :aria-label="`${t('props.delete')}: ${item.name}`" @click="remove(item)">
          <span class="vmd-ico" aria-hidden="true" v-html="ICONS.trash" />
        </button>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from '../../i18n/useI18n'
import { parseSavedBlocks, type SavedBlock, type SavedBlocksOptions } from '../../savedBlocks'
import { useDocumentStore } from '../../store/document'
import { useBuilderPinia } from '../../store/keys'
import { ICONS } from '../icons'

const props = defineProps<{ source: SavedBlocksOptions }>()
const store = useDocumentStore(useBuilderPinia())
const { t } = useI18n()
const items = ref<SavedBlock[]>([])
const loading = ref(true)
const failed = ref(false)

async function load() {
  try {
    items.value = parseSavedBlocks(await props.source.list())
    failed.value = false
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}

async function remove(item: SavedBlock) {
  if (!window.confirm(t('saved.confirmDelete').replace('{name}', item.name))) return
  try {
    await props.source.delete(item.id)
    await load()
  } catch {
    failed.value = true
  }
}

onMounted(load)
</script>
