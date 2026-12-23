<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Bell, CheckCheck, MailCheck, RefreshCw, Trash2 } from '@lucide/vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Skeleton from '@/components/common/Skeleton.vue'
import PlatformPage from '@/components/business/PlatformPage.vue'
import NotificationIcon from '@/components/business/NotificationIcon.vue'
import { useNotificationStore } from '@/stores/notifications'
import { useToast } from '@/composables/useToast'
import { useConfirm } from '@/composables/useConfirm'
import {
  describeNotificationType,
  formatAbsoluteTime,
  formatRelativeTime,
  isSafeInternalLink,
  resolveNotificationLink,
  type AppNotification,
} from '@/lib/notification-format'

defineOptions({ name: 'NotificationsView' })
const router = useRouter()
const store = useNotificationStore()
const { addToast } = useToast()
const { confirm } = useConfirm()
const categories = [
  { key: 'all', label: '全部' },
  { key: 'review', label: '应用审核' },
  { key: 'comment', label: '评论回复' },
  { key: 'report', label: '举报处理' },
] as const
const writing = ref(false)
const busy = computed(() => writing.value || store.isLoading || store.isLoadingMore)
const visibleUnread = computed(() =>
  store.items.filter((item) => !item.read).map((item) => item.id),
)
async function mark(ids?: number[]) {
  if (writing.value) return
  writing.value = true
  try {
    if (ids) {
      if ((await store.markRead(ids)) === false) addToast('error', '标记已读失败')
    } else {
      const result = await store.markAllRead()
      addToast(result.ok ? 'success' : 'error', result.message)
    }
  } finally {
    writing.value = false
  }
}
async function open(item: AppNotification) {
  if (!item.read) await mark([item.id])
  const link = resolveNotificationLink(item)
  if (isSafeInternalLink(link)) void router.push(link)
}
async function remove(item: AppNotification) {
  if (!(await confirm('确定删除这条通知吗？'))) return
  writing.value = true
  try {
    const result = await store.remove(item.id)
    addToast(result.ok ? 'success' : 'error', result.message)
  } finally {
    writing.value = false
  }
}
onMounted(() => void store.load())
onBeforeUnmount(() => store.leaveInbox())
</script>

<template>
  <PlatformPage title="通知中心" narrow>
    <nav class="pf-tabs" aria-label="通知分类">
      <button
        v-for="cat in categories"
        :key="cat.key"
        :aria-pressed="store.category === cat.key"
        :disabled="writing"
        @click="store.setFilters(cat.key, store.unreadOnly)"
      >
        {{ cat.label }}
      </button>
    </nav>
    <div class="pf-bar toolbar">
      <div class="pf-inline">
        <label class="pf-inline"
          ><input
            type="checkbox"
            :checked="store.unreadOnly"
            :disabled="writing"
            @change="store.setUnreadOnly(!store.unreadOnly)"
          />只看未读</label
        >
        <span v-if="store.isInitialized" class="pf-meta">{{ store.pagination.total }} 条</span>
      </div>
      <div class="pf-inline">
        <button class="pf-icon" aria-label="刷新通知" :disabled="busy" @click="store.load()">
          <RefreshCw :size="16" />
        </button>
        <button
          v-if="store.category === 'all'"
          class="pf-btn"
          :disabled="busy || !store.hasUnread"
          @click="mark()"
        >
          <CheckCheck :size="16" />全部已读{{
            store.hasUnread ? ' (' + store.unreadCount + ')' : ''
          }}
        </button>
        <button
          v-else
          class="pf-btn"
          :disabled="busy || !visibleUnread.length"
          @click="mark(visibleUnread)"
        >
          <CheckCheck :size="16" />本页已读
        </button>
      </div>
    </div>
    <div class="pf-card inbox">
      <div v-if="store.loadError" class="pf-bar pf-pad pf-error" role="alert">
        {{ store.loadError }}<button class="pf-link" @click="store.load()">重试</button>
      </div>
      <div v-if="store.isLoading && !store.isInitialized" class="pf-stack pf-pad">
        <Skeleton v-for="i in 4" :key="i" height="72" />
      </div>
      <EmptyState
        v-else-if="!store.items.length && !store.loadError"
        :icon="Bell"
        :title="store.unreadOnly ? '没有未读通知' : '暂无通知'"
      >
        <button v-if="store.unreadOnly" class="pf-link" @click="store.setUnreadOnly(false)">
          显示已读通知
        </button>
      </EmptyState>
      <ul v-else>
        <li v-for="item in store.items" :key="item.id" :class="{ unread: !item.read }">
          <button class="notice" :disabled="writing" @click="open(item)">
            <NotificationIcon :type="item.type" />
            <span class="pf-copy">
              <span class="pf-inline pf-meta"
                ><i v-if="!item.read" aria-label="未读" />{{
                  describeNotificationType(item.type).label
                }}<time :title="formatAbsoluteTime(item.createdAt)">{{
                  formatRelativeTime(item.createdAt)
                }}</time></span
              >
              <strong>{{ item.title }}</strong>
              <span v-if="item.body" class="body">{{ item.body }}</span>
            </span>
          </button>
          <div class="pf-inline actions">
            <button
              v-if="!item.read"
              class="pf-icon"
              aria-label="标为已读"
              title="标为已读"
              :disabled="busy"
              @click="mark([item.id])"
            >
              <MailCheck :size="17" />
            </button>
            <button
              class="pf-icon"
              aria-label="删除该通知"
              title="删除"
              :disabled="busy"
              @click="remove(item)"
            >
              <Trash2 :size="16" />
            </button>
          </div>
        </li>
      </ul>
      <button
        v-if="store.pagination.hasMore && store.items.length"
        class="pf-link more"
        :disabled="busy"
        @click="store.loadMore()"
      >
        {{ store.isLoadingMore ? '加载中…' : '加载更多' }}
      </button>
    </div>
  </PlatformPage>
</template>
<style scoped>
.toolbar {
  margin-bottom: 14px;
}
label,
input {
  cursor: pointer;
  accent-color: var(--accent-text);
}
input {
  width: 16px;
  height: 16px;
}
.toolbar .pf-meta {
  margin-left: 6px;
}
.inbox {
  overflow: hidden;
}
li,
.notice {
  display: flex;
  align-items: flex-start;
}
li {
  padding-right: 16px;
}
li + li,
.more {
  border-top: 1px solid var(--border-light);
}
li.unread {
  background: rgba(var(--accent-rgb), 0.035);
}
li:hover {
  background: var(--bg-hover);
}
.notice {
  min-width: 0;
  flex: 1;
  padding: 20px 22px;
  gap: 15px;
  text-align: left;
  background: none;
  border: 0;
  color: inherit;
  cursor: pointer;
  font: inherit;
}
.notice:focus-visible {
  outline-offset: -3px;
}
i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--accent);
}
.notice strong {
  display: block;
  font-size: var(--font-size-title);
  font-weight: 550;
  margin: 3px 0;
}
.unread strong {
  font-weight: 650;
}
.body {
  color: var(--text-secondary);
  white-space: pre-wrap;
}
.actions {
  padding-top: 16px;
  gap: 2px;
}
.actions button:hover {
  color: var(--accent-text);
  background: var(--bg-card);
}
.actions button:last-child:hover {
  color: var(--danger-text);
}
.more {
  width: 100%;
  height: 50px;
  border-radius: 0;
}
@media (max-width: 600px) {
  .pf-tabs {
    justify-content: space-between;
    gap: 4px;
  }
  .notice {
    padding: 14px 6px 14px 12px;
    gap: 9px;
  }
  .actions {
    padding-top: 8px;
    flex-direction: column;
  }
  li {
    padding-right: 5px;
  }
  .toolbar .pf-meta {
    display: none;
  }
  .toolbar .pf-btn {
    padding: 6px 8px;
    font-size: var(--font-size-small);
  }
  .notice :deep(.notice-symbol) {
    width: 32px;
    height: 32px;
  }
}
</style>
