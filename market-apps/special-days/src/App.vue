<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import {
  ArrowLeft,
  CalendarDays,
  CalendarHeart,
  ChevronRight,
  Mail,
  MailWarning,
  Plus,
  RotateCw,
  Search,
  X,
} from '@lucide/vue'
import { type SpecialDay, useSpecialDaysStore } from './store'
import { countdown, dateLabel, distance, lunarLabel, midnight, occurrence } from './dates'
import MonthCalendar from './MonthCalendar.vue'
import DayEditor from './DayEditor.vue'

defineOptions({ name: 'SpecialDaysView' })

const store = useSpecialDaysStore()
const busy = computed(() => store.loading || store.saving)
const today = ref(midnight())
const selected = ref<Date | null>(null)
const showCalendar = ref(false)
const tab = ref<'upcoming' | 'reminders' | 'past'>('upcoming')
const search = ref('')
const searching = ref(false)
const searchInput = ref<HTMLInputElement>()
const needsSync = computed(
  () => store.reminderError && store.specialDays.some((day) => day.emailReminder),
)

let midnightTimer: ReturnType<typeof setTimeout>
function refreshDate() {
  clearTimeout(midnightTimer)
  const now = new Date()
  today.value = midnight(now)
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  midnightTimer = setTimeout(refreshDate, tomorrow.getTime() - now.getTime())
}

onMounted(() => {
  void store.init()
  refreshDate()
  document.addEventListener('visibilitychange', refreshDate)
})
onUnmounted(() => {
  clearTimeout(midnightTimer)
  document.removeEventListener('visibilitychange', refreshDate)
})

const entries = computed(() =>
  store.specialDays.map((day) => {
    const date = occurrence(day, selected.value ?? today.value)
    const days = date ? distance(date, today.value) : null
    return { day, date, days }
  }),
)

const upcoming = computed(() =>
  entries.value
    .filter((entry) => entry.days === null || entry.days >= 0)
    .sort((a, b) => (a.days ?? Infinity) - (b.days ?? Infinity)),
)
const past = computed(() =>
  entries.value
    .filter((entry) => entry.days !== null && entry.days < 0)
    .sort((a, b) => Number(b.days) - Number(a.days)),
)
const reminders = computed(() => upcoming.value.filter((entry) => entry.day.emailReminder))
const groups = computed(() => ({
  upcoming: { label: '即将到来', items: upcoming.value, empty: '暂无即将到来的日子' },
  reminders: { label: '邮件提醒', items: reminders.value, empty: '暂无待发送的提醒' },
  past: { label: '已过', items: past.value, empty: '暂无已过的日子' },
}))
const visible = computed(() => {
  if (selected.value)
    return entries.value.filter((entry) => entry.date?.getTime() === selected.value?.getTime())
  const query = search.value.trim().toLowerCase()
  return groups.value[tab.value].items.filter(({ day }) => day.name.toLowerCase().includes(query))
})
const emptyLabel = computed(() => {
  if (selected.value) return '这一天还没有记录'
  if (!store.specialDays.length) return '还没有记录特殊日子'
  if (search.value.trim()) return '没有匹配的日子'
  return groups.value[tab.value].empty
})

function pickDate(date: Date | null) {
  if (!date && !selected.value) return
  selected.value = date
  search.value = ''
  searching.value = false
  if (date) showCalendar.value = false
}
async function toggleSearch() {
  searching.value = !searching.value
  search.value = ''
  if (searching.value) {
    await nextTick()
    searchInput.value?.focus()
  }
}

function afterSave(saved: SpecialDay) {
  const date = occurrence(saved, today.value)
  if (selected.value && occurrence(saved, selected.value)?.getTime() !== selected.value.getTime()) {
    pickDate(null)
  }
  if (date && date < today.value) tab.value = 'past'
  else if (tab.value !== 'reminders' || !saved.emailReminder) tab.value = 'upcoming'
  if (searching.value && !saved.name.toLowerCase().includes(search.value.trim().toLowerCase()))
    void toggleSearch()
}
function goBack() {
  history.back()
}
</script>

<template>
  <div class="special-days">
    <div class="page">
      <header class="app-header">
        <button class="icon-btn back-btn" aria-label="返回工作台" @click="goBack">
          <ArrowLeft :size="20" />
        </button>
        <h1>特殊日子</h1>
        <button
          class="icon-btn calendar-toggle"
          :aria-expanded="showCalendar"
          aria-label="切换月历"
          @click="showCalendar = !showCalendar"
        >
          <CalendarDays :size="20" />
        </button>
        <button
          class="primary add-button"
          :disabled="busy"
          @click="store.openAddForm(selected ?? undefined)"
        >
          <Plus :size="18" />添加日子
        </button>
      </header>

      <div v-if="needsSync" class="sync-error" role="alert">
        <MailWarning :size="17" />提醒未同步
        <button :disabled="busy" @click="store.init()"><RotateCw :size="14" />重试</button>
      </div>
      <div class="layout">
        <MonthCalendar
          :class="{ expanded: showCalendar }"
          :days="store.specialDays"
          :today="today"
          :selected="selected"
          @pick="pickDate"
        />
        <main class="agenda" :aria-busy="busy">
          <div class="toolbar">
            <template v-if="selected">
              <strong>{{ dateLabel(selected) }}</strong>
              <button class="clear-date" @click="pickDate(null)">清除筛选<X :size="15" /></button>
            </template>
            <template v-else>
              <div class="tabs" role="group" aria-label="筛选日子">
                <button
                  v-for="(group, key) in groups"
                  :key="key"
                  :aria-pressed="tab === key"
                  @click="tab = key"
                >
                  {{ group.label }} <span>{{ group.items.length }}</span>
                </button>
              </div>
              <button
                class="icon-btn"
                :aria-expanded="searching"
                :aria-label="searching ? '关闭搜索' : '搜索日子'"
                @click="toggleSearch"
              >
                <X v-if="searching" :size="18" /><Search v-else :size="18" />
              </button>
            </template>
          </div>

          <label v-if="searching" class="search-field">
            <Search :size="17" />
            <input
              v-model="search"
              ref="searchInput"
              type="search"
              aria-label="按名称搜索"
              placeholder="搜索名称"
              @keydown.esc="toggleSearch"
            />
          </label>

          <div v-if="!visible.length" class="empty-state">
            <CalendarHeart :size="40" :stroke-width="1.6" />
            <p>{{ store.loading ? '正在同步…' : emptyLabel }}</p>
            <button v-if="selected && !busy" @click="store.openAddForm(selected)">
              <Plus :size="16" />添加到这一天
            </button>
            <button v-else-if="!store.specialDays.length && !busy" @click="store.openAddForm()">
              <Plus :size="16" />添加第一个日子
            </button>
            <button v-else-if="search.trim()" @click="toggleSearch">清空搜索</button>
          </div>

          <div v-else class="days-list">
            <button
              v-for="({ day, date, days }, index) in visible"
              :key="day.id"
              class="day-card"
              :class="{
                featured: !index && days !== null && days >= 0 && !selected && !search.trim(),
                past: days !== null && days < 0,
              }"
              :disabled="busy"
              :title="'编辑' + day.name"
              @click="store.openEditForm(day)"
            >
              <span class="day-info">
                <strong class="day-name">{{ day.name }}</strong>
                <span class="day-date">
                  {{ date ? dateLabel(date) : '暂无有效日期' }}
                  <span v-if="day.calendarType === 'lunar'">{{ lunarLabel(day) }}</span>
                </span>
                <span class="day-meta">
                  {{ day.repeatType === 'yearly' ? '每年' : '仅一次' }}
                  <span v-if="day.emailReminder && days !== null && days >= 0" class="reminder">
                    <Mail :size="14" />{{ store.reminderError ? '提醒未同步' : '邮件提醒' }}
                  </span>
                </span>
              </span>
              <span v-if="days !== null" class="day-countdown">
                <span class="countdown-text sr-only">{{ countdown(days) }}</span>
                <span aria-hidden="true" v-if="Math.abs(days) <= 1" class="near-day">{{
                  countdown(days)
                }}</span>
                <span aria-hidden="true" v-else
                  ><b class="countdown-number">{{ Math.abs(days) }}</b
                  >{{ days > 0 ? '天后' : '天前' }}</span
                >
              </span>
              <ChevronRight class="row-arrow" :size="17" aria-hidden="true" />
            </button>
          </div>
        </main>
      </div>
    </div>
    <DayEditor v-if="store.showForm" :today="today" @saved="afterSave" />
  </div>
</template>

<style src="./days.css"></style>
