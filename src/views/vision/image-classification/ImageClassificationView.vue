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
  if (file) void setImage(file)
  input.value = ''
}

function onDrop(event: DragEvent) {
  dragOver.value = false
  const file = event.dataTransfer?.files?.[0]
  if (file) void setImage(file)
}

async function setImage(file: File) {
  if (!file.type.startsWith('image/')) {
    Message.warning('请选择图片文件')
    return
  }
  imageBlob.value = await compressImageBlob(file)
  if (imageUrl.value) URL.revokeObjectURL(imageUrl.value)
  imageUrl.value = URL.createObjectURL(imageBlob.value)
  result.value = []
}

const currentModel = computed<ModelDefinition | undefined>(() =>
  modelStore.definitions.find((m) => m.id === selectedModelId.value),
)

async function run() {
  if (!imageBlob.value) {
    Message.warning('请先选择图片')
    return
  }
  running.value = true
  result.value = []
  try {
    const definition = currentModel.value
    if (definition && modelStore.getStatus(definition.id) !== 'READY') {
      await modelStore.loadModel(definition.id, selectedBackend.value)
    }
    const prediction = await modelStore.predictImage(selectedModelId.value, imageBlob.value, 'image-classification')
    if (prediction.output.kind === 'classification') {
      result.value = (prediction.output as ClassificationOutput).items
    }
    duration.value = prediction.duration
    usedBackend.value = prediction.backend
  } catch (error) {
    Message.error(error instanceof Error ? error.message : '推理失败')
  } finally {
    running.value = false
  }
}

function scorePercent(score: number): number {
  return Math.min(100, Math.round(score * 100))
}
</script>

<template>
  <div class="classification-view">
    <header class="page-header">
      <div>
        <h1 class="page-title">图片分类</h1>
        <p class="page-subtitle">模型在浏览器本地推理，图片不会上传到任何服务器</p>
      </div>
    </header>

    <a-row :gutter="[16, 16]">
      <a-col :xs="24" :lg="12">
        <a-card class="panel" title="输入图片">
          <div
            class="drop-zone"
            :class="{ active: dragOver }"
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
            <a-select v-model="selectedModelId" size="small" style="width: 220px">
              <a-option v-for="model in visionModels" :key="model.id" :value="model.id">
                {{ model.name }}
              </a-option>
            </a-select>
            <a-select v-model="selectedBackend" size="small" style="width: 110px">
              <a-option value="auto">自动后端</a-option>
              <a-option value="webgpu">WebGPU</a-option>
              <a-option value="wasm">WASM</a-option>
            </a-select>
            <a-button type="primary" size="small" :loading="running" @click="run">开始识别</a-button>
          </div>

          <a-progress
            v-if="modelStore.progress[selectedModelId]"
            :percent="modelStore.progress[selectedModelId]!.progress / 100"
            size="small"
          />
          <div v-if="modelStore.progress[selectedModelId]" class="progress-text">
            {{ modelStore.progress[selectedModelId]!.status }} · {{ modelStore.progress[selectedModelId]!.progress }}%
          </div>
        </a-card>
      </a-col>

      <a-col :xs="24" :lg="12">
        <a-card class="panel" title="识别结果">
          <div v-if="result.length" class="result-list">
            <div v-for="(item, index) in result" :key="`${item.label}-${index}`" class="result-row">
              <div class="result-label">
                <span class="rank">{{ index + 1 }}</span>
                {{ item.label }}
              </div>
              <a-progress
                :percent="scorePercent(item.score) / 100"
                :stroke-width="8"
                size="small"
                :show-text="false"
              />
              <span class="score">{{ scorePercent(item.score) }}%</span>
            </div>
          </div>
          <a-empty v-else description="选择图片后点击开始识别" />
        </a-card>
      </a-col>
    </a-row>

    <a-row :gutter="[16, 16]" class="section">
      <a-col :xs="24" :sm="8">
        <StatCard title="本次推理耗时" :value="formatMs(duration)" accent="blue" />
      </a-col>
      <a-col :xs="24" :sm="8">
        <StatCard title="执行后端" :value="usedBackend?.toUpperCase() ?? '-'" hint="由运行环境检测决定" accent="green" />
      </a-col>
      <a-col :xs="24" :sm="8">
        <StatCard
          title="Top-1 置信度"
          :value="result[0] ? `${scorePercent(result[0].score)}%` : '-'"
          :hint="result[0]?.label"
          accent="purple"
        />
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
  background: var(--color-fill-1);
  transition: border-color 0.2s;
}

.drop-zone.active {
  border-color: rgb(var(--primary-6));
}

.drop-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 260px;
  cursor: pointer;
  padding: 16px;
}

.preview {
  max-width: 100%;
  max-height: 320px;
  border-radius: 6px;
}

.upload-title {
  font-size: 13px;
  color: var(--color-text-2);
}

.upload-hint {
  margin-top: 6px;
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
