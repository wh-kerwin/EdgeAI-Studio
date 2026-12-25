import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    // 这些运行时内部依赖 WASM / Worker，交由运行时按需加载，避免被 Vite 预打包破坏
    exclude: ['@huggingface/transformers', 'onnxruntime-web', '@mlc-ai/web-llm'],
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 4096,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (
            id.includes('@huggingface/transformers') ||
            id.includes('onnxruntime-web') ||
            id.includes('@mlc-ai/web-llm')
          ) {
            return 'ai-runtime'
          }
          if (id.includes('echarts') || id.includes('zrender')) return 'echarts'
          if (id.includes('@arco-design')) return 'arco'
          if (id.includes('pdfjs-dist')) return 'pdf'
          return undefined
        },
      },
    },
  },
  server: {
    headers: {
      // 多线程推理需要跨源隔离相关的安全上下文，开发环境显式声明
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
})
