<script setup lang="ts">
import { Inbox, Maximize2, Minimize2 } from '@lucide/vue'
import ActionMenu from '@/components/common/ActionMenu.vue'
import { useRouter } from 'vue-router'
import { sendToApp } from '@/lib/app-transfer'
import JsonExplorer from '@/components/business/JsonExplorer.vue'
import { computed, ref, watch } from 'vue'
import CopyButton from '@/components/common/CopyButton.vue'
import type { ApiResponse } from '../types'
import { isRawNumber } from '../response-json'
import { formatBytes, getStatusTone, type AssertionResult } from '../request-utils'
const router = useRouter()
const panel = ref<HTMLElement>()
const expanded = defineModel<boolean>('expanded', { required: true })
const filter = defineModel<string>('filter', { required: true })
const tree = defineModel<boolean>('tree', { required: true })
const selecting = ref(false)
const props = defineProps<{
  previous?: string
  response: ApiResponse | null
  isLoading: boolean
  error: string | null
  assertionResults: AssertionResult[]
}>()
const emit = defineEmits<{ retry: []; selectPath: [path: string] }>()
const responseTab = defineModel<'preview' | 'headers' | 'tests'>('tab', { required: true })
const responseText = computed(() => props.response?.text ?? '')
function toggleTree() {
  tree.value = !tree.value
  selecting.value = false
}
function selectPath(path: string) {
  emit('selectPath', path)
  selecting.value = false
}
const json = computed(() => {
  const data = props.response?.data
  return data !== null && typeof data === 'object' && !isRawNumber(data)
})
const responseCodec = {
  parse: () => props.response?.data,
  stringify: JSON.stringify,
  isRawJSON: isRawNumber,
}
watch(
  expanded,
  (value) => {
    if (value) panel.value?.scrollIntoView({ block: 'nearest' })
  },
  { flush: 'post' },
)
watch(
  () => props.response,
  () => {
    selecting.value = false
  },
)
</script>

<template>
  <section ref="panel" class="runner-card response-card" aria-label="响应">
    <div class="runner-card-heading response-heading" aria-live="polite">
      <h2>
        {{
          response
            ? '响应'
            : isLoading
              ? '发送中'
              : error === '请求已取消'
                ? '已取消'
                : error
                  ? '请求失败'
                  : '响应'
        }}
      </h2>
      <div v-if="response" class="response-metrics">
        <span
          class="status-pill"
          :class="getStatusTone(response.status)"
          :title="response.statusText"
        >
          <i></i>{{ response.status }} {{ response.statusText }}
        </span>
        <span>{{ response.time }} ms</span><span>{{ formatBytes(response.size) }}</span>
      </div>
      <CopyButton
        v-if="responseText"
        :text="responseText"
        label="复制"
        :icon="false"
        variant="mini"
        success-text="响应已复制"
      />
      <button
        v-if="response || expanded"
        type="button"
        class="expand-response"
        :aria-label="expanded ? '还原响应' : '放大响应'"
        :title="expanded ? '还原响应' : '放大响应'"
        @click="expanded = !expanded"
      >
        <Minimize2 v-if="expanded" :size="16" /><Maximize2 v-else :size="16" />
      </button>
    </div>
    <div v-if="response" class="runner-tabs response-tabs" role="group" aria-label="响应显示">
      <button
        :class="{ active: responseTab === 'preview' }"
        :aria-pressed="responseTab === 'preview'"
        type="button"
        @click="responseTab = 'preview'"
      >
        正文
      </button>
      <button
        :class="{ active: responseTab === 'headers' }"
        :aria-pressed="responseTab === 'headers'"
        type="button"
        @click="responseTab = 'headers'"
      >
        响应头 <span>{{ Object.keys(response.headers).length }}</span>
      </button>
      <button
        v-if="assertionResults.length"
        :class="{
          active: responseTab === 'tests',
          failed: assertionResults.some((item) => !item.passed),
        }"
        :aria-pressed="responseTab === 'tests'"
        type="button"
        @click="responseTab = 'tests'"
      >
        断言
        <span
          >{{ assertionResults.filter((item) => item.passed).length }}/{{
            assertionResults.length
          }}</span
        >
      </button>
      <div v-if="responseText && responseTab === 'preview'" class="response-tools">
        <button v-if="json" @click="toggleTree">
          {{ tree ? '原文' : '树形' }}
        </button>
        <button v-if="json && tree" :aria-pressed="selecting" @click="selecting = !selecting">
          {{ selecting ? '取消选取' : '选取字段' }}
        </button>
        <ActionMenu label="更多响应操作">
          <button v-if="json" @click="sendToApp(router, { tool: 'json', text: responseText })">
            JSON 工具
          </button>
          <button
            @click="
              sendToApp(router, {
                tool: 'diff',
                text: previous || responseText,
                compare: previous ? responseText : undefined,
              })
            "
          >
            {{ previous ? '对比上次' : '文本对比' }}
          </button>
        </ActionMenu>
      </div>
    </div>
    <div
      class="response-viewport vc-scrollbar vc-scrollbar--thin"
      :class="{
        'show-code': response && responseTab === 'preview' && !(json && tree) && !!responseText,
      }"
    >
      <div v-if="isLoading" class="response-loading">
        <span class="pulse-ring"></span><strong>请求已发出</strong>
        <div><i></i><i></i><i></i></div>
      </div>
      <div v-else-if="error" class="response-error" role="alert">
        <span aria-hidden="true">!</span>
        <p>{{ error }}</p>
        <button type="button" @click="emit('retry')">重新发送</button>
      </div>
      <template v-else-if="response">
        <div v-if="response.truncated" class="truncate-banner">响应已截取前 512 KB</div>
        <JsonExplorer
          v-if="responseTab === 'preview' && json && tree"
          v-model:filter="filter"
          :text="responseText"
          :codec="responseCodec"
          :selectable="selecting"
          @select="selectPath"
        />
        <div v-else-if="responseTab === 'preview'" class="response-body">
          <img v-if="response.imageUrl" :src="response.imageUrl" :alt="response.contentType" />
          <p v-else-if="!responseText" class="empty-body">无响应正文</p>
          <pre v-else><code>{{ responseText }}</code></pre>
        </div>
        <div v-else-if="responseTab === 'headers'" class="response-headers-table">
          <div v-for="(value, name) in response.headers" :key="name">
            <strong>{{ name }}</strong
            ><code>{{ value }}</code>
          </div>
        </div>
        <div v-else class="assertion-results">
          <div
            v-for="item in assertionResults"
            :key="item.id"
            :class="item.passed ? 'passed' : 'failed'"
          >
            <span>{{ item.passed ? '✓' : '×' }}</span
            ><strong>{{ item.label }}</strong
            ><small>{{ item.detail }}</small>
          </div>
          <p v-if="!assertionResults.length">暂无断言</p>
        </div>
      </template>
      <div v-else class="response-placeholder">
        <Inbox :size="32" />
        <strong>等待发送</strong>
      </div>
    </div>
  </section>
</template>
