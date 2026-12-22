<script setup lang="ts">
import AppIcon from '@/components/business/AppIcon.vue'
/**
 * 全局唯一的「安装 / 更新权限确认」弹窗。
 *
 * 数据源是 market store 的 `pendingPermissionConsent` —— 权限闸门写在 store 里
 * （见 ensureConsent），所以**任何入口**（市场列表、详情页、工作区模板恢复、
 * 跨设备同步）触发安装 / 更新都会走到这里，不存在漏掉弹窗的入口。
 *
 * 本组件渲染请求并把用户的选择交给 store。
 */
import { computed, ref } from 'vue'
import { useMarketStore } from '@/stores/market'
import { permissionDetails } from '@/lib/sandbox-permissions'
import Modal from '@/components/common/Modal.vue'
import { useToast } from '@/composables/useToast'

const market = useMarketStore()
const { addToast } = useToast()
const savingDecision = ref(false)

const consent = computed(() => market.pendingPermissionConsent)
const open = computed(() => consent.value !== null)
const isUpdate = computed(() => consent.value?.action === 'update')
const capabilityDetails = computed(() => permissionDetails(consent.value?.capabilities ?? []))

function approve() {
  if (!savingDecision.value) market.resolvePermissionConsent(true)
}

function reject() {
  if (!savingDecision.value) market.resolvePermissionConsent(false)
}

async function decline() {
  if (savingDecision.value) return
  if (isUpdate.value) {
    reject()
    return
  }
  savingDecision.value = true
  try {
    await market.declinePermissionInstall()
  } catch {
    addToast('error', '暂时无法同步不安装的选择，请重试')
  } finally {
    savingDecision.value = false
  }
}
</script>

<template>
  <Modal
    :open="open"
    :title="isUpdate ? '确认更新权限' : '确认安装权限'"
    width="min(520px, 94vw)"
    :show-close="!savingDecision"
    :close-on-overlay="!savingDecision"
    @close="reject"
  >
    <div v-if="consent" class="permission-dialog">
      <div class="permission-lead">
        <AppIcon :app-key="`market:${consent.appId}`" :icon="consent.icon" :size="44" />
        <strong>{{ consent.appName }}</strong>
        <span v-if="consent.version">v{{ consent.version }}</span>
      </div>
      <dl class="permission-list">
        <template v-for="item in capabilityDetails" :key="item.key">
          <dt>
            {{ item.label }} <small v-if="consent.addedCapabilities.includes(item.key)">新增</small>
          </dt>
          <dd>{{ item.description }}</dd>
        </template>
        <dt>联网权限</dt>
        <dd v-if="consent.network.length">
          <div v-for="domain in consent.network" :key="domain">
            {{ domain }} <small v-if="consent.addedNetwork.includes(domain)">新增</small>
          </div>
        </dd>
        <dd v-else>不允许联网</dd>
        <dt>本地数据</dt>
        <dd>仅能访问该应用的隔离存储</dd>
      </dl>
      <div class="dialog-actions">
        <button type="button" class="decline-btn" :disabled="savingDecision" @click="decline">
          {{ savingDecision ? '保存中…' : isUpdate ? '取消更新' : '不安装' }}
        </button>
        <button type="button" class="confirm-btn" :disabled="savingDecision" @click="approve">
          {{ isUpdate ? '确认更新' : '确认安装' }}
        </button>
      </div>
    </div>
  </Modal>
</template>

<style scoped>
.permission-lead {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0 0 0.75rem;
  color: var(--text-primary);
}

.permission-lead span,
.permission-list dd {
  color: var(--text-secondary);
}
.permission-lead,
.permission-list {
  overflow-wrap: anywhere;
}
.permission-list {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 12px 20px;
  line-height: 1.6;
  font-size: var(--font-size-body);
  padding: 16px 0;
  border-block: 1px solid var(--border-light);
}
.permission-list small {
  display: inline-block;
  font-size: var(--font-size-meta);
  font-weight: 600;
  color: var(--warning-text);
  background: var(--warning-bg);
  padding: 0 5px;
  border-radius: 5px;
}
.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.6rem;
  margin-top: 1.1rem;
}

.dialog-actions > button {
  padding: 0.55rem 1rem;
  border: 1px solid var(--border-light);
  border-radius: 8px;
  background: var(--bg-card);
  color: var(--text-secondary);
  font-size: var(--font-size-body);
  cursor: pointer;
}

.decline-btn:not(:disabled):hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}

.dialog-actions .confirm-btn {
  border-color: transparent;
  background: var(--gradient-primary);
  color: var(--accent-contrast);
  font-weight: 600;
}

.dialog-actions .confirm-btn:not(:disabled):hover {
  background: var(--accent-strong);
}

.dialog-actions > button:disabled {
  cursor: wait;
  opacity: 0.6;
}
</style>
