import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'
import { runtimeCompilerGuard } from './scripts/runtime-compiler-guard'
import { toolboxSources } from './scripts/toolbox-sources'

export default defineConfig({
  plugins: [vue(), vueDevTools({ launchEditor: 'code' }), runtimeCompilerGuard(), toolboxSources()],
  // 手写练习的 Worker 通过动态导入加载 QuickJS 和 WASM。
  worker: { format: 'es' },
  server: {
    open: true,
  },
  optimizeDeps: {
    // 两种按需加载的编辑器共用 CodeMirror 的状态和扩展类型。
    include: [
      'md-editor-v3',
      '@milkdown/crepe/feature/code-mirror',
      '@codemirror/language-data',
      '@codemirror/theme-one-dark',
    ],
  },
  resolve: {
    alias: [
      { find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
      // 直接使用 vuedraggable 的 Vue 3 模块，避免在工作台重复加载 UMD 附带的旧浏览器补丁。
      { find: /^vuedraggable$/, replacement: 'vuedraggable/src/vuedraggable.js' },
      // 第三方 CJS 依赖也只使用运行时，SFC 模板已在构建时编译。
      { find: /^vue$/, replacement: 'vue/dist/vue.runtime.esm-bundler.js' },
    ],
  },
  build: {
    manifest: true,
    rollupOptions: {
      output: {
        manualChunks: {
          'vue-vendor': ['vue', 'vue-router', 'pinia'],
        },
      },
    },
  },
})
