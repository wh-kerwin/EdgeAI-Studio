<script setup lang="ts">
import { computed } from 'vue'
import type { ModelStatus } from '@/types/model'

const props = defineProps<{ status: ModelStatus }>()

const mapping: Record<ModelStatus, { color: string; text: string }> = {
  NOT_LOADED: { color: 'gray', text: '未加载' },
  DOWNLOADING: { color: 'arcoblue', text: '下载中' },
  LOADING: { color: 'orange', text: '加载中' },
  READY: { color: 'green', text: '已就绪' },
  RUNNING: { color: 'purple', text: '推理中' },
  ERROR: { color: 'red', text: '运行异常' },
  UNLOADING: { color: 'gray', text: '卸载中' },
}

const style = computed(() => mapping[props.status] ?? mapping.NOT_LOADED)
</script>

<template>
  <a-tag :color="style.color" size="small" class="status-tag">
    <span class="dot" :class="`dot-${style.color}`" />
    {{ style.text }}
  </a-tag>
</template>

<style scoped>
.status-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.dot-green {
  background: #00b42a;
}

.dot-red {
  background: #f53f3f;
}

.dot-orange {
  background: #ff7d00;
}

.dot-arcoblue {
  background: #4080ff;
}

.dot-purple {
  background: #722ed1;
}

.dot-gray {
  background: #86909c;
}
</style>
