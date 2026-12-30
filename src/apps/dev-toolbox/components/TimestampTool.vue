<script setup lang="ts">
import { ref, computed, onActivated, onDeactivated, onUnmounted, inject } from 'vue'
import { parseTimestamp, dateText, unitOptions } from '../time'
import { CHANGE_VIEW, useSharedInput } from '../composables/useToolTab'
import CustomSelect from '@/components/common/CustomSelect.vue'
import CopyButton from '@/components/common/CopyButton.vue'
import { useToast } from '@/composables/useToast'

defineOptions({ name: 'TimestampTool' })

const { addToast } = useToast()

/* 当前时间（每秒刷新） */
const now = ref(Date.now())
let timer: number | undefined
const changeView = inject(CHANGE_VIEW)
const shared = useSharedInput()
function viewZones(ms: number) {
  shared.value = String(ms)
  changeView?.('timezone')
}
onActivated(() => {
  now.value = Date.now()
  timer = window.setInterval(() => (now.value = Date.now()), 1000)
})
const stop = () => window.clearInterval(timer)
onDeactivated(stop)
onUnmounted(stop)

const nowSec = computed(() => Math.floor(now.value / 1000))
const nowMs = computed(() => now.value)
const nowLocal = computed(() => dateText(new Date(now.value), 'local'))
const nowUtc = computed(() => dateText(new Date(now.value), 'utc'))
const nowIso = computed(() => new Date(now.value).toISOString())

/* 时间戳 -> 日期 */
const tsInput = ref('')
const tsUnit = ref<string>('auto')
interface TimestampResult {
  local: string
  utc: string
  iso: string
  sec: number
  ms: number
}

const tsState = computed<{ result: TimestampResult | null; error: string }>(() => {
  const v = tsInput.value.trim()
  if (!v) {
    return { result: null, error: '' }
  }
  try {
    const d = parseTimestamp(v, tsUnit.value)
    return {
      result: {
        local: dateText(d, 'local'),
        utc: dateText(d, 'utc'),
        iso: d.toISOString(),
        sec: d.getTime() / 1000,
        ms: d.getTime(),
      },
      error: '',
    }
  } catch (err) {
    return { result: null, error: err instanceof Error ? err.message : '时间戳无效' }
  }
})
const tsResult = computed(() => tsState.value.result)
const tsError = computed(() => tsState.value.error)

/* 日期 -> 时间戳 */
const dateInput = ref('')
const dateState = computed<{ result: { ms: number; sec: number } | null; error: string }>(() => {
  const v = dateInput.value
  if (!v) {
    return { result: null, error: '' }
  }
  const d = new Date(v)
  if (isNaN(d.getTime())) {
    return { result: null, error: '无效的日期时间' }
  }
  return {
    result: { ms: d.getTime(), sec: d.getTime() / 1000 },
    error: '',
  }
})
const dateResult = computed(() => dateState.value.result)
const dateError = computed(() => dateState.value.error)

function useNowTs() {
  tsInput.value = String(Math.floor(Date.now() / 1000))
  tsUnit.value = 's'
}
function useNowDate() {
  dateInput.value = dateText(new Date(), 'local').replace(' ', 'T')
}
</script>

<template>
  <div class="ts-app">
    <!-- 当前时间 -->
    <section class="card now">
      <div class="card-title">当前时间</div>
      <div class="now-grid">
        <div class="now-item">
          <span class="k">秒级时间戳</span>
          <span class="v mono">{{ nowSec }}</span>
          <CopyButton :text="String(nowSec)" variant="mini" :toast="addToast" />
        </div>
        <div class="now-item">
          <span class="k">毫秒时间戳</span>
          <span class="v mono">{{ nowMs }}</span>
          <CopyButton :text="String(nowMs)" variant="mini" :toast="addToast" />
        </div>
        <div class="now-item">
          <span class="k">本地时间</span>
          <span class="v mono">{{ nowLocal }}</span>
          <CopyButton :text="nowLocal" variant="mini" :toast="addToast" />
        </div>
        <div class="now-item">
          <span class="k">UTC 时间</span>
          <span class="v mono">{{ nowUtc }}</span>
          <CopyButton :text="nowUtc" variant="mini" :toast="addToast" />
        </div>
        <div class="now-item now-item-wide">
          <span class="k">ISO 8601</span>
          <span class="v mono">{{ nowIso }}</span>
          <CopyButton :text="nowIso" variant="mini" :toast="addToast" />
        </div>
      </div>
    </section>

    <div class="cols">
      <!-- 时间戳 -> 日期 -->
      <section class="card">
        <div class="card-head">
          <span class="card-title">时间戳 → 日期</span>
          <button class="mini" @click="useNowTs">使用当前</button>
        </div>
        <div class="row">
          <input v-model="tsInput" class="inp mono" aria-label="时间戳" placeholder="时间戳" />
          <CustomSelect
            v-model="tsUnit"
            :options="unitOptions"
            width="118px"
            aria-label="时间戳单位"
            size="sm"
          />
        </div>
        <p v-if="tsError" class="err">{{ tsError }}</p>
        <div v-if="tsResult" class="out">
          <div class="out-row">
            <span class="k">本地时间</span><span class="v mono">{{ tsResult.local }}</span>
            <CopyButton :text="tsResult.local" variant="mini" :toast="addToast" />
          </div>
          <div class="out-row">
            <span class="k">UTC 时间</span><span class="v mono">{{ tsResult.utc }}</span>
            <CopyButton :text="tsResult.utc" variant="mini" :toast="addToast" />
          </div>
          <div class="out-row">
            <span class="k">ISO 8601</span><span class="v mono">{{ tsResult.iso }}</span>
            <CopyButton :text="tsResult.iso" variant="mini" :toast="addToast" />
          </div>
          <div class="out-row">
            <span class="k">秒级</span><span class="v mono">{{ tsResult.sec }}</span>
            <CopyButton :text="String(tsResult.sec)" variant="mini" :toast="addToast" />
          </div>
          <div class="out-row">
            <span class="k">毫秒级</span><span class="v mono">{{ tsResult.ms }}</span>
            <CopyButton :text="String(tsResult.ms)" variant="mini" :toast="addToast" />
          </div>
          <button class="mini" @click="viewZones(tsResult.ms)">查看各时区</button>
        </div>
      </section>

      <!-- 日期 -> 时间戳 -->
      <section class="card">
        <div class="card-head">
          <span class="card-title">日期 → 时间戳</span>
          <button class="mini" @click="useNowDate">使用当前</button>
        </div>
        <div class="row">
          <input
            v-model="dateInput"
            aria-label="本地日期时间"
            type="datetime-local"
            step="0.001"
            class="inp mono"
          />
        </div>
        <p v-if="dateError" class="err">{{ dateError }}</p>
        <div v-if="dateResult" class="out">
          <div class="out-row">
            <span class="k">秒级</span><span class="v mono">{{ dateResult.sec }}</span>
            <CopyButton :text="String(dateResult.sec)" variant="mini" :toast="addToast" />
          </div>
          <div class="out-row">
            <span class="k">毫秒级</span><span class="v mono">{{ dateResult.ms }}</span>
            <CopyButton :text="String(dateResult.ms)" variant="mini" :toast="addToast" />
          </div>
          <button class="mini" @click="viewZones(dateResult.ms)">查看各时区</button>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.ts-app {
  container-type: inline-size;
  max-width: 1320px;
  margin: 0 auto;
  width: 100%;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 1.5rem 1rem 1.5rem;
  color: var(--text-body);
  display: flex;
  flex-direction: column;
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
}
.mono {
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
}

.now-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.6rem;
  margin-top: 0.8rem;
}
.now-item {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  background: var(--bg-subtle);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-sm);
  padding: 0.5rem 0.7rem;
}
.now-item-wide {
  grid-column: 1 / -1;
}
.k {
  color: var(--text-muted);
  font-size: var(--font-size-control);
  flex-shrink: 0;
}
.v {
  font-size: var(--font-size-body);
  color: var(--text-body);
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.cols {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1rem;
}
.row {
  display: flex;
  gap: 0.5rem;
  margin-bottom: 0.6rem;
}
.inp {
  flex: 1;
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
.out {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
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
.err {
  color: var(--danger-text);
  font-size: var(--font-size-control);
  margin: 0.3rem 0 0;
}
@container (max-width: 740px) {
  .cols {
    grid-template-columns: 1fr;
  }
  .now-grid {
    grid-template-columns: 1fr;
  }
}
</style>
