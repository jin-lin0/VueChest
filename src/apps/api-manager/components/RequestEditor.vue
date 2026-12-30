<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronDown } from '@lucide/vue'
import Popover from '@/components/common/Popover.vue'
import QueryEditor from './QueryEditor.vue'
import { hasParameter, queryFields } from '../request-address'
import CustomSelect from '@/components/common/CustomSelect.vue'
import RequestBodyEditor from './RequestBodyEditor.vue'
import type { ApiItem } from '../defaults'
import type { AuthDraft, RequestTab } from '../types'
import type { RequestHeader, AssertionRule } from '../request-utils'
import type { ExtractionRule } from '../collection-runner'
import {
  canSendBody,
  type RequestBodyMode,
  type RequestFormField,
  type RequestFiles,
} from '../request-body'
import { createRequestHeader as createHeader } from '../saved-request'
import { assertionTypeOptions, requestAuthOptions, apiKeyLocationOptions } from '../editor-options'
const props = defineProps<{
  selectedApi: ApiItem
  validationMessage: string | null
  canExtract: boolean
}>()
const emit = defineEmits<{
  removeAssertion: [id: string]
  updateAddress: [url: string]
  extract: []
}>()
const paramCount = computed(
  () =>
    props.selectedApi.params.length +
    queryFields(props.selectedApi.url).filter(
      (row) =>
        !props.selectedApi.params.some((param) => hasParameter(row.original ?? '', param.name)),
    ).length,
)
const canHaveBody = computed(() => canSendBody(props.selectedApi.method))
const paramValues = defineModel<Record<string, string>>('paramValues', { required: true })
const requestHeaders = defineModel<RequestHeader[]>('requestHeaders', { required: true })
const requestBody = defineModel<string>('requestBody', { required: true })
const requestBodyMode = defineModel<RequestBodyMode>('requestBodyMode', { required: true })
const requestFormFields = defineModel<RequestFormField[]>('requestFormFields', { required: true })
const requestFiles = defineModel<RequestFiles>('requestFiles', { required: true })
const requestTab = defineModel<RequestTab>('requestTab', { required: true })
const advancedOpen = ref(false)
const advancedTrigger = ref<HTMLButtonElement>()
const advancedTabs = [
  { value: 'tests', label: '断言' },
  { value: 'extract', label: '提取' },
  { value: 'policy', label: '超时与重试' },
] as const
const advancedTab = computed(() => advancedTabs.find((tab) => tab.value === requestTab.value))
function selectAdvanced(value: RequestTab) {
  requestTab.value = value
  advancedOpen.value = false
  advancedTrigger.value?.focus({ preventScroll: true })
}
const assertions = defineModel<AssertionRule[]>('assertions', { required: true })
const authDraft = defineModel<AuthDraft>('authDraft', { required: true })
const extractionRules = defineModel<ExtractionRule[]>('extractionRules', { required: true })
const retryCount = defineModel<number>('retryCount', { required: true })
const requestTimeoutMs = defineModel<number>('requestTimeoutMs', { required: true })

function addRequestHeader() {
  requestHeaders.value.push(createHeader())
}

function removeRequestHeader(id: string) {
  requestHeaders.value = requestHeaders.value.filter((header) => header.id !== id)
}

function addAssertion() {
  assertions.value.push({
    id: crypto.randomUUID(),
    type: 'body-includes',
    expected: '',
    enabled: true,
  })
}

function removeAssertion(id: string) {
  assertions.value = assertions.value.filter((item) => item.id !== id)
  emit('removeAssertion', id)
}

function addExtractionRule() {
  extractionRules.value.push({
    id: crypto.randomUUID(),
    path: '',
    variable: '',
    enabled: true,
  })
}

function removeExtractionRule(id: string) {
  extractionRules.value = extractionRules.value.filter((item) => item.id !== id)
}
</script>

<template>
  <section class="runner-card request-card" aria-label="请求配置">
    <div class="runner-tabs" role="group" aria-label="请求配置">
      <button
        :class="{ active: requestTab === 'params' }"
        :aria-pressed="requestTab === 'params'"
        type="button"
        @click="requestTab = 'params'"
      >
        参数 <span v-if="paramCount">{{ paramCount }}</span>
      </button>
      <button
        :class="{ active: requestTab === 'headers' }"
        :aria-pressed="requestTab === 'headers'"
        type="button"
        @click="requestTab = 'headers'"
      >
        请求头 <span v-if="requestHeaders.length">{{ requestHeaders.length }}</span>
      </button>
      <button
        v-if="canHaveBody"
        :class="{ active: requestTab === 'body' }"
        :aria-pressed="requestTab === 'body'"
        type="button"
        @click="requestTab = 'body'"
      >
        请求体
      </button>
      <button
        :class="{ active: requestTab === 'auth' }"
        :aria-pressed="requestTab === 'auth'"
        type="button"
        @click="requestTab = 'auth'"
      >
        鉴权
      </button>
      <Popover v-model:open="advancedOpen" class="advanced-config">
        <template #trigger="{ toggle }">
          <button
            ref="advancedTrigger"
            type="button"
            class="advanced-trigger"
            :class="{ active: advancedTab }"
            :aria-expanded="advancedOpen"
            aria-label="更多请求配置"
            title="断言、提取、超时与重试"
            @click="toggle"
          >
            {{ advancedTab?.label ?? '更多' }}
            <ChevronDown :size="14" />
          </button>
        </template>
        <div
          class="advanced-list"
          role="group"
          aria-label="更多请求配置"
          @keydown.esc.prevent.stop="selectAdvanced(requestTab)"
        >
          <button
            v-for="tab in advancedTabs"
            :key="tab.value"
            type="button"
            :data-tab="tab.value"
            :aria-pressed="requestTab === tab.value"
            @click="selectAdvanced(tab.value)"
          >
            {{ tab.label }}
            <span v-if="tab.value === 'extract' && extractionRules.length">{{
              extractionRules.length
            }}</span>
          </button>
        </div>
      </Popover>
    </div>

    <p v-if="validationMessage" class="form-banner error" role="alert">{{ validationMessage }}</p>
    <div class="request-config vc-scrollbar vc-scrollbar--thin">
      <div v-if="requestTab === 'params'" class="runtime-params">
        <label v-for="param in selectedApi.params" :key="param.name" class="runtime-param"
          ><span class="runtime-param-info"
            ><strong>{{ param.name }} <b v-if="param.required">*</b></strong
            ><small>{{ param.description || `${param.type} 参数` }}</small></span
          ><input
            v-model="paramValues[param.name]"
            type="text"
            :inputmode="param.type === 'number' ? 'decimal' : 'text'"
            :aria-label="param.name"
            :placeholder="param.required ? '必填' : '可选'"
        /></label>
        <QueryEditor :api="selectedApi" @update-address="emit('updateAddress', $event)" />
      </div>

      <div v-else-if="requestTab === 'headers'" class="headers-editor">
        <div class="header-table-head">
          <span>启用</span><span>名称</span><span>值</span><span></span>
        </div>
        <div v-for="header in requestHeaders" :key="header.id" class="header-row">
          <label class="row-check"
            ><input
              v-model="header.enabled"
              type="checkbox"
              aria-label="启用请求头" /><span></span></label
          ><input
            v-model="header.name"
            type="text"
            aria-label="请求头名称"
            placeholder="名称"
          /><input
            v-model="header.value"
            type="text"
            aria-label="请求头值"
            placeholder="值"
          /><button type="button" aria-label="删除请求头" @click="removeRequestHeader(header.id)">
            ×
          </button>
        </div>
        <button class="add-table-row" type="button" @click="addRequestHeader">＋ 添加请求头</button>
      </div>
      <div v-else-if="requestTab === 'auth'" class="auth-editor">
        <CustomSelect
          v-model="authDraft.type"
          aria-label="鉴权方式"
          :options="requestAuthOptions"
          size="sm"
          block
        />
        <input
          v-if="authDraft.type === 'bearer'"
          v-model="authDraft.token"
          type="password"
          placeholder="Token 或 {{token}}"
        />
        <template v-else-if="authDraft.type === 'api-key'">
          <CustomSelect v-model="authDraft.location" :options="apiKeyLocationOptions" size="sm" />
          <input v-model="authDraft.name" type="text" placeholder="X-API-Key" />
          <input v-model="authDraft.value" type="password" placeholder="值或 {{apiKey}}" />
        </template>
        <template v-else-if="authDraft.type === 'basic'">
          <input v-model="authDraft.username" type="text" placeholder="用户名" />
          <input v-model="authDraft.password" type="password" placeholder="密码" />
        </template>
      </div>

      <RequestBodyEditor
        v-else-if="requestTab === 'body'"
        v-model:mode="requestBodyMode"
        v-model:body="requestBody"
        v-model:fields="requestFormFields"
        v-model:files="requestFiles"
      />
      <div v-else-if="requestTab === 'tests'" class="assertion-editor">
        <div class="assertion-head">
          <span>启用</span><span>断言</span><span>期望值</span><span></span>
        </div>
        <div v-for="rule in assertions" :key="rule.id" class="assertion-row">
          <label class="row-check">
            <input v-model="rule.enabled" type="checkbox" aria-label="启用断言" /><span></span>
          </label>
          <CustomSelect
            v-model="rule.type"
            :options="assertionTypeOptions"
            aria-label="断言类型"
            size="sm"
            block
          />
          <input
            v-model="rule.expected"
            aria-label="断言期望值"
            type="text"
            :placeholder="
              rule.type === 'status' ? '200' : rule.type === 'time' ? '2000' : 'success'
            "
          />
          <button type="button" aria-label="删除断言" @click="removeAssertion(rule.id)">×</button>
        </div>
        <button class="add-table-row" type="button" @click="addAssertion">＋ 添加断言</button>
      </div>
      <div v-else-if="requestTab === 'policy'" class="request-policy">
        <label
          >超时 (ms)<input
            aria-label="超时毫秒数"
            v-model.number="requestTimeoutMs"
            type="number"
            min="1000"
            max="120000"
            step="1000"
        /></label>
        <label
          >失败重试<input
            aria-label="失败重试次数"
            v-model.number="retryCount"
            type="number"
            min="0"
            max="3"
        /></label>
      </div>
      <div v-else class="extraction-editor standalone">
        <strong v-if="extractionRules.length">提取到环境变量</strong>
        <div v-for="rule in extractionRules" :key="rule.id" class="extraction-row">
          <label class="row-check" title="启用提取规则">
            <input v-model="rule.enabled" type="checkbox" aria-label="启用提取规则" /><span></span>
          </label>
          <input v-model="rule.path" type="text" aria-label="JSONPath" placeholder="JSONPath" />
          <input v-model="rule.variable" type="text" aria-label="变量名" placeholder="变量名" />
          <button type="button" aria-label="删除提取规则" @click="removeExtractionRule(rule.id)">
            ×
          </button>
        </div>
        <button class="add-table-row" type="button" @click="addExtractionRule">
          ＋ 添加提取规则
        </button>
        <button
          v-if="canExtract && extractionRules.some((rule) => rule.enabled)"
          class="example-run extract-now"
          type="button"
          @click="emit('extract')"
        >
          从当前响应提取
        </button>
      </div>
    </div>
  </section>
</template>
