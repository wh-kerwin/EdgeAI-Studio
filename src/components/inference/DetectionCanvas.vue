<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import type { DetectionItem } from '@/types/inference'
import { loadImageElement, drawDetections } from '@/utils/image'

const props = withDefaults(
  defineProps<{
    imageBlob: Blob | null
    items?: DetectionItem[]
    minScore?: number
  }>(),
  { items: () => [], minScore: 0.3 },
)

const canvasRef = ref<HTMLCanvasElement | null>(null)
const naturalSize = ref({ width: 0, height: 0 })

function clear() {
  const canvas = canvasRef.value
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height)
}

async function render() {
  const canvas = canvasRef.value
  if (!canvas) return
  clear()
  if (!props.imageBlob) return

  const image = await loadImageElement(props.imageBlob)
  naturalSize.value = { width: image.naturalWidth, height: image.naturalHeight }
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.drawImage(image, 0, 0)
  drawDetections(canvas, props.items, { minScore: props.minScore })
}

watch(() => [props.imageBlob, props.items, props.minScore], () => void render(), { deep: true })

onBeforeUnmount(clear)
</script>

<template>
  <div class="detection-canvas">
    <canvas ref="canvasRef" class="canvas" />
    <div v-if="imageBlob" class="size-hint">{{ naturalSize.width }} × {{ naturalSize.height }}</div>
  </div>
</template>

<style scoped>
.detection-canvas {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 240px;
  border-radius: 8px;
  background: var(--color-fill-2);
  overflow: hidden;
}

.canvas {
  max-width: 100%;
  max-height: 70vh;
  display: block;
}

.size-hint {
  position: absolute;
  right: 8px;
  bottom: 8px;
  padding: 2px 6px;
  font-size: 11px;
  color: var(--color-text-3);
  background: var(--color-bg-2);
  border-radius: 3px;
}
</style>
