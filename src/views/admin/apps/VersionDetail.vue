<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { Check, Download, X } from '@lucide/vue'
import Drawer from '@/components/common/Drawer.vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import { api } from '@/lib/request'
import { useToast } from '@/composables/useToast'
import { formatDate, formatFileSize } from '@/utils/common'
import { permissionLabels } from '@/lib/sandbox-permissions'
import MarketIcon from './MarketIcon.vue'
import {
  type Version,
  messageOf,
  permissionChanges,
  useAppActions,
  useListRequest,
} from './management'

const props = defineProps<{ version: Version | null }>()
const emit = defineEmits<{ close: []; completed: [] }>()
const { load, loading, error } = useListRequest()
const { busy, download } = useAppActions()
const { addToast } = useToast()
const detail = ref<Version | null>(null)
const saving = ref(false)
const showReject = ref(false)
const category = ref('functionality')
const comment = ref('')
const textarea = ref<HTMLTextAreaElement>()
const saveError = ref('')
const options = [
  { value: 'functionality', label: '功能问题' },
  { value: 'security', label: '安全或权限问题' },
  { value: 'metadata', label: '描述或素材问题' },
  { value: 'compatibility', label: '兼容性问题' },
  { value: 'other', label: '其他问题' },
]
const actions = {
  submitted: '提交审核',
  approved: '审核通过',
  rejected: '审核拒绝',
  withdrawn: '撤回',
  resubmitted: '重新提交',
}
const pending = computed(() => detail.value?.reviewStatus === 'pending')
const groups = computed(() => {
  const row = detail.value
  if (!row) return []
  const diff = permissionChanges(row)
  return [
    { label: '应用权限', values: permissionLabels(row.permissions), changes: diff.permissions },
    { label: '联网域名', values: row.allowNetwork, changes: diff.network },
  ]
})
function refresh() {
  const item = props.version
  if (!item) return
  detail.value = null
  showReject.value = false
  saveError.value = comment.value = ''
  category.value = 'functionality'
  void load<Version>(`/api/market/admin/apps/${item.appId}/versions/${item.id}`, (data) => {
    detail.value = data
  })
}
watch(() => props.version, refresh)
async function reject() {
  showReject.value = true
  await nextTick()
  textarea.value?.focus()
}
async function submit() {
  const row = detail.value
  const reject = showReject.value
  if (saving.value || !row || !pending.value || (reject && comment.value.trim().length < 2)) return
  saving.value = true
  saveError.value = ''
  try {
    await api.post(
      `/api/market/apps/${row.appId}/versions/${row.id}/${reject ? 'reject' : 'approve'}`,
      {
        submissionCount: row.submissionCount,
        ...(reject ? { category: category.value, message: comment.value.trim() } : {}),
      },
    )
    addToast('success', reject ? '已拒绝并发送审核意见' : `版本 v${row.version} 已通过审核`)
    emit('completed')
  } catch (e) {
    saveError.value = messageOf(e)
  } finally {
    saving.value = false
  }
}
function cancelRejection() {
  showReject.value = false
  saveError.value = ''
}
</script>

<template>
  <Drawer
    :open="!!version"
    side="right"
    :width="540"
    :title="version?.reviewStatus === 'pending' ? '版本审核' : '版本详情'"
    :close-on-overlay="!saving"
    :show-close="!saving"
    @close="!saving && emit('close')"
  >
    <div v-if="error" class="admin-inline-state error" role="alert">
      {{ error }}<button class="admin-button small" type="button" @click="refresh">重试</button>
    </div>
    <div v-else-if="loading" class="admin-inline-state" role="status">加载中…</div>
    <div v-else-if="detail" class="detail">
      <div class="admin-identity">
        <MarketIcon :app-id="detail.appId" :icon="detail.app.icon" />
        <div class="admin-identity-copy">
          <strong>{{ detail.app.name }}</strong>
          <small>{{ detail.app.author }} · {{ detail.app.category || '未分类' }}</small>
        </div>
      </div>
      <section>
        <h3>
          <template v-if="pending && detail.app.status === 'approved'"
            >v{{ detail.app.version }} → </template
          >v{{ detail.version }}
          <span class="meta"
            >{{ formatFileSize(detail.size) }} · 第 {{ detail.submissionCount }} 次提交</span
          >
        </h3>
        <p>{{ detail.releaseNotes || '未填写更新说明' }}</p>
      </section>
      <section v-for="group in groups" :key="group.label">
        <h3>{{ group.label }}</h3>
        <div class="tags">
          <template v-if="pending">
            <span v-for="v in group.changes.added" :key="v" class="admin-pill warning"
              >新增 {{ v }}</span
            >
            <span v-for="v in group.changes.removed" :key="v" class="admin-pill success"
              >移除 {{ v }}</span
            >
            <span v-for="v in group.changes.kept" :key="v" class="admin-pill">{{ v }}</span>
          </template>
          <template v-else>
            <span v-for="v in group.values" :key="v" class="admin-pill">{{ v }}</span>
          </template>
          <span
            v-if="!group.values.length && (!pending || !group.changes.removed.length)"
            class="meta"
            >无</span
          >
        </div>
      </section>
      <section v-if="detail.app.description || detail.app.readme || detail.app.screenshots?.length">
        <h3>应用资料</h3>
        <p v-if="detail.app.description">{{ detail.app.description }}</p>
        <div v-if="detail.app.screenshots?.length" class="shots">
          <a
            v-for="(src, i) in detail.app.screenshots"
            :key="src"
            :href="src"
            target="_blank"
            rel="noopener noreferrer"
          >
            <img :src="src" :alt="`截图 ${i + 1}`" referrerpolicy="no-referrer" />
          </a>
        </div>
        <p v-if="detail.app.readme" class="readme">{{ detail.app.readme }}</p>
      </section>
      <section v-if="detail.reviews?.length">
        <h3>审核记录</h3>
        <div v-for="event in detail.reviews" :key="event.id" class="event">
          <strong>{{ actions[event.action] }}</strong>
          <span class="meta"
            ><template v-if="event.category"
              >{{ options.find((o) => o.value === event.category)?.label }} ·
            </template>
            {{ formatDate(event.createdAt, 'YYYY-MM-DD HH:mm') }}</span
          >
          <p v-if="event.message">{{ event.message }}</p>
        </div>
      </section>
      <div v-if="showReject" class="admin-form rejection" :inert="saving">
        <div class="admin-field">
          <span>问题类型</span>
          <CustomSelect v-model="category" :options="options" aria-label="问题类型" block />
        </div>
        <label class="admin-field"
          ><span>审核意见 <small>开发者可见</small></span>
          <textarea
            ref="textarea"
            class="admin-input"
            v-model="comment"
            rows="4"
            maxlength="1000"
            placeholder="至少 2 个字符"
          ></textarea>
        </label>
      </div>
    </div>
    <template #footer>
      <div v-if="detail" class="footer">
        <p v-if="saveError" role="alert" class="admin-field-error">{{ saveError }}</p>
        <button
          class="admin-button small quiet download"
          type="button"
          :disabled="busy || saving"
          @click="download(detail.appId, detail.id)"
        >
          <Download :size="15" />{{ busy ? '下载中…' : '下载 JS' }}
        </button>
        <template v-if="pending">
          <template v-if="showReject">
            <button
              type="button"
              class="admin-button small"
              :disabled="saving"
              @click="cancelRejection"
            >
              取消
            </button>
            <button
              type="button"
              class="admin-button small danger"
              :disabled="saving || comment.trim().length < 2"
              @click="submit"
            >
              确认拒绝
            </button>
          </template>
          <template v-else>
            <button
              type="button"
              class="admin-button small danger"
              :disabled="saving"
              @click="reject"
            >
              <X :size="14" />拒绝
            </button>
            <button
              type="button"
              class="admin-button small primary"
              :disabled="saving"
              @click="submit"
            >
              <Check :size="14" />通过审核
            </button>
          </template>
        </template>
      </div>
    </template>
  </Drawer>
</template>
<style scoped>
.detail {
  display: grid;
  gap: 16px;
  font-size: var(--font-size-body);
  overflow-wrap: anywhere;
  padding: 4px;
}
section,
.rejection {
  display: grid;
  gap: 9px;
  border-top: 1px solid var(--border-light);
  padding-top: 15px;
}
h3 {
  font-size: var(--font-size-body);
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 5px;
}
.meta {
  font-size: var(--font-size-small);
  color: var(--text-muted);
  font-weight: 400;
}
.tags,
.footer,
.event {
  display: flex;
  gap: 7px;
  flex-wrap: wrap;
  align-items: center;
}
.tags span {
  white-space: normal;
  max-width: 100%;
}
.event {
  font-size: var(--font-size-small);
}
p {
  white-space: pre-wrap;
  line-height: 1.65;
  color: var(--text-secondary);
}
.event p,
.admin-field-error {
  width: 100%;
}
.readme {
  max-height: 240px;
  overflow: auto;
  border-radius: var(--radius-sm);
  background: var(--bg-subtle);
  padding: 12px;
}
.shots {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}
.shots img {
  width: 100%;
  height: 88px;
  object-fit: cover;
  border-radius: var(--radius-sm);
}
.footer {
  width: 100%;
  justify-content: flex-end;
}
.download {
  margin-right: auto;
}
@media (max-width: 400px) {
  .footer button {
    padding-inline: 5px;
  }
}
</style>
