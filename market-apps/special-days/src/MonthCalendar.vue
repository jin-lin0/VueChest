<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronLeft, ChevronRight } from '@lucide/vue'
import { dateLabel, occurrence } from './dates'
import { useSpecialDaysStore, type SpecialDay } from './store'

const props = defineProps<{ today: Date; selected: Date | null; days: SpecialDay[] }>()
const emit = defineEmits<{ pick: [date: Date | null] }>()
const store = useSpecialDaysStore()
const firstDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1)
const month = ref(firstDay(props.today))
const heading = computed(() => `${month.value.getFullYear()}年${month.value.getMonth() + 1}月`)
const marks = computed(() => {
  const dates = new Map<number, string[]>()
  for (const item of props.days) {
    const date = occurrence(item, month.value)
    if (!date || firstDay(date).getTime() !== month.value.getTime()) continue
    const key = date.getDate()
    const names = dates.get(key) ?? []
    names.push(item.name)
    dates.set(key, names)
  }
  return dates
})
const cells = computed(() => {
  const year = month.value.getFullYear()
  const m = month.value.getMonth()
  return Array.from({ length: new Date(year, m + 1, 0).getDate() }, (_, i) => {
    const date = new Date(year, m, i + 1)
    const events = marks.value.get(i + 1)
    return {
      date,
      number: i + 1,
      label: dateLabel(date) + (events ? '，' + events.join('、') : ''),
      marked: !!events,
      today: date.getTime() === props.today.getTime(),
      selected: date.getTime() === props.selected?.getTime(),
    }
  })
})
function shift(step: number) {
  month.value = new Date(month.value.getFullYear(), month.value.getMonth() + step, 1)
  emit('pick', null)
}
function reset() {
  month.value = firstDay(props.today)
  emit('pick', null)
}
</script>

<template>
  <aside class="calendar" aria-label="月历">
    <div class="month-head">
      <strong aria-live="polite">{{ heading }}</strong>
      <button class="this-month" @click="reset">本月</button>
      <button
        class="icon-btn"
        aria-label="上个月"
        :disabled="month.getFullYear() === store.yearOptions[0] && month.getMonth() === 0"
        @click="shift(-1)"
      >
        <ChevronLeft :size="17" />
      </button>
      <button
        class="icon-btn"
        aria-label="下个月"
        :disabled="month.getFullYear() === store.yearOptions.at(-1) && month.getMonth() === 11"
        @click="shift(1)"
      >
        <ChevronRight :size="17" />
      </button>
    </div>
    <div class="month-grid">
      <span v-for="week in '一二三四五六日'" :key="week" class="weekday">{{ week }}</span>
      <button
        v-for="cell in cells"
        :key="cell.number"
        :aria-label="cell.label"
        :title="cell.label"
        :style="cell.number === 1 ? { gridColumnStart: ((month.getDay() + 6) % 7) + 1 } : undefined"
        :aria-pressed="cell.selected"
        :aria-current="cell.today ? 'date' : undefined"
        :class="{ marked: cell.marked }"
        @click="emit('pick', cell.selected ? null : cell.date)"
      >
        {{ cell.number }}
      </button>
    </div>
    <div class="calendar-key"><span></span>特殊日子</div>
  </aside>
</template>

<style scoped>
.calendar {
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: 18px;
  padding: 16px 18px 18px;
}
.month-head {
  display: flex;
  align-items: center;
  gap: 3px;
  margin-bottom: 12px;
}
.month-head strong {
  font-size: 16px;
  margin-right: auto;
}
.month-head .icon-btn {
  width: 32px;
  height: 32px;
}
.month-head .this-month {
  padding: 5px 9px;
  font-size: 12px;
  background: var(--bg-subtle);
  border-radius: 7px;
  color: var(--text-secondary);
  margin-right: 4px;
}
.month-head .this-month:hover {
  color: var(--accent-text);
}
.month-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  justify-items: center;
  gap: 4px 0;
}
.weekday {
  line-height: 32px;
  color: var(--text-muted);
  font-size: 12px;
}
.month-grid button {
  width: 100%;
  max-width: 39px;
  aspect-ratio: 1;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
  border-radius: 11px;
  position: relative;
}
.month-grid button:hover {
  background: var(--bg-subtle);
}
.month-grid [aria-current] {
  box-shadow: inset 0 0 0 1px var(--accent);
  color: var(--accent-text);
  font-weight: 700;
}
.month-grid .marked {
  background: var(--soft);
  color: var(--accent-text);
  font-weight: 650;
}
.month-grid [aria-pressed='true'] {
  background: var(--ink);
  color: white;
}
.calendar-key {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  margin-top: 14px;
  color: var(--text-muted);
  font-size: 12px;
}
.calendar-key span,
.marked::after {
  content: '';
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--accent-text);
}
.marked::after {
  position: absolute;
  bottom: 3px;
  background: currentColor;
}
@media (max-width: 820px) {
  .calendar:not(.expanded) {
    display: none;
  }
  .calendar {
    margin-bottom: 14px;
  }
  .month-grid button {
    max-width: 36px;
  }
}
</style>
