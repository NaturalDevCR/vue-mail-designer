<template>
  <div ref="barEl" class="vmd-canvasbar">
    <div class="vmd-toolbar-group">
      <button type="button" class="vmd-btn vmd-btn--icon" data-action="undo" :disabled="!store.canUndo" :title="`${t('canvasbar.undo')} (⌘Z)`" @click="store.undo()"><span class="vmd-ico" v-html="ICONS.undo" /></button>
      <button type="button" class="vmd-btn vmd-btn--icon" data-action="redo" :disabled="!store.canRedo" :title="`${t('canvasbar.redo')} (⌘⇧Z)`" @click="store.redo()"><span class="vmd-ico" v-html="ICONS.redo" /></button>
    </div>
    <div class="vmd-canvasbar-center">
      <button type="button" class="vmd-btn vmd-btn--icon" :class="{ 'vmd-active': ui.canvasDevice === 'desktop' }" data-device="desktop" :title="t('canvasbar.desktop')" @click="ui.canvasDevice = 'desktop'"><span class="vmd-ico" v-html="ICONS.desktop" /></button>
      <button type="button" class="vmd-btn vmd-btn--icon" :class="{ 'vmd-active': ui.canvasDevice === 'mobile' }" data-device="mobile" :title="t('canvasbar.mobile')" @click="ui.canvasDevice = 'mobile'"><span class="vmd-ico" v-html="ICONS.mobile" /></button>
    </div>
    <div class="vmd-toolbar-group">
      <button type="button" class="vmd-btn vmd-btn--icon" data-action="preview" :title="t('canvasbar.preview')" @click="ui.previewOpen = true"><span class="vmd-ico" v-html="ICONS.preview" /></button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from '../i18n/useI18n'
import { useDocumentStore } from '../store/document'
import { useBuilderPinia } from '../store/keys'
import { useUiStore } from '../store/ui'
import { ICONS } from './icons'

const pinia = useBuilderPinia()
const store = useDocumentStore(pinia)
const ui = useUiStore(pinia)
const { t } = useI18n()
const barEl = ref<HTMLElement | null>(null)
let root: HTMLElement | null = null

function onKeydown(e: KeyboardEvent) {
  if (e.defaultPrevented) return
  const t = e.target as HTMLElement | null
  // no interceptar edición de texto (inputs del host o del builder, y el editor Tiptap)
  if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return

  const meta = e.metaKey || e.ctrlKey
  if (meta && e.key.toLowerCase() === 'z') {
    e.preventDefault()
    if (e.shiftKey) store.redo()
    else store.undo()
    return
  }

  // copiar, pegar y borrar solo desde el lienzo: Backspace sobre un botón del panel no debe borrar nada
  if (!t?.closest('.vmd-canvas-area') || !runCanvasShortcut(e.key.toLowerCase(), meta)) return
  e.preventDefault()
  // al borrar, el elemento con foco puede desaparecer y los atajos dejarían de llegar
  root?.querySelector<HTMLElement>('.vmd-canvas-area')?.focus({ preventScroll: true })
}

function runCanvasShortcut(key: string, meta: boolean): boolean {
  if (meta && key === 'v') return store.pasteClipboard()
  if (!store.selection) return false
  if (meta) {
    // con texto seleccionado se respeta la copia nativa del navegador
    if ((key === 'c' || key === 'x') && window.getSelection()?.toString()) return false
    if (key === 'c') return store.copySelection()
    if (key === 'x') {
      if (store.copySelection()) store.removeSelection()
      return true
    }
    if (key === 'd') {
      store.duplicateSelection()
      return true
    }
    return false
  }
  if (key === 'delete' || key === 'backspace') {
    store.removeSelection()
    return true
  }
  if (key === 'escape') {
    store.select(null)
    return true
  }
  return false
}
onMounted(() => {
  root = barEl.value?.closest('.vmd-root') ?? null
  root?.addEventListener('keydown', onKeydown)
})
onUnmounted(() => root?.removeEventListener('keydown', onKeydown))
</script>
