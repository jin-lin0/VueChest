<script setup lang="ts">
import { computed, provide, ref, shallowRef, inject, watch, toRef } from 'vue'
import { Pin, Play } from '@lucide/vue'
import { REGISTER_KEY, REALTIME_KEY } from '../composables/useRealtime'
import {
  TOOL_ACTIVE,
  TOOL_INPUT,
  CHANGE_VIEW,
  SHARED_INPUT,
  type ToolSeed,
} from '../composables/useToolTab'
import { usePins } from '../composables/usePins'
import type { Entry } from '../catalog'
const props = defineProps<{ entry: Entry; seed: ToolSeed; active: boolean }>()
const emit = defineEmits<{ select: [id: string] }>()
const views = props.entry.tool.views
const selected = computed(() => props.entry.id)
const view = computed(() => views.find((v) => v.id === selected.value)!)
const realtime = inject(REALTIME_KEY, ref(true))
const run = shallowRef<(() => void) | null>(null)
watch(selected, () => {
  run.value = null
})
provide(REGISTER_KEY, (fn) => {
  run.value = fn
})
provide(TOOL_INPUT, props.seed)
provide(TOOL_ACTIVE, toRef(props, 'active'))
provide(CHANGE_VIEW, select)
provide(SHARED_INPUT, ref(props.seed.text))
const pins = usePins()
const pane = ref<HTMLElement>()
function focusInput() {
  const root = pane.value
  if (!root || !props.active || document.activeElement !== root) return
  const content = root.querySelector('.tool-view')
  const target =
    content?.querySelector<HTMLElement>('textarea:not([readonly], [disabled], [hidden])') ??
    content?.querySelector<HTMLElement>(
      'input:is([type=text], [type=number], [type=datetime-local], :not([type])):not([disabled], [readonly], [hidden])',
    ) ??
    content?.querySelector<HTMLElement>('button:not([disabled])')
  target?.focus()
}
function focusIfActive() {
  if (!props.active) return
  pane.value?.focus({ preventScroll: true })
  // 首次打开的异步视图由 mounted 接续。用户已移走焦点时不再抢回。
  focusInput()
}
defineExpose({ focusIfActive })
function select(id: string) {
  if (id === selected.value) return
  emit('select', id)
}
</script>
<template>
  <section ref="pane" class="tool-pane" tabindex="-1" :aria-label="entry.name">
    <div v-if="views.length > 1 || run" class="pane-tools">
      <div v-if="views.length > 1" class="modes">
        <button
          v-for="v in views"
          :key="v.id"
          :aria-pressed="v.id === selected"
          @click="select(v.id)"
        >
          {{ v.label }}
        </button>
        <button
          :aria-label="(pins.has(selected) ? '取消置顶 ' : '置顶 ') + view.label"
          :title="pins.has(selected) ? '取消置顶' : '置顶'"
          :aria-pressed="pins.has(selected)"
          @click="pins.toggle(selected)"
        >
          <Pin :size="14" />
        </button>
      </div>
      <label v-if="run"><input type="checkbox" v-model="realtime" />实时转换</label>
      <button v-if="!realtime && run" class="run" @click="run()">
        <Play :size="13" />立即执行
      </button>
    </div>
    <div class="tool-view">
      <KeepAlive
        ><component :is="view.component" :key="view.id" @vue:mounted="focusInput"
      /></KeepAlive>
    </div>
  </section>
</template>
<style scoped>
.pane-tools,
.modes,
.pane-tools button,
.pane-tools label {
  display: flex;
  align-items: center;
  gap: 6px;
}
.pane-tools {
  flex: none;
  flex-wrap: wrap;
  padding: 9px 16px;
  border-bottom: 1px solid var(--border-light);
  background: var(--bg-card);
  color: var(--text-secondary);
  font-size: var(--font-size-control);
}
.pane-tools label {
  margin-left: auto;
  cursor: pointer;
  accent-color: var(--accent);
}
.modes {
  min-width: 0;
  overflow-x: auto;
}
.pane-tools button {
  cursor: pointer;
  color: inherit;
  border: 0;
  font: inherit;
  white-space: nowrap;
  padding: 6px 9px;
  background: none;
  border-radius: var(--radius-sm);
}
.pane-tools button:is(:hover, [aria-pressed='true']) {
  color: var(--accent-text);
  background: var(--accent-bg);
}
.pane-tools .run {
  background: var(--accent);
  color: var(--accent-contrast);
}
.tool-view {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  overflow: auto;
}
.tool-view > :deep(*) {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
}
@media (max-width: 720px) {
  .pane-tools {
    padding: 6px 10px;
  }
  .pane-tools button {
    padding: 6px;
  }
}
</style>
