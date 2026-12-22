<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { RouterLink } from 'vue-router'
import { Flag, ExternalLink } from '@lucide/vue'
import SettingChoices from '@/components/common/SettingChoices.vue'
import Modal from '@/components/common/Modal.vue'
import CustomPagination from '@/components/common/CustomPagination.vue'
import { api } from '@/lib/request'
import { useToast } from '@/composables/useToast'
import { formatDate } from '@/utils/common'
import ListState from './ListState.vue'
import MarketIcon from './MarketIcon.vue'
import { messageOf, useListRequest, useAppActions, type AppItem, type Page } from './management'

const reasons = {
  malware: '恶意行为或病毒',
  privacy: '隐私或越权访问',
  fraud: '欺诈或误导',
  offensive: '不当内容',
  copyright: '版权问题',
  other: '其他',
}
type Resolution = 'resolved' | 'dismissed'
interface Report {
  id: number
  appId: number
  app: AppItem | null
  reason: keyof typeof reasons
  details: string
  reporter?: { username: string }
  createdAt: string
  status: 'open' | Resolution
  resolutionNote?: string
  reviewedAt?: string
  reviewer?: { username: string }
}
const emit = defineEmits<{ changed: [] }>()
const { addToast } = useToast()
const { loading, error, load } = useListRequest()
const { busy, toggleListing } = useAppActions()
const choices = [
  { value: 'open', label: '待处理' },
  { value: 'resolved', label: '已处理' },
  { value: 'dismissed', label: '已驳回' },
]
const status = ref('open')
const result = ref<Page<Report>>({ items: [], total: 0, page: 1, totalPages: 0 })
const report = ref<Report | null>(null)
const resolution = ref<Resolution>('resolved')
const note = ref('')
const saving = ref(false)
const saveError = ref('')
function changePage(page = 1) {
  void load<Page<Report>>(
    `/api/market/admin/reports?status=${status.value}&page=${page}&limit=20`,
    (data) => {
      const last = Math.max(1, data.totalPages)
      if (page > last) return changePage(last)
      result.value = data
    },
  )
}
function refresh() {
  changePage(result.value.page)
}
function handle(item: Report, choice: Resolution) {
  resolution.value = choice
  note.value = saveError.value = ''
  report.value = item
}
async function unlist(app: AppItem) {
  if (await toggleListing(app)) refresh()
}
async function submit() {
  if (saving.value || !report.value || note.value.trim().length < 2) return
  saving.value = true
  try {
    await api.put(`/api/market/admin/reports/${report.value.id}`, {
      status: resolution.value,
      resolutionNote: note.value.trim(),
    })
    addToast('success', resolution.value === 'resolved' ? '举报已处理' : '举报已驳回')
    report.value = null
    refresh()
    emit('changed')
  } catch (e) {
    saveError.value = messageOf(e)
  } finally {
    saving.value = false
  }
}
onMounted(refresh)
defineExpose({ loading, refresh })
</script>
<template>
  <section aria-label="举报管理">
    <div class="admin-toolbar">
      <SettingChoices
        class="options"
        v-model="status"
        label="处理状态"
        :options="choices"
        @update:model-value="changePage()"
      />
    </div>
    <ListState
      :loading="loading"
      :error="error"
      :empty="!result.items.length"
      :icon="Flag"
      :title="status === 'open' ? '暂无待处理举报' : '暂无举报记录'"
      @retry="refresh"
    >
      <ul class="admin-rows">
        <li v-for="item in result.items" :key="item.id" class="admin-row report">
          <MarketIcon :app-id="item.appId" :icon="item.app?.icon" />
          <div class="body">
            <div class="heading">
              <strong>{{ item.app?.name || '应用 #' + item.appId }}</strong>
              <span class="admin-pill warning">{{ reasons[item.reason] }}</span>
              <span v-if="item.app && !item.app.isListed" class="admin-pill">已下架</span>
              <RouterLink v-if="item.app?.status === 'approved'" :to="`/market/${item.appId}`"
                >市场详情 <ExternalLink :size="13"
              /></RouterLink>
            </div>
            <p>{{ item.details }}</p>
            <div class="meta">
              {{ item.reporter?.username || '用户' }} ·
              {{ formatDate(item.createdAt, 'YYYY-MM-DD HH:mm') }}
            </div>
            <div v-if="item.status !== 'open'" class="record">
              <div class="meta">
                {{ item.status === 'resolved' ? '已处理' : '已驳回' }} ·
                {{ item.reviewer?.username || '管理员' }} ·
                {{ item.reviewedAt && formatDate(item.reviewedAt, 'YYYY-MM-DD HH:mm') }}
              </div>
              <p>{{ item.resolutionNote }}</p>
            </div>
          </div>
          <div v-if="item.status === 'open'" class="admin-actions">
            <button
              v-if="item.app?.status === 'approved' && item.app.isListed"
              type="button"
              class="admin-button quiet small danger"
              :disabled="busy"
              @click="unlist(item.app)"
            >
              下架应用
            </button>
            <button type="button" class="admin-button small" @click="handle(item, 'dismissed')">
              驳回举报
            </button>
            <button
              type="button"
              class="admin-button small primary"
              @click="handle(item, 'resolved')"
            >
              标记已处理
            </button>
          </div>
        </li>
      </ul>
    </ListState>
    <CustomPagination
      v-if="result.totalPages > 1 && !error"
      class="admin-pagination"
      aria-label="举报分页"
      :total="result.total"
      :current-page="result.page"
      :page-count="result.totalPages"
      :page-size="20"
      :disabled="loading"
      @update:current-page="changePage"
    />
    <Modal
      :open="!!report"
      :icon="Flag"
      :title="resolution === 'resolved' ? '处理举报' : '驳回举报'"
      :close-on-overlay="!saving"
      :show-close="!saving"
      @close="!saving && (report = null)"
    >
      <form
        v-if="report"
        id="review-report"
        class="admin-form"
        :inert="saving"
        @submit.prevent="submit"
      >
        <div class="record">
          <strong
            >{{ report.app?.name || '应用 #' + report.appId }} ·
            {{ reasons[report.reason] }}</strong
          >
          <p>{{ report.details }}</p>
        </div>
        <label class="admin-field">
          <span>处理说明 <small>举报人可见</small></span>
          <textarea
            v-model="note"
            class="admin-input"
            rows="4"
            maxlength="1000"
            placeholder="至少 2 个字符"
            autofocus
          ></textarea>
        </label>
        <p v-if="saveError" role="alert" class="admin-field-error">{{ saveError }}</p>
      </form>
      <template #footer>
        <button type="button" class="admin-button" :disabled="saving" @click="report = null">
          取消
        </button>
        <button
          type="submit"
          form="review-report"
          class="admin-button primary"
          :disabled="saving || note.trim().length < 2"
        >
          {{ resolution === 'resolved' ? '确认处理' : '确认驳回' }}
        </button>
      </template>
    </Modal>
  </section>
</template>
<style scoped>
.options :deep(button) {
  font-size: var(--font-size-control);
  min-height: 32px;
  padding-inline: 16px;
}
.report {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: start;
  gap: 12px;
  padding: 18px;
  border-top: 1px solid var(--border-light);
}
.body,
.record {
  display: grid;
  gap: 6px;
  overflow-wrap: anywhere;
  font-size: var(--font-size-body);
}
.heading,
.heading a {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.heading a {
  font-size: var(--font-size-small);
  color: var(--accent-text);
  text-decoration: none;
  gap: 4px;
}
.heading a:hover {
  text-decoration: underline;
}
p:not(.admin-field-error) {
  color: var(--text-secondary);
  white-space: pre-wrap;
}
.meta {
  font-size: var(--font-size-small);
  color: var(--text-muted);
}
.record {
  background: var(--bg-subtle);
  border-radius: var(--radius-sm);
  padding: 12px;
  margin-top: 4px;
}
.admin-actions {
  align-self: center;
  justify-content: flex-end;
  gap: 6px;
}
@container admin-page (max-width:760px) {
  .report {
    grid-template-columns: auto minmax(0, 1fr);
    gap: 10px;
    padding: 14px 12px;
  }
  .admin-actions {
    grid-column: 1/-1;
  }
  .admin-button.small {
    padding-inline: 6px;
  }
  .options {
    width: 100%;
  }
  .options :deep(button) {
    padding-inline: 2px;
    font-size: var(--font-size-small);
  }
}
</style>
