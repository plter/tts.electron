<script setup lang="ts">
import { computed } from 'vue'
import type { SynthesizeResult } from '../../../shared/types'
import { useTts } from '../composables/useTts'
import AudioPlayer from './AudioPlayer.vue'

const emit = defineEmits<{ (event: 'open-settings'): void }>()
const { current, history, notice, ready, bundle, selectHistory, clearHistory, saveCurrent } =
  useTts()

const durationLabel = computed(() => formatDuration(current.value?.durationSec ?? null))
const sizeLabel = computed(() => formatSize(current.value?.sizeBytes ?? 0))
const elapsedLabel = computed(() => {
  const ms = current.value?.elapsedMs ?? 0
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`
})

function formatDuration(seconds: number | null): string {
  if (!seconds || !Number.isFinite(seconds)) return '--'
  const total = Math.round(seconds)
  if (total < 60) return `${seconds.toFixed(1)} s`
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

function formatSize(bytes: number): string {
  if (!bytes) return '--'
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function formatTime(result: SynthesizeResult): string {
  const date = new Date(result.createdAt)
  return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}

function snippet(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length > 54 ? `${clean.slice(0, 54)}…` : clean
}
</script>

<template>
  <section class="result card">
    <div class="panel-heading">
      <div>
        <span class="eyebrow">输出</span>
        <h2>听听效果</h2>
      </div>
      <button v-if="current" class="text-button" type="button" @click="saveCurrent">
        导出 WAV
      </button>
    </div>

    <div v-if="!current" class="empty">
      <div class="empty-visual" aria-hidden="true">
        <span v-for="i in 26" :key="i" :style="{ height: `${16 + ((i * 37) % 58)}%` }" />
      </div>
      <p class="empty-title">还没有生成语音</p>
      <p class="empty-copy">
        {{
          ready
            ? '在左侧输入一段文字，点击“生成语音”。音频会保存在本地，不会上传。'
            : '完成 CLI 与模型配置后，就可以在这里播放合成的语音。'
        }}
      </p>
      <button
        v-if="!ready && bundle"
        class="mini-button"
        type="button"
        @click="emit('open-settings')"
      >
        打开设置
      </button>
      <span class="privacy-badge">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3 5 6v5c0 4.4 2.9 8.4 7 9.8 4.1-1.4 7-5.4 7-9.8V6l-7-3z" />
        </svg>
        本地推理 · 文本不会离开你的电脑
      </span>
    </div>

    <template v-else>
      <div class="result-body">
        <div v-if="notice" class="notice">{{ notice }}</div>

        <div class="current-card">
          <p class="current-text">{{ current.text }}</p>

          <div class="meta-row">
            <span class="meta-chip">{{ current.family }}</span>
            <span>{{ durationLabel }}</span>
            <span class="meta-dot">·</span>
            <span>{{ sizeLabel }}</span>
            <span class="meta-dot">·</span>
            <span>耗时 {{ elapsedLabel }}</span>
            <span class="meta-dot">·</span>
            <span>{{ formatTime(current) }}</span>
          </div>

          <AudioPlayer :result="current" />

          <p class="file-path" :title="current.filePath">{{ current.filePath }}</p>
        </div>

        <div v-if="history.length > 1" class="history">
          <div class="history-head">
            <span>本次会话 · {{ history.length }} 条</span>
            <button class="text-button" type="button" @click="clearHistory">清空</button>
          </div>
          <div class="history-list">
            <button
              v-for="item in history"
              :key="item.id"
              class="history-item"
              :class="{ active: item.id === current.id }"
              type="button"
              @click="selectHistory(item)"
            >
              <span class="history-play" aria-hidden="true">
                <svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5-11-6.5z" /></svg>
              </span>
              <span class="history-body">
                <span class="history-text">{{ snippet(item.text) }}</span>
                <span class="history-meta"
                  >{{ item.family }} · {{ formatDuration(item.durationSec) }}</span
                >
              </span>
              <span class="history-time">{{ formatTime(item) }}</span>
            </button>
          </div>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.result {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 20px 24px;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}

.result-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-right: 2px;
}

.panel-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.eyebrow {
  display: block;
  font-size: 10.5px;
  letter-spacing: 1.8px;
  text-transform: uppercase;
  color: var(--accent-2);
  margin-bottom: 6px;
}

.panel-heading h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  letter-spacing: 0.2px;
}

.text-button {
  border: 0;
  background: none;
  color: var(--muted);
  font-size: 12px;
  cursor: pointer;
  padding: 4px 2px;
}

.text-button:hover {
  color: var(--text);
}

.empty {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 10px;
  padding: 24px 12px;
  border-radius: 16px;
  border: 1px dashed rgba(255, 255, 255, 0.1);
  background:
    radial-gradient(ellipse at 50% 20%, rgba(255, 138, 92, 0.07), transparent 62%),
    rgba(255, 255, 255, 0.012);
}

.empty-visual {
  display: flex;
  align-items: center;
  gap: 4px;
  height: 54px;
  margin-bottom: 4px;
  opacity: 0.75;
}

.empty-visual span {
  width: 4px;
  border-radius: 99px;
  background: linear-gradient(180deg, rgba(255, 178, 107, 0.85), rgba(255, 107, 120, 0.4));
  animation: empty-wave 2.8s ease-in-out infinite;
}

.empty-visual span:nth-child(3n) {
  animation-delay: 0.35s;
}

.empty-visual span:nth-child(4n) {
  animation-delay: 0.7s;
}

@keyframes empty-wave {
  0%,
  100% {
    transform: scaleY(0.72);
  }
  50% {
    transform: scaleY(1);
  }
}

.empty-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-soft);
}

.empty-copy {
  margin: 0;
  max-width: 320px;
  font-size: 12.5px;
  line-height: 1.7;
  color: var(--muted);
}

.privacy-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 12px;
  font-size: 11px;
  color: rgba(135, 148, 167, 0.8);
}

.privacy-badge svg {
  width: 13px;
  height: 13px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
}

.mini-button {
  border: 1px solid rgba(255, 138, 92, 0.4);
  background: rgba(255, 138, 92, 0.1);
  color: #ffbe8f;
  padding: 7px 13px;
  border-radius: 8px;
  font-size: 12px;
  cursor: pointer;
}

.mini-button:hover {
  background: rgba(255, 138, 92, 0.18);
}

.notice {
  font-size: 12px;
  color: var(--ok);
  padding: 8px 12px;
  border-radius: 9px;
  background: rgba(61, 220, 151, 0.07);
  border: 1px solid rgba(61, 220, 151, 0.18);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.current-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 16px;
  border-radius: 14px;
  border: 1px solid var(--border);
  background:
    radial-gradient(ellipse at 12% 0%, rgba(255, 138, 92, 0.09), transparent 55%),
    rgba(255, 255, 255, 0.022);
}

.current-text {
  margin: 0;
  font-size: 14px;
  line-height: 1.7;
  color: var(--text);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.meta-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
  font-size: 11.5px;
  color: var(--muted);
}

.meta-chip {
  font-family: var(--mono);
  font-size: 10.5px;
  padding: 2px 7px;
  border-radius: 5px;
  color: var(--accent-2);
  background: rgba(255, 178, 107, 0.08);
  border: 1px solid rgba(255, 178, 107, 0.18);
}

.meta-dot {
  opacity: 0.4;
}

.file-path {
  margin: 0;
  padding-top: 3px;
  font-family: var(--mono);
  font-size: 10.5px;
  color: rgba(135, 148, 167, 0.65);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  direction: rtl;
  text-align: left;
}

.history {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 2px;
}

.history-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11.5px;
  color: var(--muted);
  padding: 0 2px;
}

.history-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 120px;
  overflow: auto;
  padding-right: 2px;
}

.history-item {
  display: flex;
  align-items: center;
  gap: 11px;
  width: 100%;
  padding: 9px 11px;
  border-radius: 10px;
  border: 1px solid transparent;
  background: rgba(255, 255, 255, 0.025);
  color: var(--text-soft);
  text-align: left;
  cursor: pointer;
  transition:
    background 0.15s ease,
    border-color 0.15s ease;
}

.history-item:hover {
  background: rgba(255, 255, 255, 0.055);
}

.history-item.active {
  border-color: rgba(255, 138, 92, 0.3);
  background: rgba(255, 138, 92, 0.07);
}

.history-play {
  flex: 0 0 auto;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: rgba(255, 255, 255, 0.06);
  color: var(--text-soft);
}

.history-item.active .history-play {
  background: linear-gradient(135deg, #ffb26b, #ff6b78);
  color: #1c0f0a;
}

.history-play svg {
  width: 11px;
  height: 11px;
  fill: currentColor;
}

.history-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.history-text {
  font-size: 12.5px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.history-meta {
  font-size: 10.5px;
  color: var(--muted);
}

.history-time {
  flex: 0 0 auto;
  font-size: 10.5px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

@media (max-width: 720px) {
  .result {
    padding: 16px 18px;
  }
}
</style>
