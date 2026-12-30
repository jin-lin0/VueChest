<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { DateTime } from 'luxon'
import CustomSelect from '@/components/common/CustomSelect.vue'
import CopyButton from '@/components/common/CopyButton.vue'
import SettingChoices from '@/components/common/SettingChoices.vue'
import { useToast } from '@/composables/useToast'
import { useSharedInput } from '../composables/useToolTab'
import { parseTimestamp, unitOptions } from '../time'
import { localZone, wallTimeChoices, zonedTime } from '../timezones'

const { addToast } = useToast()
const shared = useSharedInput()
const mode = ref<'datetime' | 'timestamp'>('datetime')
const srcTz = ref(localZone)
const dtInput = ref('')
const tsInput = ref('')
const tsUnit = ref('auto')
const occurrence = ref(0)
const otherZone = ref('')
const targets = [
  'UTC',
  'Asia/Shanghai',
  'Asia/Tokyo',
  'Asia/Dubai',
  'Europe/London',
  'Europe/Paris',
  'America/New_York',
  'America/Los_Angeles',
]
const supported =
  (Intl as typeof Intl & { supportedValuesOf?: (key: 'timeZone') => string[] }).supportedValuesOf?.(
    'timeZone',
  ) ?? []
const zones = Array.from(new Set([localZone, ...targets, ...supported])).map((value) => ({
  value,
  label: (value === localZone ? '本地 · ' : '') + value,
}))
const extraZones = zones.filter((z) => !targets.includes(z.value))

watch(
  shared,
  (value) => {
    if (!value) return
    tsInput.value = value
    tsUnit.value = 'ms'
    mode.value = 'timestamp'
    shared.value = ''
  },
  { immediate: true },
)
watch([srcTz, dtInput], () => (occurrence.value = 0))

const state = computed(() => {
  try {
    if (mode.value === 'timestamp') {
      return {
        ms: tsInput.value.trim() ? parseTimestamp(tsInput.value, tsUnit.value).getTime() : null,
      }
    }
    if (!dtInput.value) return { ms: null }
    const choices = wallTimeChoices(dtInput.value, srcTz.value)
    return {
      ms: (choices[occurrence.value] ?? choices[0]).toMillis(),
      offsets: choices.map((time, value) => ({ value, label: 'UTC' + time.toFormat('ZZ') })),
    }
  } catch (err) {
    return { ms: null, error: err instanceof Error ? err.message : '无效的日期时间' }
  }
})
const readout = computed(() => {
  const ms = state.value.ms
  if (ms == null) return []
  return [
    { label: 'ISO 8601', value: new Date(ms).toISOString() },
    { label: '本地时间', value: zonedTime(ms, localZone).value },
    { label: '毫秒时间戳', value: String(ms) },
  ]
})
const results = computed(() => {
  const ms = state.value.ms
  if (ms == null) return []
  const list = otherZone.value ? [otherZone.value, ...targets] : targets
  return list.map((zone) => zonedTime(ms, zone))
})
function useNow() {
  if (mode.value === 'timestamp') {
    tsInput.value = String(Date.now())
    tsUnit.value = 'ms'
  } else {
    dtInput.value = DateTime.now().setZone(srcTz.value).toFormat("yyyy-MM-dd'T'HH:mm:ss")
  }
}
</script>

<template>
  <div class="tz-app">
    <section class="card">
      <div class="card-head">
        <strong class="card-title">时区转换</strong>
        <SettingChoices
          v-model="mode"
          label="时间类型"
          :options="[
            { value: 'datetime', label: '日期时间' },
            { value: 'timestamp', label: '时间戳' },
          ]"
        />
      </div>
      <div class="row">
        <template v-if="mode === 'datetime'">
          <input
            v-model="dtInput"
            aria-label="源日期时间"
            type="datetime-local"
            step="0.001"
            class="inp mono"
          />
          <CustomSelect
            v-model="srcTz"
            :options="zones"
            size="sm"
            searchable
            width="230px"
            aria-label="源时区"
          />
        </template>
        <template v-else>
          <input v-model="tsInput" aria-label="时间戳" class="inp mono" placeholder="时间戳" />
          <CustomSelect
            v-model="tsUnit"
            :options="unitOptions"
            width="118px"
            size="sm"
            aria-label="时间戳单位"
          />
        </template>
        <button class="mini" @click="useNow">使用当前</button>
      </div>
      <SettingChoices
        v-if="state.offsets && state.offsets.length > 1"
        v-model="occurrence"
        label="UTC 偏移"
        :options="state.offsets"
      />
      <p v-if="state.error" role="alert" class="err">{{ state.error }}</p>
      <div v-if="readout.length" class="out">
        <div v-for="item in readout" :key="item.label" class="out-row">
          <span class="k">{{ item.label }}</span
          ><span class="v mono">{{ item.value }}</span>
          <CopyButton :text="item.value" variant="mini" :toast="addToast" :icon="false" />
        </div>
      </div>
    </section>
    <section v-if="results.length" class="card">
      <div class="card-head">
        <strong class="card-title">各时区时间</strong>
        <CustomSelect
          v-if="extraZones.length"
          v-model="otherZone"
          :options="extraZones"
          width="230px"
          placeholder="其他时区"
          searchable
          aria-label="其他时区"
          size="sm"
        />
      </div>
      <div class="tz-list">
        <div v-for="r in results" :key="r.label" class="tz-row">
          <div class="tz-meta">
            <span class="tz-name mono">{{ r.label }}</span
            ><span class="tz-off">{{ r.offset }}</span>
          </div>
          <span class="tz-val mono">{{ r.value }}</span>
          <CopyButton :text="r.value" variant="mini" :toast="addToast" :icon="false" />
        </div>
      </div>
    </section>
  </div>
</template>
<style scoped>
.tz-app {
  container-type: inline-size;
  max-width: 1320px;
  margin: 0 auto;
  width: 100%;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  padding: 1.5rem 1rem;
  color: var(--text-body);
  gap: 1rem;
}
.card {
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  padding: 1rem 1.1rem 1.15rem;
}
.card-title {
  font-weight: 600;
  color: var(--text-primary);
  font-size: var(--font-size-title);
}
.card-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.8rem;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.mono {
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
}
.row {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  flex-wrap: wrap;
  margin-bottom: 0.6rem;
}
.inp {
  flex: 1 1 210px;
  min-width: 0;
  background: var(--bg-input);
  color: var(--text-body);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-sm);
  padding: 0.5rem 0.7rem;
  font-size: var(--font-size-body);
  outline: none;
}
.inp:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.15);
}
.mini {
  background: var(--bg-card);
  color: var(--text-secondary);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-xs);
  padding: 0.25rem 0.55rem;
  font-size: var(--font-size-small);
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
}
.mini:hover {
  border-color: var(--accent);
  color: var(--accent-text);
}
.out {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-top: 0.8rem;
}
.out-row {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  background: var(--bg-subtle);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-sm);
  padding: 0.45rem 0.7rem;
}
.out-row .v {
  flex: 1;
  min-width: 0;
}
.k {
  color: var(--text-muted);
  font-size: var(--font-size-control);
  flex-shrink: 0;
  width: 5rem;
}
.v {
  font-size: var(--font-size-body);
  color: var(--text-body);
}
.tz-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.tz-row {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  background: var(--bg-subtle);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-sm);
  padding: 0.5rem 0.7rem;
}
.tz-meta {
  display: flex;
  flex-direction: column;
  min-width: 11rem;
  flex-shrink: 0;
}
.tz-name {
  font-size: var(--font-size-body);
  color: var(--text-primary);
}
.tz-off {
  font-size: var(--font-size-small);
  color: var(--text-muted);
}
.tz-val {
  flex: 1;
  min-width: 0;
  font-size: var(--font-size-body);
  color: var(--text-body);
}
.err {
  color: var(--danger-text);
  font-size: var(--font-size-control);
  margin: 0.3rem 0 0;
}
.v,
.tz-val,
.tz-name {
  overflow-wrap: anywhere;
}
@container (max-width: 520px) {
  .card {
    padding: 12px;
  }
  .tz-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .tz-meta {
    min-width: 0;
  }
  .tz-val {
    grid-area: 2 / 1;
  }
  .tz-row :deep(button) {
    grid-area: 1 / 2 / 3;
  }
  .row :deep(.custom-select) {
    max-width: 100%;
  }
}
</style>
