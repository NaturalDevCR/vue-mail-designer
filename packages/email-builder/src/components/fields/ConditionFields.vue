<template>
  <div data-section="condition">
    <div class="vmd-props-section-title">{{ t('condition.title') }}</div>
    <SelectField v-if="presets.length" :label="t('condition.preset')" :model-value="presetValue" :options="presetOptions" @update:model-value="pickPreset" />
    <TextField :label="t('condition.before')" :model-value="modelValue?.before ?? ''" @update:model-value="update({ before: $event })" />
    <TextField :label="t('condition.after')" :model-value="modelValue?.after ?? ''" @update:model-value="update({ after: $event })" />
    <p class="vmd-field-hint">{{ t('condition.help') }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from '../../i18n/useI18n'
import { useBuilderOptions } from '../../options'
import type { DisplayCondition } from '../../schema'
import SelectField from './SelectField.vue'
import TextField from './TextField.vue'

const props = defineProps<{ modelValue?: DisplayCondition }>()
const emit = defineEmits<{ 'update:modelValue': [value: DisplayCondition | undefined] }>()
const options = useBuilderOptions()
const { t } = useI18n()

const presets = computed(() => options.displayConditions ?? [])
const presetIndex = computed(() =>
  presets.value.findIndex((p) => p.before === props.modelValue?.before && p.after === props.modelValue?.after))
const presetValue = computed(() => (!props.modelValue ? '' : presetIndex.value === -1 ? 'custom' : String(presetIndex.value)))
const presetOptions = computed(() => [
  { label: t('condition.none'), value: '' },
  ...presets.value.map((preset, i) => ({ label: preset.name, value: String(i) })),
  ...(presetValue.value === 'custom' ? [{ label: t('condition.custom'), value: 'custom' }] : []),
])

function update(patch: Partial<DisplayCondition>) {
  const next = { before: '', after: '', ...props.modelValue, ...patch }
  emit('update:modelValue', next.before || next.after ? next : undefined)
}
function pickPreset(value: string) {
  const preset = presets.value[Number(value)]
  if (value === '') emit('update:modelValue', undefined)
  else if (preset) emit('update:modelValue', { before: preset.before, after: preset.after })
}
</script>
