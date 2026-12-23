<template>
  <div class="vmd-modal" @click.self="emit('close')">
    <div class="vmd-modal-box vmd-review-box">
      <div class="vmd-preview-bar">
        <h3 class="vmd-inspector-title">{{ t('review.title') }}</h3>
        <button type="button" class="vmd-btn vmd-btn--icon" :aria-label="t('common.close')" @click="emit('close')">
          <span class="vmd-ico" aria-hidden="true" v-html="ICONS.close" />
        </button>
      </div>
      <div class="vmd-review-body">
        <p v-if="!report" role="alert">{{ t('review.error') }}</p>
        <template v-else>
          <p v-if="clear">{{ t('review.clear') }}</p>
          <section v-if="report.emptyLinks.length" data-review="links">
            <h4>{{ t('review.linksTitle') }}</h4>
            <p>{{ t('review.linksHelp') }}</p>
            <ul><li v-for="(label, i) in report.emptyLinks" :key="i">{{ label }}</li></ul>
          </section>
          <section v-if="report.missingUnsubscribe" data-review="unsubscribe">
            <h4>{{ t('review.unsubscribeTitle') }}</h4>
            <p>{{ t('review.unsubscribeHelp') }}</p>
          </section>
          <section v-if="report.lowContrast.length" data-review="contrast">
            <h4>{{ t('review.contrastTitle') }}</h4>
            <p>{{ t('review.contrastHelp') }}</p>
            <ul><li v-for="(item, i) in report.lowContrast" :key="i">{{ item.text }} ({{ item.ratio.toFixed(1) }}:1)</li></ul>
          </section>
          <section v-if="report.missingAlt.length">
            <h4>{{ t('review.altTitle') }}</h4>
            <p>{{ t('review.altHelp') }}</p>
            <ol>
              <li v-for="item in report.missingAlt" :key="item.position" :value="item.position">
                {{ item.label || t('review.image') }}
              </li>
            </ol>
          </section>
          <section v-if="report.variables.length">
            <h4>{{ t('review.variablesTitle') }}</h4>
            <p>{{ t('review.variablesHelp') }}</p>
            <ul>
              <li v-for="item in report.variables" :key="item.name" :data-variable="item.name">
                <code v-text="'{{' + item.name + '}}'" />
                <span>{{ t(item.configured ? 'review.configured' : 'review.unrecognized') }}</span>
              </li>
            </ul>
          </section>
          <section data-review="size">
            <h4>{{ t('review.sizeTitle') }}: {{ (report.sizeBytes / 1024).toFixed(1) }} KB</h4>
            <p>{{ t(`review.size.${report.sizeStatus}`) }}</p>
          </section>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { EmailReview } from '../export/review'
import { useI18n } from '../i18n/useI18n'
import { ICONS } from './icons'

const props = defineProps<{ report: EmailReview | null }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const clear = computed(() => {
  const r = props.report
  return r !== null && !r.missingAlt.length && !r.variables.length && !r.emptyLinks.length
    && !r.lowContrast.length && !r.missingUnsubscribe
})
</script>

<style scoped>
.vmd-review-box { width: min(90vw, 580px); max-height: 88vh; display: flex; flex-direction: column; }
.vmd-review-box h3 { align-self: center; margin: 0; }
.vmd-review-body { overflow: auto; padding: 16px; overflow-wrap: anywhere; }
.vmd-review-body h4 { margin: 0 0 6px; }
.vmd-review-body p { margin: 0; color: var(--vmd-muted); }
.vmd-review-body p + section, .vmd-review-body section + section { margin-top: 18px; }
.vmd-review-body ol, .vmd-review-body ul { margin: 10px 0 0; padding-inline-start: 24px; }
.vmd-review-body li + li { margin-top: 6px; }
.vmd-review-body code { margin-inline-end: 8px; }
</style>
