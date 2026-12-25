<script setup lang="ts">
import { computed, ref } from 'vue'
import { Message } from '@arco-design/web-vue'
import type { ClassificationItem } from '@/types/inference'
import type { BackendType, ModelDefinition } from '@/types/model'
import type { ClassificationOutput } from '@/core/runtime/RuntimeAdapter'
import { useModelStore } from '@/stores/model'
import { compressImageBlob } from '@/utils/image'
import { formatMs } from '@/utils/format'
import StatCard from '@/components/common/StatCard.vue'

const modelStore = useModelStore()

const imageBlob = ref<Blob | null>(null)
const imageUrl = ref('')
const running = ref(false)
const result = ref<ClassificationItem[]>([])
const duration = ref(0)
const usedBackend = ref<BackendType | null>(null)
const selectedModelId = ref('vit-base-patch16-224')
const selectedBackend = ref<BackendType | 'auto'>('auto')
const dragOver = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)

const visionModels = computed(() => modelStore.definitions.filter((m) => m.category === 'vision'))

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) void applyFile(file)
  input.value = ''
}

function onDrop(event: DragEvent) {
  dragOver.value = false
  const file = event.dataTransfer?.files?.[0]
  if (file) void applyFile(file)
}

async function applyFile(file: File): Promise<void> {
  if (!file.type.startsWith('image/')) {
    Message.warning('请选择图片文件')
    return
  }
  try {
    imageBlob.value = await compressImageBlob(file)
    if (imageUrl.value) URL.revokeObjectURL(imageUrl.value)
    imageUrl.value = URL.createObjectURL(imageBlob.value)
    result.value = []
  } catch (error) {
    Message.error(error instanceof Error ? error.message : '图片读取失败')
  }
}

async function run(): Promise<void> {
  if (!imageBlob.value) {
    Message.warning('请先选择图片')
    return
  }
  if (!selectedModelId.value) {
    Message.warning('请选择模型')
    return
  }
  running.value = true
  result.value = []
  try {
    if (modelStore.getStatus(selectedModelId.value) !== 'READY') {
      await modelStore.loadModel(selectedModelId.value, selectedBackend.value)
    }
    const prediction = await modelStore.predictImage(selectedModelId.value, imageBlob.value)
    duration.value = prediction.duration
    usedBackend.value = prediction.backend
    if (prediction.output.kind === 'classification') {
      result.value = (prediction.output as ClassificationOutput).items.slice(0, 5)
    } else {
      Message.warning('当前模型不是分类模型，请前往目标检测页面')
    }
  } catch (error) {
    Message.error(error instanceof Error ? error.message : '推理失败')
  } finally {
    running.value = false
  }
}

function onModelChange(): void {
  result.value = []
}
</script>

<template>
  <div class="classification-view">
    <header class="page-header">
      <div>
        <h1 class="page-title">图片分类</h1>
        <p class="page-subtitle">模型在 Web Worker 中执行，支持 WebGPU / WASM 后端切换</p>
      </div>
    </header>

    <a-row :gutter="[16, 16]">
      <a-col :xs="24" :lg="14">
        <a-card class="panel" title="输入图片">
          <div
            class="drop-zone"
            :class="{ 'drag-over': dragOver }"
            @dragover.prevent="dragOver = true"
            @dragleave="dragOver = false"
            @drop.prevent="onDrop"
          >
            <input ref="fileInput" type="file" accept="image/*" hidden @change="onFileChange" />
            <div class="drop-content" @click="fileInput?.click()">
              <img v-if="imageUrl" :src="imageUrl" class="preview" alt="预览" />
              <template v-else>
                <div class="upload-title">点击选择或拖拽图片到此处</div>
                <div class="upload-hint">自动压缩到最长边 1280px，推理在 Worker 中执行</div>
              </template>
            </div>
          </div>

          <div class="controls">
            <a-select v-model="selectedModelId" size="small" :style="{ width: '220px' }" @change="onModelChange">
              <a-option v-for="model in visionModels" :key="model.id" :value="model.id">{{ model.name }}</a-option>
            </a-select>
            <a-select v-model="selectedBackend" size="small" :style="{ width: '120px' }">
              <a-option value="auto">自动后端</a-option>
              <a-option value="webgpu">WebGPU</a-option>
              <a-option value="wasm">WASM</a-option>
            </a-select>
            <a-button type="primary" :loading="running" @click="run">
              <template #icon><icon-eye /></template>
              开始分类
            </a-button>
          </div>
          <div v-if="modelStore.progress[selectedModelId]" class="progress-text">
            加载进度：{{ modelStore.progress[selectedModelId]?.progress }}% ·
            {{ modelStore.progress[selectedModelId]?.status }}
          </div>
        </a-card>
      </a-col>

      <a-col :xs="24" :lg="10">
        <a-card title="识别结果" class="panel">
          <a-empty v-if="!result.length" description="运行后展示 Top 5 分类结果" />
          <div v-else class="result-list">
            <div v-for="(item, index) in result" :key="item.label" class="result-row">
              <div class="result-label">
                <span class="rank">{{ index + 1 }}</span>
                {{ item.label }}
              </div>
              <a-progress :percent="item.score" :show-text="false" size="small" />
              <span class="score">{{ (item.score * 100).toFixed(1) }}%</span>
            </div>
          </div>

          <a-row :gutter="[12, 12]" class="section">
            <a-col :span="12">
              <StatCard title="耗时" :value="formatMs(duration)" accent="blue" />
            </a-col>
            <a-col :span="12">
              <StatCard title="后端" :value="usedBackend?.toUpperCase() ?? '-'" accent="green" />
            </a-col>
          </a-row>
        </a-card>
      </a-col>
    </a-row>
  </div>
</template>

<style scoped>
.page-header {
  margin-bottom: 16px;
}

.page-title {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
}

.page-subtitle {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--color-text-3);
}

.panel {
  border-radius: 8px;
}

.drop-zone {
  border: 1px dashed var(--color-border-3);
  border-radius: 8px;
  padding: 16px;
  text-align: center;
  background: var(--color-fill-1);
  cursor: pointer;
  transition: border-color 0.2s;
}

.drop-zone.drag-over {
  border-color: rgb(var(--primary-6));
}

.preview {
  max-width: 100%;
  max-height: 360px;
  border-radius: 6px;
}

.upload-title {
  font-size: 13px;
  color: var(--color-text-2);
}

.upload-hint {
  margin-top: 4px;
  font-size: 11px;
  color: var(--color-text-4);
}

.controls {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.progress-text {
  margin-top: 4px;
  font-size: 11px;
  color: var(--color-text-3);
}

.result-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.result-row {
  display: grid;
  grid-template-columns: minmax(120px, 1fr) 2fr 48px;
  align-items: center;
  gap: 10px;
}

.result-label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--color-text-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rank {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 4px;
  background: var(--color-fill-3);
  font-size: 10px;
  color: var(--color-text-2);
  flex-shrink: 0;
}

.score {
  font-size: 12px;
  color: var(--color-text-2);
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.section {
  margin-top: 16px;
}
</style>
