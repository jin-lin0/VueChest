<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, ref, shallowRef, useTemplateRef } from 'vue'
import { ArrowDown, ArrowUp, ChevronRight, CodeXml, MessagesSquare, Trash2, X } from '@lucide/vue'
import Modal from '@/components/common/Modal.vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import { useConfirm } from '@/composables/useConfirm'
import { defaultPractice, modeNames } from '@/apps/interview/practice'
import type { CodePractice, Question, QuestionLink } from '@/types/interview'
import AdminIconButton from './AdminIconButton.vue'
import QuestionPicker from './QuestionPicker.vue'
import FollowUpPreview from './FollowUpPreview.vue'

const QuestionPracticeEditor = defineAsyncComponent(() => import('./QuestionPracticeEditor.vue'))

const props = defineProps<{ id?: string }>()
const followUps = defineModel<QuestionLink[]>('followUps', { required: true })
const practice = defineModel<CodePractice | null>('practice', { required: true })
const { confirm } = useConfirm()
const editing = ref<'links' | 'practice' | null>(null)
const links = ref<QuestionLink[]>([])
const draft = ref<CodePractice>(defaultPractice())
const editor = useTemplateRef<InstanceType<typeof QuestionPracticeEditor>>('editor')
const modes = Object.entries(modeNames).map(([value, label]) => ({ value, label }))
const picking = computed(() => editing.value === 'links')
const selectedIds = computed(() => links.value.map(({ id }) => id))

const preview = shallowRef<Question | QuestionLink | null>(null)
const previewPane = useTemplateRef<InstanceType<typeof FollowUpPreview>>('previewPane')
let previewTrigger: HTMLElement | null = null

function openLinks() {
  preview.value = null
  links.value = [...followUps.value]
  editing.value = 'links'
}

function showPreview(item: Question | QuestionLink, trigger: HTMLElement) {
  if (preview.value?.id === item.id) return closePreview()
  previewTrigger = trigger
  preview.value = item
  nextTick(() => {
    if (!trigger.getClientRects().length) previewPane.value?.focus()
  })
}

function closePreview() {
  preview.value = null
  const trigger = previewTrigger
  previewTrigger = null
  nextTick(() => trigger?.focus({ preventScroll: true }))
}

function handleEscape(event: KeyboardEvent) {
  if (!preview.value || event.defaultPrevented || event.isComposing) return
  event.preventDefault()
  closePreview()
}

function addLink(item: QuestionLink) {
  if (
    links.value.length >= 30 ||
    selectedIds.value.includes(item.id) ||
    String(item.id) === props.id
  )
    return
  links.value.push(item)
  if (preview.value) closePreview()
}

function moveLink(index: number, step: number) {
  const [item] = links.value.splice(index, 1)
  links.value.splice(index + step, 0, item)
}

function openPractice() {
  const current = practice.value
  draft.value = current
    ? { ...current, tests: current.tests.map((test) => ({ ...test })) }
    : defaultPractice()
  editing.value = 'practice'
}

async function removePractice() {
  if (await confirm('移除初始代码和全部测试用例？')) {
    practice.value = null
    editing.value = null
  }
}

function apply() {
  if (picking.value) followUps.value = links.value
  else {
    if (!editor.value?.validate()) return
    practice.value = draft.value
  }
  editing.value = null
}
defineExpose({ isOpen: computed(() => !!editing.value) })
</script>

<template>
  <section class="training" aria-label="面试练习配置">
    <button type="button" aria-haspopup="dialog" @click="openLinks">
      <MessagesSquare :size="17" /><span>面试追问</span>
      <span class="value" :class="{ configured: followUps.length }">
        {{ followUps.length ? followUps.length + ' 道' : '未关联' }}
      </span>
      <ChevronRight :size="16" />
    </button>
    <button class="practice-trigger" type="button" aria-haspopup="dialog" @click="openPractice">
      <CodeXml :size="17" /><span>手写练习</span>
      <span class="value" :class="{ configured: practice }">
        {{
          practice?.tests.length
            ? practice.tests.length + ' 个用例'
            : practice
              ? modeNames[practice.mode]
              : '未配置'
        }}
      </span>
      <ChevronRight :size="16" />
    </button>
  </section>

  <Modal
    class="training-modal"
    :open="!!editing"
    :title="picking ? '面试追问' : '手写练习'"
    :width="picking ? 1120 : 1200"
    :close-on-overlay="false"
    @close="editing = null"
  >
    <template #header>
      <div class="modal-heading">
        <MessagesSquare v-if="picking" :size="20" />
        <CodeXml v-else :size="20" />
        <h2>{{ picking ? '面试追问' : '手写练习' }}</h2>
        <CustomSelect
          v-if="!picking"
          v-model="draft.mode"
          :options="modes"
          size="sm"
          width="120px"
          aria-label="练习模式"
        />
      </div>
    </template>
    <div
      v-if="picking"
      class="link-layout"
      :class="{ previewing: preview }"
      @keydown.esc="handleEscape"
    >
      <QuestionPicker
        class="picker"
        :disabled="false"
        :refresh-key="0"
        :exclude-id="id"
        :selected-ids="selectedIds"
        :preview-id="preview?.id"
        @preview="showPreview"
        @pick="addLink"
      />
      <FollowUpPreview
        v-if="preview"
        :key="preview.id"
        ref="previewPane"
        :item="preview"
        :linked="selectedIds.includes(preview.id)"
        :full="links.length >= 30"
        @back="closePreview"
        @add="addLink"
      />
      <section v-show="!preview" class="selection">
        <h3>
          已关联 <span>{{ links.length }} / 30</span>
        </h3>
        <ol v-if="links.length">
          <li v-for="(item, i) in links" :key="item.id">
            <span class="ordinal">{{ i + 1 }}</span>
            <button
              type="button"
              class="link-title"
              @click="showPreview(item, $event.currentTarget as HTMLElement)"
            >
              {{ item.title }}
            </button>
            <div class="link-actions">
              <AdminIconButton
                variant="quiet"
                :label="'上移追问 ' + (i + 1)"
                :disabled="!i"
                @click="moveLink(i, -1)"
              >
                <ArrowUp :size="15" />
              </AdminIconButton>
              <AdminIconButton
                variant="quiet"
                :label="'下移追问 ' + (i + 1)"
                :disabled="i === links.length - 1"
                @click="moveLink(i, 1)"
              >
                <ArrowDown :size="15" />
              </AdminIconButton>
              <AdminIconButton
                variant="danger"
                :label="'移除追问 ' + (i + 1)"
                @click="links.splice(i, 1)"
              >
                <X :size="16" />
              </AdminIconButton>
            </div>
          </li>
        </ol>
        <p v-else class="empty">暂无追问</p>
      </section>
    </div>
    <QuestionPracticeEditor v-else-if="editing === 'practice'" ref="editor" v-model="draft" />
    <template #footer>
      <button
        v-if="!picking && practice"
        class="action remove"
        type="button"
        @click="removePractice"
      >
        <Trash2 :size="15" />移除配置
      </button>
      <button type="button" class="action" @click="editing = null">取消</button>
      <button type="button" class="action primary" :disabled="!picking && !editor" @click="apply">
        应用
      </button>
    </template>
  </Modal>
</template>

<style scoped>
.training {
  border: 1px solid var(--border-color);
  border-radius: 9px;
  background: var(--bg-card);
  overflow: hidden;
}

.training button,
.action {
  display: flex;
  align-items: center;
  gap: 8px;
  border: 0;
  background: transparent;
  font: inherit;
  font-size: var(--font-size-control);
  font-weight: 550;
  color: var(--text-primary);
  cursor: pointer;
}
.training button {
  width: 100%;
  min-height: 46px;
  padding: 8px 12px;
}
.training button + button {
  border-top: 1px solid var(--border-light);
}
.training button svg,
.value {
  color: var(--text-secondary);
}
.value {
  font-size: var(--font-size-small);
  font-weight: 450;
  margin-left: auto;
}
.value.configured,
.training button:hover,
.training button:hover svg {
  color: var(--accent-text);
}
.training button:hover,
.action:hover {
  background: var(--bg-hover);
}
.training button:focus-visible,
.action:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

:global(.training-modal) {
  --vc-modal-header-pad: 14px 20px 14px 24px;
  --vc-modal-body-pad: 0;
  --vc-modal-footer-pad: 14px 24px;
  --vc-modal-max-h: 92dvh;
  --vc-modal-overlay-pad: clamp(10px, 3vw, 24px);
  --vc-modal-radius: 14px;
}
:global(.training-modal .vc-modal__body) {
  height: min(70dvh, 760px);
}
.modal-heading,
.selection h3,
.link-actions {
  display: flex;
  align-items: center;
}
.modal-heading {
  flex: 1;
  min-width: 0;
  gap: 10px;
  color: var(--accent-text);
}
.modal-heading h2 {
  color: var(--text-primary);
  font-size: var(--font-size-title);
  font-weight: 650;
  margin: 0 auto 0 0;
}
.link-layout {
  display: grid;
  grid-template-columns: min(50%, 500px) minmax(0, 1fr);
  height: 100%;
  color: var(--text-primary);
  font-size: var(--font-size-control);
}
.picker,
.selection {
  padding: 20px;
  min-width: 0;
  min-height: 0;
}
.selection {
  display: flex;
  flex-direction: column;
  border-left: 1px solid var(--border-light);
  background: var(--bg-page);
}
.selection h3 {
  margin: 0 0 10px;
  min-height: 38px;
  justify-content: space-between;
  font-size: var(--font-size-control);
}
.selection h3 span,
.ordinal,
.empty {
  color: var(--text-secondary);
  font-size: var(--font-size-small);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
.empty {
  margin: auto;
}
.selection ol {
  padding: 0;
  margin: 0;
  list-style: none;
  overflow-y: auto;
}
.selection li {
  display: flex;
  gap: 9px;
  align-items: center;
  padding: 10px 8px 10px 12px;
  border-radius: 8px;
  border: 1px solid var(--border-light);
  background: var(--bg-card);
}
.selection li + li {
  margin-top: 8px;
}
.link-title {
  min-width: 0;
  text-align: left;
  padding: 0;
  font: inherit;
  background: none;
  color: inherit;
  border: 0;
  cursor: pointer;
  overflow-wrap: anywhere;
  line-height: 1.5;
  flex: 1;
}
.link-title:hover,
.link-title:focus-visible {
  color: var(--accent-text);
}
.link-actions {
  --admin-icon-size: 28px;
}
.action {
  min-height: 36px;
  padding: 0 18px;
  border-radius: 8px;
  border: 1px solid var(--border-color);
}
.primary {
  background: color-mix(in srgb, var(--accent) 80%, black);
  color: var(--accent-contrast);
  border-color: transparent;
}
.primary:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.primary:hover:not(:disabled) {
  background: color-mix(in srgb, var(--accent) 72%, black);
}
.remove {
  color: var(--danger-text);
  border-color: transparent;
  margin-right: auto;
  padding-inline: 6px;
}
.remove:hover {
  background: var(--danger-bg);
}
@media (max-width: 700px) {
  :global(.training-modal) {
    --vc-modal-header-pad: 10px 12px;
    --vc-modal-footer-pad: 12px;
    --vc-modal-footer-gap: 8px;
  }
  :global(.training-modal .vc-modal__body) {
    height: 78dvh;
  }
  .modal-heading {
    gap: 6px;
  }
  .modal-heading h2 {
    font-size: var(--font-size-body-lg);
  }
  .link-layout {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(220px, 1.3fr) minmax(155px, 1fr);
    min-height: 375px;
  }
  .link-layout.previewing {
    grid-template-rows: minmax(0, 1fr);
  }
  .previewing .picker {
    display: none;
  }
  .picker,
  .selection {
    padding: 12px;
  }
  .selection {
    border: 0;
    border-top: 1px solid var(--border-light);
  }
  .selection h3 {
    min-height: 24px;
  }
  .action {
    padding-inline: 12px;
  }
  .remove {
    padding-inline: 0;
  }
}
</style>
