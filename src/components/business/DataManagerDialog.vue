<script setup lang="ts">
import { useTemplateRef } from 'vue'
import { Cloud, Database, Download, History } from '@lucide/vue'
import Modal from '@/components/common/Modal.vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import SettingsPanel from '@/components/common/SettingsPanel.vue'
import { backupScopes, scopeLabel } from '@/lib/data-backup'
import { useConfirm } from '@/composables/useConfirm'
import { useDataManager } from '@/composables/useDataManager'

const fileInput = useTemplateRef<HTMLInputElement>('fileInput')
const emit = defineEmits<{ close: []; sync: [] }>()
const {
  openDataManager, scope, importText, importStatus, importOk, busy, preview, recovery, recoveryReady,
  handleExport, handleImport, handleFileImport, handleReset, applyPreview, reviewPoint, createPoint,
} = useDataManager(useConfirm())
void openDataManager()
const date = (stamp: number) => new Date(stamp).toLocaleString('zh-CN')
</script>

<template>
  <Modal
    :open="true"
    title="数据管理"
    :icon="Database"
    :width="560"
    :show-close="!busy"
    @update:open="!busy && !$event && emit('close')"
  >
    <SettingsPanel>
      <section>
        <h3>本机备份</h3>
        <div class="data-actions">
          <CustomSelect v-model="scope" :options="[...backupScopes]" aria-label="备份范围" :disabled="busy" />
          <button class="vc-modal-action" :disabled="busy || !recoveryReady" @click="createPoint">
            <History :size="15" />创建恢复点
          </button>
          <button class="vc-modal-action primary" :disabled="busy" @click="handleExport">
            <Download :size="15" />导出备份
          </button>
        </div>
        <div v-if="recovery" class="data-actions point">
          <span>{{ scopeLabel(recovery.scope) }} · {{ date(recovery.createdAt) }}</span>
          <button class="vc-modal-action" :disabled="busy" @click="reviewPoint">预览恢复点</button>
        </div>
      </section>
      <section>
        <h3>导入数据</h3>
        <textarea
          v-model="importText"
          class="import-text"
          aria-label="导入 JSON 数据"
          placeholder="粘贴 JSON 数据"
          :disabled="busy"
          rows="3"
        ></textarea>
        <div class="data-actions">
          <input ref="fileInput" type="file" accept="application/json,.json" hidden @change="handleFileImport" />
          <button class="vc-modal-action" :disabled="busy" @click="fileInput?.click()">选择备份文件</button>
          <button class="vc-modal-action" :disabled="busy || !importText.trim()" @click="handleImport">预览导入</button>
        </div>
        <div v-if="preview" class="preview">
          <strong>{{ preview.restore ? '恢复点' : '导入预览' }} · {{ scopeLabel(preview.backup.scope) }}</strong>
          <small>{{ date(preview.backup.createdAt) }}</small>
          <p v-if="preview.backup.skipped?.length" class="import-status" role="status">
            {{ preview.backup.skipped.length }} 项游戏数据损坏，将保留本机对应数据
          </p>
          <table>
            <thead><tr><th>分类</th><th>本机条目</th><th>恢复后</th></tr></thead>
            <tbody>
              <tr v-for="row in preview.rows" :key="row.label">
                <td>{{ row.label }}</td><td>{{ row.local }}</td><td>{{ row.incoming }}</td>
              </tr>
            </tbody>
          </table>
          <div class="data-actions">
            <button class="vc-modal-action" :disabled="busy" @click="preview = null">取消</button>
            <button class="vc-modal-action primary" :disabled="busy" @click="applyPreview">
              {{ preview.restore ? '恢复此版本' : '确认导入' }}
            </button>
          </div>
        </div>
      </section>
      <section class="data-actions">
        <button class="vc-modal-action" :disabled="busy" @click="$emit('sync')"><Cloud :size="16" />云同步</button>
        <button class="vc-modal-action danger" :disabled="busy" @click="handleReset">重置本机数据</button>
      </section>
    </SettingsPanel>
    <p v-if="importStatus" class="import-status" :class="{ success: importOk }" role="status">
      {{ importStatus }}
    </p>
  </Modal>
</template>

<style scoped>
.data-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-block: 8px;
  font-size: var(--font-size-meta);
  color: var(--text-secondary);
}
.data-actions .custom-select { flex: 1 1 155px; }
.vc-modal-action { display: inline-flex; align-items: center; justify-content: center; gap: 6px; }
.point, .preview { border-radius: 10px; padding: 12px; background: var(--bg-subtle); }
.preview small { display: block; color: var(--text-muted); font-size: var(--font-size-meta); }
.preview .data-actions { padding-bottom: 0; }
table { width: 100%; margin-block: 8px; font-variant-numeric: tabular-nums; border-collapse: collapse; }
th, td { padding-block: 5px; text-align: right; border-bottom: 1px solid var(--border-light); }
th { font-size: var(--font-size-meta); color: var(--text-muted); }
th:first-child, td:first-child { text-align: left; }
.import-text {
  width: 100%;
  box-sizing: border-box;
  display: block;
  margin-top: 8px;
  padding: 0.65rem;
  resize: vertical;
  border: 1px solid var(--border-color);
  border-radius: 8px;
  outline: none;
  background: var(--bg-card);
  color: var(--text-primary);
  font-family: Monaco, Menlo, monospace;
  font-size: var(--font-size-control);
}
.import-text:focus { border-color: var(--accent); }
.import-status { margin: 8px 0 0; color: var(--danger-text); font-size: var(--font-size-body); }
.import-status.success { color: var(--success-text); }
@media (max-width: 480px) {
  .data-actions .custom-select { flex-basis: 100%; }
  .data-actions button { flex: 1; }
}
</style>
