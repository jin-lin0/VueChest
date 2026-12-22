<script setup lang="ts">
import { computed, reactive, ref, watch, onBeforeUnmount } from 'vue'
import { Check, Grid2X2, ImagePlus, LayoutGrid, List, Sun, Moon, Monitor } from '@lucide/vue'
import { useTheme } from '@/composables/useTheme'
import SettingRow from '@/components/common/SettingRow.vue'
import SettingChoices from '@/components/common/SettingChoices.vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import { useWorkspaceStore } from '@/stores/workspace'
import {
  normalizeAppearance,
  normalizeLayout,
  resolveAppearance,
  normalizeBackground,
  workspaceColors,
  workspaceIcons,
  columnChoices,
  type AppearancePreview,
  type HomeBackground,
} from '@/lib/workspace-appearance'
import { accents, marks, scenery, accentStyle, hasBackground } from './appearance'
import WorkspacePaper from './WorkspacePaper.vue'
import { prepareWallpaper } from './photo'
import { useToast } from '@/composables/useToast'

const props = defineProps<{ scope: 'space' | 'home'; visible: boolean }>()
const emit = defineEmits<{ preview: [preview: AppearancePreview | undefined]; close: [] }>()
const store = useWorkspaceStore()
const { addToast } = useToast()
const space = computed(() => store.activeWorkspace)
const { themeMode, setThemeMode, previewTheme } = useTheme()
const theme = ref(themeMode.value)
const themes = [
  { value: 'light', label: '浅色', icon: Sun },
  { value: 'dark', label: '深色', icon: Moon },
  { value: 'system', label: '跟随系统', icon: Monitor },
] as const
const home = props.scope === 'home'
const id = home ? undefined : space.value.id
const defaults = computed(() => store.config.preferences)
function initialAppearance() {
  const own = space.value.appearance
  return home
    ? { ...own, ...normalizeLayout(defaults.value), useGlobalLayout: false }
    : { ...resolveAppearance(own, defaults.value) }
}
const appearance = ref(initialAppearance())
const effective = computed(() => resolveAppearance(appearance.value, defaults.value))
if (home) {
  watch([theme, () => props.visible], ([mode, visible]) => previewTheme(visible ? mode : undefined))
  onBeforeUnmount(() => previewTheme())
}
const follow = ref(!home && !appearance.value.background)
// 独立背景从当前样式开始，首页的本机照片不复制到工作区。
const initial = home ? store.config.background : appearance.value.background
const paper = ref(
  normalizeBackground(
    initial ?? (store.config.background.preset === 'photo' ? undefined : store.config.background),
  ),
)
const photo = ref(store.getPhoto(id))
const upload = ref<HTMLInputElement>()
const processing = ref(false)
const saving = ref(false)
const error = ref('')
// 输入和保存都读取最新草稿，首页和缩略图共用每帧最后一次调整。
const previewPaper = reactive({ ...paper.value })
let frame: number | undefined
function refreshPreview() {
  frame = undefined
  Object.assign(previewPaper, paper.value)
}
watch(
  () => ({ ...paper.value }),
  (draft) => {
    if (draft.preset !== previewPaper.preset || draft.position !== previewPaper.position) {
      if (frame !== undefined) cancelAnimationFrame(frame)
      refreshPreview()
    } else if (frame === undefined) {
      frame = requestAnimationFrame(refreshPreview)
    }
  },
)
let active = true
onBeforeUnmount(() => {
  if (frame !== undefined) cancelAnimationFrame(frame)
  active = false
})
const layouts = [
  { value: 'cards', label: '卡片', icon: Grid2X2 },
  { value: 'list', label: '列表', icon: List },
  { value: 'icons', label: '图标', icon: LayoutGrid },
] as const
const columns = columnChoices.map((value) => ({ value, label: value ? value + ' 列' : '自动' }))
const density = [
  { value: 'standard', label: '标准' },
  { value: 'compact', label: '紧凑' },
] as const
const positions = [
  { value: 'top', label: '顶部' },
  { value: 'center', label: '居中' },
  { value: 'bottom', label: '底部' },
] as const
const presetKeys = Object.keys(scenery) as (keyof typeof scenery)[]
const sliders = [
  { key: 'intensity', label: '背景浓度', min: 0, max: 100, unit: '%' },
  { key: 'blur', label: '模糊程度', min: 0, max: 24, unit: ' px' },
  { key: 'opacity', label: '卡片不透明度', min: 65, max: 100, unit: '%' },
] as const
const visibleSliders = computed(() =>
  paper.value.preset === 'solid' ? sliders.filter(({ key }) => key !== 'blur') : sliders,
)
const currentBackground = computed(() => (follow.value ? store.config.background : previewPaper))
const currentPhoto = computed(() =>
  currentBackground.value.preset === 'photo' ? (follow.value ? store.getPhoto() : photo.value) : '',
)
const hasWallpaper = computed(() => hasBackground(currentBackground.value, currentPhoto.value))
const styles = computed(() => ({
  ...accentStyle(appearance.value.color),
  '--card-opacity': hasWallpaper.value ? currentBackground.value.opacity + '%' : undefined,
}))
const preview = computed(() => {
  const own = space.value.appearance
  const independent = home && own.background
  return {
    appearance: home ? resolveAppearance(own, effective.value) : effective.value,
    background: independent || currentBackground.value,
    photo: independent
      ? independent.preset === 'photo'
        ? store.getPhoto(space.value.id)
        : ''
      : currentPhoto.value,
  }
})
watch(
  [preview, () => props.visible],
  ([value, visible]) => emit('preview', visible ? value : undefined),
  { immediate: true },
)

function choose(preset: HomeBackground['preset']) {
  follow.value = false
  error.value = ''
  paper.value.preset = preset
}
async function loadImage(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || processing.value) return
  processing.value = true
  error.value = ''
  try {
    const image = await prepareWallpaper(file)
    if (!active) return
    photo.value = image
    choose('photo')
  } catch (e) {
    error.value = e instanceof Error ? e.message : '图片处理失败'
  } finally {
    processing.value = false
  }
}
function reset() {
  appearance.value = home
    ? { ...initialAppearance(), ...normalizeLayout() }
    : { ...normalizeAppearance(), ...normalizeLayout(defaults.value) }
  if (home) theme.value = 'system'
  paper.value = normalizeBackground()
  follow.value = !home
  error.value = ''
}
async function save() {
  if (saving.value || processing.value) return
  saving.value = true
  try {
    if (home) {
      await store.saveAppearance({
        background: paper.value,
        photo: photo.value,
        layout: appearance.value,
      })
      if (active) setThemeMode(theme.value)
    } else
      await store.saveAppearance({
        id: space.value.id,
        appearance: { ...appearance.value, background: follow.value ? undefined : paper.value },
        photo: photo.value,
      })
    if (active) {
      addToast('success', home ? '已保存全局外观' : '已保存工作区外观')
      emit('close')
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : '保存失败，请重试'
  } finally {
    saving.value = false
  }
}
defineExpose({ save, reset, saving, processing })
</script>
<template>
  <div class="customize" :class="{ global: home }">
    <section v-if="home">
      <h3>主题模式</h3>
      <SettingChoices v-model="theme" label="主题模式" :options="themes" prominent />
    </section>
    <div
      v-if="!home || hasWallpaper"
      class="sample workspace-scene previewing"
      :style="styles"
      aria-hidden="true"
    >
      <WorkspacePaper v-if="hasWallpaper" :background="currentBackground" :photo="currentPhoto" />
      <strong
        ><component :is="marks[appearance.icon][1]" :size="15" />{{
          home ? '首页预览' : space.name
        }}</strong
      >
      <div
        class="sample-grid"
        :class="effective.layout"
        :style="{ '--sample-columns': effective.columns || 4 }"
      >
        <i v-for="n in effective.layout === 'list' ? 3 : effective.columns || 4" :key="n"></i>
      </div>
    </div>
    <template v-if="!home">
      <section>
        <h3>工作区图标</h3>
        <div class="picks" :style="accentStyle(appearance.color)">
          <button
            v-for="icon in workspaceIcons"
            :key="icon"
            :aria-label="marks[icon][0]"
            :title="marks[icon][0]"
            :aria-pressed="appearance.icon === icon"
            @click="appearance.icon = icon"
          >
            <component :is="marks[icon][1]" :size="18" aria-hidden="true" />
          </button>
        </div>
      </section>
      <section>
        <h3>主题色</h3>
        <div class="picks colors">
          <button
            v-for="color in workspaceColors"
            :key="color"
            :aria-label="accents[color][0]"
            :title="accents[color][0]"
            :style="{ '--swatch': accents[color][1] }"
            :aria-pressed="appearance.color === color"
            @click="appearance.color = color"
          >
            <Check v-if="appearance.color === color" :size="17" aria-hidden="true" />
          </button>
        </div>
      </section>
      <SettingRow label="使用全局布局" v-model="appearance.useGlobalLayout" />
    </template>
    <section v-if="!appearance.useGlobalLayout" class="layout-options">
      <h3>应用布局</h3>
      <SettingChoices v-model="appearance.layout" label="应用布局" :options="layouts" prominent />
      <div class="rows">
        <SettingRow v-if="appearance.layout !== 'list'" label="桌面列数"
          ><CustomSelect
            v-model="appearance.columns"
            :options="columns"
            width="108px"
            size="sm"
            aria-label="桌面列数"
        /></SettingRow>
        <SettingRow label="卡片密度">
          <SettingChoices label="卡片密度" :options="density" v-model="appearance.cardDensity" />
        </SettingRow>
        <SettingRow
          v-if="appearance.layout !== 'icons'"
          label="显示应用描述"
          v-model="appearance.showAppDescriptions"
        />
        <SettingRow label="最近使用" v-model="appearance.showRecent" />
      </div>
    </section>
    <SettingRow v-if="!home" v-model="follow" label="使用全局背景" />
    <template v-if="!follow">
      <section>
        <h3>{{ home ? '首页背景' : '背景样式' }}</h3>
        <div class="wall-grid">
          <button
            v-for="key in presetKeys"
            :key="key"
            :aria-pressed="paper.preset === key"
            @click="choose(key)"
          >
            <i :style="{ background: scenery[key][1] }"
              ><Check v-if="paper.preset === key" :size="17"
            /></i>
            {{ scenery[key][0] }}
          </button>
          <button :aria-pressed="paper.preset === 'solid'" @click="choose('solid')">
            <i :style="{ background: paper.color }"
              ><Check v-if="paper.preset === 'solid'" :size="17" /></i
            >纯色
          </button>
          <button
            :disabled="processing"
            :aria-pressed="paper.preset === 'photo'"
            @click="photo ? choose('photo') : upload?.click()"
          >
            <i class="photo-swatch"
              ><img v-if="photo" :src="photo" alt="" /><ImagePlus v-else :size="20" /></i
            >{{ processing ? '处理中' : '本机图片' }}
          </button>
          <input
            ref="upload"
            type="file"
            hidden
            accept="image/png,image/jpeg,image/webp"
            aria-label="选择背景图片"
            @change="loadImage"
          />
        </div>
      </section>
      <section v-if="paper.preset !== 'default'" class="adjust">
        <SettingRow v-if="paper.preset === 'solid'" label="背景色">
          <label class="color-code"
            >{{ paper.color.toUpperCase()
            }}<input type="color" v-model="paper.color" aria-label="背景色"
          /></label>
        </SettingRow>
        <template v-if="paper.preset === 'photo'">
          <SettingRow label="本机图片">
            <button class="pick-photo" :disabled="processing" @click="upload?.click()">
              {{ photo ? '更换图片' : '选择图片' }}
            </button>
          </SettingRow>
          <SettingRow label="图片位置"
            ><SettingChoices label="图片位置" :options="positions" v-model="paper.position"
          /></SettingRow>
        </template>
        <label v-for="slider in visibleSliders" :key="slider.key">
          {{ slider.label }}
          <input
            :aria-label="slider.label"
            v-model.number="paper[slider.key]"
            type="range"
            :min="slider.min"
            :max="slider.max"
            step="0.1"
          />
          <output>{{ paper[slider.key] }}{{ slider.unit }}</output>
        </label>
      </section>
    </template>
    <p v-if="error" role="alert">{{ error }}</p>
  </div>
</template>
<style scoped>
.global .wall-grid {
  grid-template-columns: repeat(8, minmax(0, 1fr));
  gap: 9px;
}
.global .wall-grid i {
  aspect-ratio: 1.1;
}
.global .wall-grid button {
  font-size: var(--font-size-small);
  white-space: nowrap;
  min-width: 0;
}
.global .rows :deep(.setting-row) {
  min-height: 43px;
}
.global .sample,
.global .adjust {
  order: 1;
}
.global .sample {
  padding: 12px;
  align-self: center;
  width: 100%;
  min-width: 0;
}
.global .sample-grid {
  gap: 5px;
}
.global .sample-grid i {
  height: 45px;
}
.global .sample-grid.list i {
  height: 18px;
}
.global .sample-grid.icons i::before {
  width: 20px;
  height: 20px;
}
.global .sample-grid i::before {
  max-width: 100%;
}
.global .adjust {
  padding: 0;
  border: 0;
}
@media (min-width: 741px) {
  .customize.global:has(.sample) {
    grid-template-columns: minmax(0, 1fr) minmax(307px, 1.7fr);
  }
  .global > :not(.sample, .adjust) {
    grid-column: 1/-1;
  }
}
.global .layout-options {
  order: 2;
  border-top: 1px solid var(--border-light);
  padding-top: 18px;
}
.global [role='alert'] {
  order: 3;
}
@media (max-width: 740px) {
  .global .wall-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .global .wall-grid i {
    aspect-ratio: 1.65;
  }
}
@media (max-width: 480px) {
  .global :deep(.prominent) {
    gap: 6px;
  }
  .global :deep(.prominent button) {
    padding-inline: 2px;
    gap: 4px;
    white-space: nowrap;
    font-size: var(--font-size-control);
  }
}
.customize {
  display: grid;
  gap: 20px;
  color: var(--text-primary);
  font-size: var(--font-size-body);
  grid-template-columns: minmax(0, 1fr);
}
.sample {
  --blur-scale: 0.35;
  position: relative;
  display: grid;
  align-content: center;
  gap: 10px;
  min-height: 124px;
  padding: 16px;
  border-radius: 16px;
  border: 1px solid var(--border-light);
  overflow: hidden;
}
.sample .workspace-paper::after {
  background: linear-gradient(
    to bottom,
    color-mix(in srgb, var(--bg-page) 85%, transparent),
    transparent 74%
  );
}
.sample strong {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--space-accent);
  font-size: var(--font-size-control);
  overflow-wrap: anywhere;
}
.sample strong svg {
  flex: none;
}
.sample-grid {
  display: grid;
  grid-template-columns: repeat(var(--sample-columns), minmax(0, 1fr));
  gap: 9px;
}
.sample-grid i {
  background: color-mix(in srgb, var(--bg-card) var(--card-opacity, 100%), transparent);
  border: 1px solid var(--border-light);
  border-radius: 10px;
  height: 58px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 7px;
  box-shadow: var(--shadow-sm);
}
.sample-grid i::before,
.sample-grid i::after {
  content: '';
  width: 23px;
  height: 23px;
  background: linear-gradient(145deg, #b5abff, #655be6);
  border-radius: 7px;
}
.sample-grid i:nth-child(2)::before,
.sample-grid i:nth-child(5)::before {
  background: linear-gradient(145deg, #9be4ee, #258ae3);
}
.sample-grid i:nth-child(3)::before,
.sample-grid i:nth-child(6)::before {
  background: linear-gradient(145deg, #ffcb7f, #ff7261);
}
.sample-grid i:nth-child(4)::before {
  background: linear-gradient(145deg, #52dcb4, #009682);
}
.sample-grid i::after {
  height: 4px;
  width: 46%;
  background: var(--text-muted);
  opacity: 0.44;
}
.sample-grid.list {
  grid-template-columns: 1fr;
  gap: 4px;
}
.sample-grid.list i {
  height: 20px;
  flex-direction: row;
  justify-content: flex-start;
  padding-left: 8px;
}
.sample-grid.list i::before {
  width: 11px;
  height: 11px;
  border-radius: 4px;
}
.sample-grid.icons i {
  background: none;
  border: none;
  box-shadow: none;
}
.sample-grid.icons i::before {
  width: 32px;
  height: 32px;
  border-radius: 10px;
}
h3 {
  font-size: var(--font-size-control);
  font-weight: 600;
  margin: 0 0 12px;
}
.picks {
  display: grid;
  grid-template-columns: repeat(8, minmax(0, 1fr));
  gap: 7px;
}
.customize button {
  cursor: pointer;
  color: var(--text-secondary);
  border: none;
  font: inherit;
  background: none;
}
.customize button:disabled {
  opacity: 0.56;
  cursor: default;
}
.picks button {
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  border-radius: 10px;
  background: var(--bg-page);
}
.picks:not(.colors) button:hover,
.picks:not(.colors) button[aria-pressed='true'] {
  box-shadow: inset 0 0 0 1.5px currentColor;
  background: color-mix(in srgb, var(--space-light) 9%, var(--bg-card));
  color: var(--space-light);
  color: light-dark(var(--space-light), var(--space-dark));
}
.colors button {
  background: var(--swatch);
  border: 3px solid var(--bg-card);
  border-radius: 50%;
  color: var(--accent-contrast);
}
.colors button[aria-pressed='true'] {
  outline: 2px solid var(--swatch);
}
.rows {
  margin-top: 10px;
}
.rows :deep(.setting-row) {
  min-height: 50px;
  flex-wrap: wrap;
  gap: 6px;
}
.rows :deep(.choices button) {
  padding-inline: 9px;
  white-space: nowrap;
}
.wall-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px 10px;
}
.wall-grid button {
  display: grid;
  gap: 6px;
  font-size: var(--font-size-small);
}
.wall-grid i {
  position: relative;
  display: grid;
  place-items: center;
  border-radius: 10px;
  aspect-ratio: 1.32;
  box-shadow: inset 0 0 0 1px #80808026;
  overflow: hidden;
}
.wall-grid button[aria-pressed='true'] {
  color: var(--accent-text);
  font-weight: 600;
}
.wall-grid button[aria-pressed='true'] i {
  outline: 2px solid var(--accent-text);
  outline-offset: 2px;
}
.wall-grid i:not(.photo-swatch) svg {
  color: #fff;
  background: #32395696;
  border-radius: 50%;
  padding: 3px;
  width: 22px;
  height: 22px;
}
.wall-grid button:hover i {
  box-shadow: inset 0 0 0 2px var(--accent-text);
}
.photo-swatch {
  background: var(--bg-subtle);
}
.photo-swatch img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.adjust {
  border-top: 1px solid var(--border-light);
  padding-top: 12px;
}
.adjust > label {
  display: grid;
  grid-template-columns: 6.1em minmax(42px, 1fr) 54px;
  align-items: center;
  gap: 9px;
  min-height: 42px;
  font-size: var(--font-size-control);
}
.adjust input[type='range'] {
  min-width: 0;
  accent-color: var(--accent-text);
  cursor: pointer;
}
.adjust output {
  white-space: nowrap;
  text-align: right;
  color: var(--text-secondary);
  font-size: var(--font-size-small);
  font-variant-numeric: tabular-nums;
}
.color-code {
  display: inline-flex;
  gap: 8px;
  align-items: center;
  font-size: var(--font-size-control);
}
.color-code input {
  background: none;
  border: none;
  cursor: pointer;
  width: 46px;
  height: 32px;
}
.customize .pick-photo {
  color: var(--accent-text);
}
[role='alert'] {
  color: var(--danger-text);
}
@media (max-width: 450px) {
  .picks {
    gap: 4px;
  }
  .rows :deep(.choices button) {
    min-width: 38px;
    padding-inline: 7px;
  }
  .customize {
    gap: 16px;
  }
  .wall-grid {
    gap: 11px 8px;
  }
}
</style>
