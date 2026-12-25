<script setup lang="ts">
import { renderMarkdown } from '@/utils/markdown'
import { computed } from 'vue'

const props = defineProps<{ content: string; streaming?: boolean }>()

const html = computed(() => renderMarkdown(props.content))
</script>

<template>
  <div class="markdown-view" :class="{ streaming }">
    <!-- eslint-disable-next-line vue/no-v-html -- 内容经 DOMPurify 消毒 -->
    <div class="markdown-body" v-html="html" />
  </div>
</template>

<style scoped>
.markdown-view {
  font-size: 14px;
  line-height: 1.75;
  color: var(--color-text-1);
  word-break: break-word;
}

.markdown-view.streaming :deep(.markdown-body > :last-child)::after {
  content: '▍';
  color: #4080ff;
  animation: blink 1s steps(1) infinite;
}

@keyframes blink {
  50% {
    opacity: 0;
  }
}

.markdown-body :deep(p) {
  margin: 0 0 10px;
}

.markdown-body :deep(h1),
.markdown-body :deep(h2),
.markdown-body :deep(h3),
.markdown-body :deep(h4) {
  margin: 14px 0 8px;
  font-weight: 600;
  line-height: 1.4;
}

.markdown-body :deep(h1) {
  font-size: 20px;
}

.markdown-body :deep(h2) {
  font-size: 17px;
}

.markdown-body :deep(h3) {
  font-size: 15px;
}

.markdown-body :deep(ul),
.markdown-body :deep(ol) {
  margin: 0 0 10px;
  padding-left: 22px;
}

.markdown-body :deep(li) {
  margin: 4px 0;
}

.markdown-body :deep(code) {
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', monospace;
  font-size: 12.5px;
  padding: 2px 6px;
  border-radius: 4px;
  background: var(--color-fill-3);
}

.markdown-body :deep(pre) {
  margin: 10px 0;
  padding: 12px;
  border-radius: 6px;
  background: #0d1117;
  overflow-x: auto;
}

.markdown-body :deep(pre code) {
  padding: 0;
  background: transparent;
  color: #e6edf3;
}

.markdown-body :deep(blockquote) {
  margin: 10px 0;
  padding: 4px 12px;
  border-left: 3px solid var(--color-border-3);
  color: var(--color-text-2);
}

.markdown-body :deep(table) {
  border-collapse: collapse;
  margin: 10px 0;
}

.markdown-body :deep(th),
.markdown-body :deep(td) {
  border: 1px solid var(--color-border-2);
  padding: 6px 10px;
}
</style>
