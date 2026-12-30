<script setup lang="ts">
import { computed, inject, onActivated, onDeactivated, ref, shallowRef, useId, watch } from 'vue'
import { colord, extend, type Colord } from 'colord'
import a11y from 'colord/plugins/a11y'
import { useSharedInput } from '../composables/useToolTab'
import { REALTIME_KEY, useRealtime } from '../composables/useRealtime'
import { parseColor } from '../transformHelpers'
import CopyButton from '@/components/common/CopyButton.vue'
import { useToast } from '@/composables/useToast'

extend([a11y])
const { addToast } = useToast()
const colorId = useId()
const input = useSharedInput()
if (!input.value) input.value = '#3498db'
const color = shallowRef<Colord>()
const error = ref('')
const background = ref('#ffffff')
const opacity = computed(() => Math.round((color.value?.alpha() ?? 1) * 100))
const solid = computed(() => color.value?.alpha(1).toHex() ?? '#3498db')
const formats = computed(() => {
  const c = color.value
  return c
    ? [
        { label: 'HEX', value: c.toHex() },
        { label: 'RGB', value: c.toRgbString() },
        { label: 'HSL', value: c.toHslString() },
      ]
    : []
})
const ratio = computed(() => {
  if (!color.value) return 0
  const { r, g, b, a } = color.value.toRgb()
  const bg = colord(background.value).toRgb()
  const rendered = colord({
    r: r * a + bg.r * (1 - a),
    g: g * a + bg.g * (1 - a),
    b: b * a + bg.b * (1 - a),
  })
  return rendered.contrast(background.value)
})

async function parse() {
  const value = input.value
  try {
    const parsed = await parseColor(value)
    if (value !== input.value) return
    color.value = parsed
    error.value = ''
  } catch {
    if (value !== input.value) return
    color.value = undefined
    error.value = value.trim() ? '颜色格式无效' : ''
  }
}
function pick(hex: string, alpha: number) {
  const next = colord(hex).alpha(alpha)
  input.value = next.toHex()
  color.value = next
  error.value = ''
}
watch(input, () => {
  if (input.value !== color.value?.toHex()) color.value = undefined
  error.value = ''
})
useRealtime(parse, { watch: input })
// 点击主色调里的色块是一次明确的转换，即使手动模式下也要刷新缓存视图。
const realtime = inject(REALTIME_KEY, ref(true))
let previous = input.value
onDeactivated(() => {
  previous = input.value
})
onActivated(() => {
  if (!realtime.value && previous !== input.value) parse()
})
parse()
</script>

<template>
  <div class="color-app">
    <section class="card">
      <label class="card-title" :for="colorId">颜色值</label>
      <div class="row">
        <input
          type="color"
          :value="solid"
          aria-label="选择颜色"
          @input="pick(($event.target as HTMLInputElement).value, color?.alpha() ?? 1)"
        />
        <input
          :id="colorId"
          aria-label="颜色值"
          v-model="input"
          class="inp"
          placeholder="HEX / RGB / HSL"
          spellcheck="false"
        />
      </div>
      <p v-if="error" class="err" role="alert">{{ error }}</p>
    </section>
    <template v-if="color">
      <div class="grid">
        <section class="card preview-card">
          <div class="swatch"><div :style="{ backgroundColor: color.toHex() }"></div></div>
          <label class="row"
            >不透明度
            <input
              type="range"
              min="0"
              max="100"
              aria-label="不透明度"
              :value="opacity"
              @input="pick(solid, Number(($event.target as HTMLInputElement).value) / 100)"
            />
            <output>{{ opacity }}%</output>
          </label>
        </section>
        <section class="card values">
          <div v-for="f in formats" :key="f.label" class="row">
            <span>{{ f.label }}</span>
            <code class="fmt-val">{{ f.value }}</code>
            <CopyButton
              :text="f.value"
              variant="mini"
              :icon="false"
              :toast="addToast"
              :success-text="'已复制 ' + f.label"
            />
          </div>
        </section>
      </div>
      <section class="card contrast">
        <div class="row">
          <strong>正文对比度</strong>
          <output>{{ ratio.toFixed(2) }} : 1</output>
          <span :class="ratio >= 4.5 ? 'pass' : 'fail'">{{
            ratio >= 7 ? 'AAA' : ratio >= 4.5 ? 'AA' : '未达 AA'
          }}</span>
          <label class="row bg"
            >背景色<input v-model="background" type="color" aria-label="背景色"
          /></label>
        </div>
        <div class="sample" :style="{ backgroundColor: background, color: color.toHex() }">
          Aa 中文 0123456789
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.color-app {
  container-type: inline-size;
  width: 100%;
  max-width: 1100px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px;
  font-size: var(--font-size-control);
  color: var(--text-secondary);
  overflow: auto;
}
.card {
  min-width: 0;
  padding: 16px;
  border: 1px solid var(--border-light);
  background: var(--bg-card);
  border-radius: var(--radius-md);
}
.card-title,
strong {
  display: block;
  color: var(--text-primary);
  font-weight: 600;
}
.card-title {
  margin-bottom: 10px;
}
.row {
  display: flex;
  gap: 12px;
  align-items: center;
}
input[type='color'] {
  width: 42px;
  height: 36px;
  padding: 2px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-sm);
  background: var(--bg-input);
  cursor: pointer;
}
.inp,
input[type='range'],
code {
  min-width: 0;
  flex: 1;
}
.inp {
  font: inherit;
  color: var(--text-body);
  background: var(--bg-input);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 9px 12px;
}
.err,
.fail {
  color: var(--danger-text);
}
.err {
  margin: 8px 0 0;
}
.pass {
  color: var(--success-text);
}
.grid {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  gap: 14px;
}
.preview-card,
.values {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.swatch {
  min-height: 128px;
  display: grid;
  flex: 1;
  border-radius: var(--radius-sm);
  overflow: hidden;
  background: repeating-conic-gradient(var(--border) 0 25%, var(--bg-card) 0 50%) 0 0 / 20px 20px;
}
input[type='range'] {
  accent-color: var(--accent);
}
output {
  font-variant-numeric: tabular-nums;
}
.values {
  justify-content: space-evenly;
}
.values span {
  min-width: 32px;
}
code {
  overflow-wrap: anywhere;
  color: var(--text-primary);
  font-size: var(--font-size-body);
}
.contrast > .row {
  flex-wrap: wrap;
}
.bg {
  margin-left: auto;
}
.sample {
  padding: 18px;
  text-align: center;
  margin-top: 12px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-sm);
  font-size: var(--font-size-body);
}
@container (max-width: 610px) {
  .grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .row {
    gap: 8px;
  }
  .card {
    padding: 12px;
  }
}
</style>
