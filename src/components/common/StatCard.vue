<script setup lang="ts">
defineProps<{
  title: string
  value: string | number
  hint?: string
  accent?: 'blue' | 'green' | 'purple' | 'orange' | 'cyan'
}>()
</script>

<template>
  <div class="stat-card" :class="`accent-${accent ?? 'blue'}`">
    <div class="stat-title">{{ title }}</div>
    <div class="stat-value">{{ value }}</div>
    <div v-if="hint" class="stat-hint">{{ hint }}</div>
  </div>
</template>

<style scoped>
.stat-card {
  position: relative;
  padding: 16px 18px;
  border-radius: 8px;
  border: 1px solid var(--color-border-2);
  background: var(--color-bg-2);
  overflow: hidden;
  min-height: 92px;
}

.stat-card::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 3px;
  background: var(--accent);
}

.accent-blue {
  --accent: #4080ff;
}

.accent-green {
  --accent: #00b42a;
}

.accent-purple {
  --accent: #722ed1;
}

.accent-orange {
  --accent: #ff7d00;
}

.accent-cyan {
  --accent: #0fc6c2;
}

.stat-title {
  font-size: 12px;
  color: var(--color-text-3);
  margin-bottom: 8px;
}

.stat-value {
  font-size: 22px;
  font-weight: 600;
  color: var(--color-text-1);
  font-variant-numeric: tabular-nums;
  line-height: 1.3;
}

.stat-hint {
  margin-top: 6px;
  font-size: 11px;
  color: var(--color-text-4);
}
</style>
