<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { CalendarDays, ChevronDown, Mail, Trash2, X } from '@lucide/vue'
import { countdown, dateLabel, distance, occurrence } from './dates'
import { getLunarDayName, getLunarMonthName, solarToLunar } from './lunar'
import {
  buildDayOptions,
  getMaxLunarDay,
  getMaxSolarDay,
  resolveAnchor,
  type SpecialDay,
  useSpecialDaysStore,
} from './store'

const props = defineProps<{ today: Date }>()
const emit = defineEmits<{ saved: [day: SpecialDay] }>()
const store = useSpecialDaysStore()
const form = computed(() => store.form)
const edited = computed(() => store.specialDays.find((day) => day.id === store.editingId))
const modal = ref<HTMLDialogElement>()
const message = ref<HTMLTextAreaElement>()
const cancelDelete = ref<HTMLButtonElement>()
const deleteButton = ref<HTMLButtonElement>()
const confirming = ref(false)
const error = ref('')
onMounted(() => modal.value?.showModal())
onBeforeUnmount(() => modal.value?.close())

const lunar = computed(() => form.value.calendarType === 'lunar')
const once = computed(() => form.value.repeatType === 'once')
const year = computed(() => (once.value ? form.value.solarYear : null))
const yearOptions = computed(() => {
  const y = year.value
  if (!y || store.yearOptions.includes(y)) return store.yearOptions
  return [...store.yearOptions, y].sort((a, b) => a - b)
})
const maxSolar = computed(() => getMaxSolarDay(form.value.solarMonth, year.value))
const maxLunar = computed(() => getMaxLunarDay(form.value.lunarMonth, year.value))
const dayOptions = computed(() =>
  lunar.value
    ? buildDayOptions(maxLunar.value, form.value.lunarDay)
    : buildDayOptions(maxSolar.value, form.value.solarDay),
)

const previewDate = computed(() => {
  try {
    const anchor = resolveAnchor(form.value, props.today)
    return occurrence(
      {
        ...form.value,
        solarYear: anchor.year,
        solarMonth: anchor.solarMonth,
        solarDay: anchor.solarDay,
      },
      props.today,
    )
  } catch {
    // 旧记录可能超出当年月长，保存时给出具体校验错误。
    return null
  }
})

function adjustDate() {
  if (lunar.value) form.value.lunarDay = Math.min(form.value.lunarDay, maxLunar.value)
  else form.value.solarDay = Math.min(form.value.solarDay, maxSolar.value)
  error.value = ''
}

function setCalendar(type: SpecialDay['calendarType']) {
  if (form.value.calendarType === type) return
  // 从月历选定某一天后切换历法，保留这一天。腊月对应的阳历年可能不同。
  const date = previewDate.value
  if (once.value && date) {
    const y = date.getFullYear()
    const m = date.getMonth() + 1
    const d = date.getDate()
    if (type === 'lunar') {
      const converted = solarToLunar(y, m, d)
      if (converted.isLeapMonth) {
        error.value = '这一天在农历闰月，请用阳历记录'
        return
      }
      form.value.solarYear = converted.year
      form.value.lunarMonth = converted.month
      form.value.lunarDay = converted.day
    } else {
      form.value.solarYear = y
      form.value.solarMonth = m
      form.value.solarDay = d
    }
  } else if (!once.value) {
    form.value.solarYear = null
  }
  form.value.calendarType = type
  adjustDate()
}

function setRepeat(type: 'once' | 'yearly') {
  if (type === 'once' && !form.value.solarYear) {
    const next = occurrence(form.value, props.today) ?? props.today
    form.value.solarYear = lunar.value
      ? solarToLunar(next.getFullYear(), next.getMonth() + 1, next.getDate()).year
      : next.getFullYear()
  }
  form.value.repeatType = type
  adjustDate()
}

async function toggleReminder() {
  if (store.reminderError) {
    error.value = store.reminderError
    return
  }
  error.value = ''
  form.value.emailReminder = !form.value.emailReminder
  if (form.value.emailReminder) {
    await nextTick()
    message.value?.scrollIntoView({ block: 'nearest' })
  }
}

async function save() {
  if (confirming.value || store.saving) return
  error.value = ''
  try {
    const day = await store.saveDay(resolveAnchor(form.value, props.today))
    if (day) {
      emit('saved', day)
      store.closeForm()
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '保存失败，请重试'
  }
}

async function confirmDelete(active: boolean) {
  confirming.value = active
  error.value = ''
  await nextTick()
  if (active) cancelDelete.value?.focus()
  else deleteButton.value?.focus()
}
async function remove() {
  if (!edited.value || store.saving) return
  error.value = ''
  try {
    await store.deleteSpecialDay(edited.value)
    store.closeForm()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '删除失败，请重试'
  }
}
function dismiss() {
  if (store.saving) return
  if (confirming.value) void confirmDelete(false)
  else store.closeForm()
}
</script>

<template>
  <dialog
    class="modal"
    ref="modal"
    aria-labelledby="editor-title"
    @cancel.prevent="dismiss"
    @click.self="dismiss"
  >
    <form class="editor" @submit.prevent="save">
      <header class="modal-header">
        <h2 id="editor-title">{{ confirming ? '删除日子' : edited ? '编辑日子' : '添加日子' }}</h2>
        <button
          type="button"
          class="icon-btn"
          aria-label="关闭"
          :disabled="store.saving"
          @click="confirming ? confirmDelete(false) : store.closeForm()"
        >
          <X :size="20" />
        </button>
      </header>

      <div v-if="confirming" class="confirm-body">
        确定删除「{{ edited?.name }}」吗？{{
          edited?.emailReminder ? '已设置的邮件提醒也会取消。' : ''
        }}
      </div>
      <div v-else class="form-body" :inert="store.saving">
        <div>
          <label for="day-name">名称</label>
          <input
            id="day-name"
            v-model="form.name"
            type="text"
            autofocus
            maxlength="20"
            placeholder="生日、纪念日…"
          />
        </div>
        <div class="options">
          <div>
            <span class="label">历法</span>
            <div class="segments" role="group" aria-label="历法">
              <button type="button" :aria-pressed="!lunar" @click="setCalendar('solar')">
                阳历
              </button>
              <button type="button" :aria-pressed="lunar" @click="setCalendar('lunar')">
                农历
              </button>
            </div>
          </div>
          <div>
            <span class="label">重复</span>
            <div class="segments" role="group" aria-label="重复">
              <button type="button" :aria-pressed="!once" @click="setRepeat('yearly')">每年</button>
              <button type="button" :aria-pressed="once" @click="setRepeat('once')">仅一次</button>
            </div>
          </div>
        </div>
        <div>
          <span class="label">{{ lunar ? '农历' : '阳历' }}日期</span>
          <div class="date-picker">
            <div v-if="once" class="date-field">
              <select v-model.number="form.solarYear" aria-label="年份" @change="adjustDate">
                <option v-for="y in yearOptions" :key="y" :value="y">{{ y }}年</option></select
              ><ChevronDown :size="15" />
            </div>
            <div v-if="!lunar" class="date-field">
              <select v-model.number="form.solarMonth" aria-label="阳历月份" @change="adjustDate">
                <option v-for="m in store.solarMonthOptions" :key="m" :value="m">
                  {{ m }}月
                </option></select
              ><ChevronDown :size="15" />
            </div>
            <div v-else class="date-field">
              <select v-model.number="form.lunarMonth" aria-label="农历月份" @change="adjustDate">
                <option v-for="m in store.lunarMonthOptions" :key="m" :value="m">
                  {{ getLunarMonthName(m) }}
                </option></select
              ><ChevronDown :size="15" />
            </div>
            <div class="date-field">
              <select v-if="lunar" v-model.number="form.lunarDay" aria-label="农历日">
                <option v-for="d in dayOptions" :key="d" :value="d">
                  {{ getLunarDayName(d) }}
                </option>
              </select>
              <select v-else v-model.number="form.solarDay" aria-label="阳历日">
                <option v-for="d in dayOptions" :key="d" :value="d">{{ d }}日</option></select
              ><ChevronDown :size="15" />
            </div>
          </div>
          <div v-if="previewDate" class="preview" aria-live="polite">
            <CalendarDays :size="15" />{{ dateLabel(previewDate) }} ·
            {{ countdown(distance(previewDate, today)) }}
          </div>
        </div>

        <div class="reminder-settings">
          <button
            class="reminder-toggle"
            type="button"
            role="switch"
            :aria-checked="form.emailReminder"
            @click="toggleReminder"
          >
            <Mail :size="18" />当天邮件提醒<span class="switch-track" aria-hidden="true"></span>
          </button>
          <template v-if="form.emailReminder">
            <div class="details">注册邮箱 · 北京时间 09:00，18:00 补发</div>
            <label for="reminder-message"
              >邮件正文（选填）<span>{{ form.message.length }}/500</span></label
            >
            <textarea
              id="reminder-message"
              ref="message"
              v-model="form.message"
              rows="3"
              maxlength="500"
            ></textarea>
          </template>
        </div>
      </div>

      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      <footer v-if="confirming" class="modal-footer">
        <button
          type="button"
          ref="cancelDelete"
          class="secondary cancel-delete"
          :disabled="store.saving"
          @click="confirmDelete(false)"
        >
          取消
        </button>
        <button
          type="button"
          class="danger confirm-delete"
          :disabled="store.saving"
          @click="remove"
        >
          {{ store.saving ? '删除中…' : '确认删除' }}
        </button>
      </footer>
      <footer v-else class="modal-footer">
        <button
          v-if="edited"
          type="button"
          class="delete-btn"
          ref="deleteButton"
          :disabled="store.saving"
          @click="confirmDelete(true)"
        >
          <Trash2 :size="16" />删除
        </button>
        <button
          type="button"
          class="secondary cancel-btn"
          :disabled="store.saving"
          @click="store.closeForm"
        >
          取消
        </button>
        <button
          type="submit"
          class="primary save-btn"
          :disabled="store.saving || !form.name.trim()"
        >
          {{ store.saving ? '保存中…' : edited ? '保存' : '添加' }}
        </button>
      </footer>
    </form>
  </dialog>
</template>

<style scoped>
.modal {
  width: min(480px, calc(100% - 32px));
  padding: 0;
  border: 0;
  border-radius: 21px;
  box-shadow: var(--shadow-xl);
  background: var(--bg-card);
  color: var(--text-primary);
  max-height: none;
}
.modal::backdrop {
  background: rgb(13 19 39 / 42%);
}
.editor {
  --pad: 24px;
  display: flex;
  flex-direction: column;
  max-height: calc(100dvh - 52px);
}
.modal-header,
.modal-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 16px var(--pad);
}
h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 650;
}
.modal-header .icon-btn {
  margin-right: -8px;
}
.form-body {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 3px var(--pad) 20px;
  overflow: auto;
  overscroll-behavior: contain;
  scroll-padding-bottom: 20px;
}
.form-body label,
.label {
  display: flex;
  justify-content: space-between;
  margin-bottom: 7px;
  font-size: 13px;
  font-weight: 550;
  color: var(--text-secondary);
}
.form-body label span {
  font-size: 12px;
  font-weight: 400;
  color: var(--text-muted);
}
.options,
.date-picker {
  display: flex;
  gap: 10px;
}
.form-body :is(input, select, textarea) {
  border: 1px solid var(--border);
  background: var(--bg-input);
  border-radius: 10px;
  padding: 9px 12px;
  min-height: 42px;
  width: 100%;
  font-size: 15px;
}
.form-body :is(input, select, textarea):focus {
  outline: 0;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--soft);
}
.form-body input::placeholder {
  color: var(--text-muted);
}
.options > div,
.date-field {
  flex: 1;
  min-width: 0;
}
.options {
  gap: 16px;
}
.segments {
  display: flex;
  padding: 4px;
  border-radius: 11px;
  background: var(--bg-subtle);
}
.segments button {
  flex: 1;
  color: var(--text-secondary);
  border-radius: 8px;
  height: 34px;
  font-size: 14px;
}
.segments [aria-pressed='true'] {
  background: var(--bg-card);
  color: var(--accent-text);
  font-weight: 650;
  box-shadow: var(--shadow-sm);
}
.date-field {
  position: relative;
}
.date-field select {
  appearance: none;
  padding-right: 28px;
  cursor: pointer;
}
.date-field svg {
  position: absolute;
  right: 11px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--text-muted);
  pointer-events: none;
}
.preview,
.details {
  font-size: 13px;
  color: var(--text-muted);
}
.preview {
  display: flex;
  gap: 6px;
  align-items: center;
  margin-top: 10px;
  color: var(--accent-text);
}
.reminder-settings {
  padding-top: 12px;
  border-top: 1px solid var(--line);
}
.reminder-settings .reminder-toggle {
  width: 100%;
  gap: 8px;
  min-height: 36px;
  font-weight: 600;
}
.reminder-toggle svg {
  color: var(--accent-text);
}
.switch-track {
  margin-left: auto;
  width: 42px;
  height: 24px;
  padding: 3px;
  border-radius: 24px;
  background: var(--text-muted);
}
.switch-track::before {
  content: '';
  display: block;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #fff;
}
[aria-checked='true'] .switch-track {
  background: var(--ink);
}
[aria-checked='true'] .switch-track::before {
  transform: translateX(18px);
}
.details {
  margin: 0 0 14px 26px;
  font-size: 12px;
}
.form-body textarea {
  display: block;
  resize: vertical;
  line-height: 1.6;
}
.modal-footer {
  border-top: 1px solid var(--line);
  justify-content: flex-end;
}
.modal-footer .delete-btn {
  color: var(--danger-text);
  margin-right: auto;
  min-height: 40px;
  padding: 0 6px;
}
.delete-btn:hover {
  text-decoration: underline;
}
.modal-footer .save-btn {
  min-width: 84px;
}
.confirm-body {
  padding: 0 var(--pad) 22px;
  overflow-wrap: anywhere;
  color: var(--text-secondary);
  line-height: 1.75;
}
.form-error {
  margin: 0 var(--pad) 14px;
  color: var(--danger-text);
  font-size: 13px;
}
@media (max-width: 560px) {
  .modal {
    width: 100%;
    max-width: 100%;
    margin: auto auto 0;
    border-radius: 20px 20px 0 0;
  }
  .editor {
    --pad: 18px;
    max-height: calc(100dvh - 16px);
  }
  .options {
    gap: 10px;
  }
  .form-body input,
  .form-body textarea {
    font-size: 16px;
  }
  .modal-footer {
    padding-bottom: max(16px, env(safe-area-inset-bottom));
  }
  .date-field select {
    padding: 9px 22px 9px 10px;
    font-size: 14px;
  }
  .date-field svg {
    right: 7px;
  }
  .date-field:first-child:nth-last-child(3) {
    flex: 1.24;
  }
}
</style>
