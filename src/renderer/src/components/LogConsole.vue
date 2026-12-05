<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'
import { useTts } from '../composables/useTts'

const { logs, state, clearLogs } = useTts()
const scroller = ref<HTMLElement | null>(null)

watch(
  () => logs.value.length,
  async () => {
    await nextTick()
    const el = scroller.value
    if (!el) return
    // Follow new output only when the user is already near the bottom.
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80
    if (nearBottom) el.scrollTop = el.scrollHeight
  }
)

onMounted(async () => {
  await nextTick()
  if (scroller.value) scroller.value.scrollTop = scroller.value.scrollHeight
})

function timestamp(at: number): string {
  return new Date(at).toLocaleTimeString('zh-CN', { hour12: false })
}
</script>

<template>
  <section class="log-console">
    <div class="log-head">
      <div class="log-title">
        <svg class="terminal-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m4 7 5 5-5 5M12 17h8" />
        </svg>
        <span>运行日志</span>
        <span v-if="logs.length" class="log-count">{{ logs.length }}</span>
        <span v-if="state === 'running'" class="log-live">
          <span class="log-live-dot" /> LIVE
        </span>
      </div>
      <button v-if="logs.length" class="clear-button" type="button" @click="clearLogs">清空</button>
    </div>

    <div ref="scroller" class="log-body">
      <p v-if="!logs.length" class="log-empty">audiocpp_cli 的 stdout / stderr 会显示在这里。</p>
      <div v-for="(line, index) in logs" :key="`${line.at}-${index}`" class="log-line">
        <span class="log-time">{{ timestamp(line.at) }}</span>
        <span class="log-stream" :class="line.stream">{{ line.stream }}</span>
        <span class="log-text">{{ line.line }}</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.log-console {
  flex: 0 0 auto;
  height: 200px;
  min-height: 0;
  margin: 0 28px 20px;
  display: flex;
  flex-direction: column;
  border-radius: 13px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(8, 12, 18, 0.7);
  overflow: hidden;
}

.log-head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 12px 0 14px;
  height: 40px;
  border-bottom: 1px solid var(--border);
}

.log-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--muted);
  font-size: 11.5px;
  letter-spacing: 0.4px;
}

.terminal-icon {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
  opacity: 0.8;
}

.log-count {
  min-width: 18px;
  padding: 1px 6px;
  border-radius: 99px;
  background: rgba(255, 255, 255, 0.07);
  font-size: 10px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.log-live {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--accent-2);
  font-size: 9.5px;
  letter-spacing: 1px;
}

.log-live-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
  animation: live-blink 1s ease-in-out infinite;
}

@keyframes live-blink {
  50% {
    opacity: 0.25;
  }
}

.clear-button {
  border: 0;
  background: none;
  color: var(--muted);
  font-size: 11px;
  cursor: pointer;
  padding: 4px 6px;
}

.clear-button:hover {
  color: var(--text);
}

.log-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  background: rgba(0, 0, 0, 0.22);
  padding: 9px 14px 11px;
  font-family: var(--mono);
  font-size: 11px;
  line-height: 1.7;
}

.log-empty {
  margin: 4px 0;
  color: rgba(135, 148, 167, 0.55);
  font-family: var(--font);
}

.log-line {
  display: flex;
  gap: 8px;
  align-items: baseline;
  white-space: pre-wrap;
  word-break: break-word;
}

.log-time {
  flex: 0 0 auto;
  color: rgba(135, 148, 167, 0.5);
  font-variant-numeric: tabular-nums;
}

.log-stream {
  flex: 0 0 auto;
  width: 46px;
  color: rgba(135, 148, 167, 0.7);
  text-transform: uppercase;
  font-size: 9.5px;
  letter-spacing: 0.4px;
}

.log-stream.stderr {
  color: #ff9b9b;
}

.log-stream.system {
  color: var(--accent-2);
}

.log-text {
  color: rgba(220, 228, 240, 0.85);
}

@media (max-width: 720px) {
  .log-console {
    margin: 0 16px 14px;
  }
}
</style>
