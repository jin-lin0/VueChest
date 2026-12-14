<script setup lang="ts">
import { useTemplateRef } from 'vue'
import { Database } from '@lucide/vue'
import Modal from '@/components/common/Modal.vue'
import SettingsPanel from '@/components/common/SettingsPanel.vue'
import type { useDataManager } from '@/composables/useDataManager'

const fileInput = useTemplateRef<HTMLInputElement>('fileInput')
const props = defineProps<{ manager: ReturnType<typeof useDataManager> }>()
const {
  showDataManager,
  importText,
  importStatus,
  importOk,
  busy: dataBusy,
  handleExport,
  handleImport,
  handleFileImport,
  handleReset,
} = props.manager
</script>

<template>
  <Modal
    v-model:open="showDataManager"
    title="数据管理"
    :icon="Database"
    :width="520"
    :style="{
      '--vc-modal-z': '2000',
    }"
  >
    <SettingsPanel>
      <section>
        <h3>导出数据</h3>
        <div class="data-actions">
          <button type="button" class="vc-modal-action" @click="handleExport">导出全部数据</button>
        </div>
      </section>
      <section>
        <h3>导入数据</h3>
        <textarea
          v-model="importText"
          class="import-text"
          aria-label="导入 JSON 数据"
          placeholder="粘贴 JSON 数据"
          rows="5"
        ></textarea>
        <div class="data-actions">
          <input ref="fileInput" type="file" accept=".json" hidden @change="handleFileImport" />
          <button
            type="button"
            class="vc-modal-action"
            :disabled="dataBusy"
            @click="fileInput?.click()"
          >
            选择文件导入
          </button>
          <button
            type="button"
            class="vc-modal-action primary"
            :disabled="dataBusy || !importText.trim()"
            @click="handleImport"
          >
            导入数据
          </button>
        </div>
      </section>
      <section>
        <h3>重置应用</h3>
        <div class="data-actions">
          <span>清空所有本地数据，此操作不可恢复。</span>
          <button
            type="button"
            class="vc-modal-action danger"
            :disabled="dataBusy"
            @click="handleReset"
          >
            重置应用
          </button>
        </div>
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
  padding-block: 12px;
  font-size: var(--font-size-small);
  color: var(--text-secondary);
}

.import-text {
  width: 100%;
  display: block;
  margin-top: 12px;
  padding: 0.8rem;
  resize: vertical;
  border: 1px solid var(--border-color);
  border-radius: 8px;
  outline: none;
  background: var(--bg-card);
  color: var(--text-primary);
  font-family: Monaco, Menlo, monospace;
  font-size: var(--font-size-body);
  transition: border-color 0.2s ease;
}

.import-text:focus {
  border-color: var(--accent);
}

.import-status {
  margin: 0.8rem 0 0;
  color: var(--danger-text);
  font-size: var(--font-size-body);
}

.import-status.success {
  color: var(--success-text);
}
</style>
