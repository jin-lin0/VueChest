<script setup lang="ts">
import { ref, useId, watch } from 'vue'
import { Pencil } from '@lucide/vue'
import Modal from '@/components/common/Modal.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import SettingChoices from '@/components/common/SettingChoices.vue'
import Skeleton from '@/components/common/Skeleton.vue'
import AppScreenshots from '@/views/market/AppScreenshots.vue'
import { api } from '@/lib/request'
import { useToast } from '@/composables/useToast'
import MarketIcon from './MarketIcon.vue'
import { messageOf, useListRequest, type AppItem } from './management'

const props = defineProps<{ app: AppItem | null }>()
const emit = defineEmits<{ close: []; saved: [] }>()
const { addToast } = useToast()
const { load, loading, error } = useListRequest()
const formId = useId()
const section = ref('basic')
const sections = [
  { value: 'basic', label: '基本信息' },
  { value: 'details', label: '说明与截图' },
]
const form = ref({
  name: '',
  icon: '',
  description: '',
  category: '',
  isOfficial: false,
  readme: '',
  screenshots: [] as string[],
})
const saving = ref(false)
const uploading = ref(false)
const validation = ref('')

function fetchProfile() {
  const app = props.app
  if (!app) return
  section.value = 'basic'
  validation.value = ''
  void load<AppItem>(`/api/market/apps/${app.id}`, (item) => {
    form.value = {
      name: item.name,
      icon: item.icon,
      description: item.description || '',
      category: item.category || '',
      isOfficial: !!item.isOfficial,
      readme: item.readme || '',
      screenshots: item.screenshots || [],
    }
  })
}
watch(() => props.app, fetchProfile, { immediate: true })
function close() {
  if (!saving.value && !uploading.value) emit('close')
}
async function save() {
  if (!props.app || saving.value || loading.value || uploading.value || error.value) return
  const name = form.value.name.trim(),
    icon = form.value.icon.trim()
  if (!name || !icon) {
    section.value = 'basic'
    validation.value = '名称和图标不能为空'
    return
  }
  saving.value = true
  try {
    await api.put(`/api/market/apps/${props.app.id}`, { ...form.value, name, icon })
    addToast('success', '应用资料已更新')
    emit('saved')
  } catch (e) {
    validation.value = messageOf(e)
  } finally {
    saving.value = false
  }
}
</script>
<template>
  <Modal
    :open="!!app"
    class="admin-modal"
    :width="560"
    title="编辑应用"
    :icon="Pencil"
    :close-on-overlay="!saving && !uploading"
    :show-close="!saving && !uploading"
    @close="close"
  >
    <div v-if="error" class="admin-inline-state error" role="alert">
      {{ error
      }}<button class="admin-button small" type="button" @click="fetchProfile">重试</button>
    </div>
    <div v-else-if="loading" class="admin-form" role="status" aria-label="正在加载应用资料">
      <Skeleton v-for="n in 4" :key="n" :height="48" />
    </div>
    <form
      v-else
      :id="formId"
      class="admin-form"
      :inert="saving"
      novalidate
      @input="validation = ''"
      @submit.prevent="save"
    >
      <SettingChoices class="sections" v-model="section" label="编辑内容" :options="sections" />
      <div v-show="section === 'basic'" class="admin-form">
        <label class="admin-field">
          <span>应用名称</span>
          <input v-model="form.name" class="admin-input" required maxlength="100" />
        </label>
        <div class="admin-form-grid">
          <label class="admin-field">
            <span>图标</span>
            <span class="icon-field">
              <MarketIcon :app-id="app?.id" :icon="form.icon.trim()" />
              <input
                v-model="form.icon"
                class="admin-input"
                placeholder="Emoji 或图标 URL"
                required
                maxlength="50"
              />
            </span>
          </label>
          <label class="admin-field">
            <span>分类</span>
            <input v-model="form.category" class="admin-input" maxlength="50" />
          </label>
        </div>
        <label class="admin-field"
          ><span>描述</span
          ><textarea v-model="form.description" class="admin-input" rows="3"></textarea>
        </label>
        <SettingRow v-model="form.isOfficial" label="官方应用" />
      </div>
      <div v-show="section === 'details'" class="admin-form">
        <label class="admin-field"
          ><span>应用说明 <small>Markdown</small></span
          ><textarea v-model="form.readme" class="admin-input" rows="9"></textarea>
        </label>
        <div class="admin-field">
          <span
            >应用截图 <small>{{ form.screenshots.length }} / 3</small></span
          >
          <AppScreenshots v-model="form.screenshots" v-model:busy="uploading" />
        </div>
      </div>
      <p v-if="validation" class="admin-field-error" role="alert">{{ validation }}</p>
    </form>
    <template #footer>
      <button type="button" class="admin-button" :disabled="saving || uploading" @click="close">
        取消
      </button>
      <button
        type="submit"
        class="admin-button save"
        :form="formId"
        :disabled="loading || saving || uploading || !!error"
      >
        {{ saving ? '保存中…' : '保存修改' }}
      </button>
    </template>
  </Modal>
</template>
<style scoped>
.sections :deep(button) {
  min-height: 32px;
  font-size: var(--font-size-control);
}
.icon-field {
  display: flex;
  min-width: 0;
  gap: 8px;
}
.icon-field .market-icon {
  height: 38px;
  width: 38px;
}
textarea {
  line-height: 1.55;
}
.save,
.save:hover:not(:disabled) {
  background: var(--gradient-primary);
  border-color: transparent;
  color: var(--accent-contrast);
}
</style>
