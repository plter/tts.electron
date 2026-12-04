<script setup lang="ts">
import { computed } from 'vue'
import { useTts } from '../composables/useTts'

const emit = defineEmits<{ (event: 'open-settings'): void }>()
const { state, ready, statusLabel, detectResult, openDocs } = useTts()

const gpuCount = computed(
  () => detectResult.value?.devices.filter((device) => device.type === 'gpu').length ?? 0
)

const statusClass = computed(() => {
  if (state.value === 'running') return 'busy'
  if (!ready.value) return 'idle'
  if (state.value === 'error') return 'bad'
  if (state.value === 'cancelled') return 'idle'
  return 'good'
})
</script>

<template>
  <header class="app-header">
    <div class="brand">
      <div class="brand-mark" aria-hidden="true">
        <span style="height: 38%" />
        <span style="height: 72%" />
        <span style="height: 100%" />
        <span style="height: 56%" />
        <span style="height: 84%" />
      </div>
      <div class="brand-text">
        <h1>TTS Electron</h1>
        <p>audio.cpp · 本地文字转语音</p>
      </div>
    </div>

    <div class="header-actions">
      <div class="status-pill" :class="statusClass">
        <span class="status-dot" />
        <span>{{ statusLabel }}</span>
        <template v-if="gpuCount > 0">
          <span class="status-divider" />
          <span class="status-extra">{{ gpuCount }} GPU</span>
        </template>
      </div>

      <button class="ghost-button" type="button" title="打开 audio.cpp 项目主页" @click="openDocs">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.9 1.53 2.36 1.09 2.93.83.09-.65.35-1.09.63-1.34-2.22-.25-4.56-1.11-4.56-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.5 9.5 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2z"
          />
        </svg>
        <span class="ghost-label">GitHub</span>
      </button>

      <button class="settings-button" type="button" @click="emit('open-settings')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M19.14 12.94a7.6 7.6 0 0 0 .05-.94 7.6 7.6 0 0 0-.05-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.2 7.2 0 0 0-1.62-.94l-.36-2.54a.5.5 0 0 0-.5-.42h-3.84a.5.5 0 0 0-.5.42l-.36 2.54c-.58.24-1.12.56-1.62.94l-2.39-.96a.5.5 0 0 0-.6.22L2.67 8.84a.5.5 0 0 0 .12.64l2.03 1.58a7.6 7.6 0 0 0 0 1.88l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32c.13.22.39.3.6.22l2.39-.96c.5.38 1.04.7 1.62.94l.36 2.54c.05.24.25.42.5.42h3.84c.25 0 .45-.18.5-.42l.36-2.54c.58-.24 1.12-.56 1.62-.94l2.39.96c.22.08.47 0 .6-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7z"
          />
        </svg>
        <span>设置</span>
      </button>
    </div>
  </header>
</template>

<style scoped>
.app-header {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 18px 28px;
  border-bottom: 1px solid var(--border);
  background: rgba(10, 14, 20, 0.72);
  backdrop-filter: blur(18px);
  position: relative;
  z-index: 5;
}

.brand {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}

.brand-mark {
  width: 44px;
  height: 44px;
  border-radius: 13px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  background: linear-gradient(145deg, rgba(255, 138, 92, 0.22), rgba(255, 92, 122, 0.12));
  box-shadow:
    inset 0 0 0 1px rgba(255, 138, 92, 0.32),
    0 12px 30px -14px rgba(255, 107, 120, 0.8);
}

.brand-mark span {
  width: 3.5px;
  border-radius: 99px;
  background: linear-gradient(180deg, #ffb26b, #ff6b78);
}

.brand-text h1 {
  font-size: 17px;
  font-weight: 650;
  letter-spacing: 0.2px;
  line-height: 1.25;
  margin: 0;
}

.brand-text p {
  margin: 3px 0 0;
  font-size: 11.5px;
  letter-spacing: 0.35px;
  color: var(--muted);
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 7px 12px;
  border-radius: 99px;
  font-size: 12px;
  color: var(--muted);
  background: rgba(255, 255, 255, 0.035);
  border: 1px solid var(--border);
  white-space: nowrap;
}

.status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
  box-shadow: 0 0 10px currentColor;
}

.status-pill.good {
  color: var(--ok);
}

.status-pill.busy {
  color: var(--accent-2);
}

.status-pill.busy .status-dot {
  animation: status-blink 1.1s ease-in-out infinite;
}

.status-pill.bad {
  color: var(--err);
}

.status-divider {
  width: 1px;
  height: 11px;
  background: var(--border);
}

.status-extra {
  color: var(--muted);
  font-size: 11px;
}

@keyframes status-blink {
  50% {
    opacity: 0.35;
  }
}

.ghost-button,
.settings-button {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 36px;
  padding: 0 13px;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: rgba(255, 255, 255, 0.03);
  color: var(--text-soft);
  font-size: 12.5px;
  cursor: pointer;
  transition:
    background 0.16s ease,
    border-color 0.16s ease,
    transform 0.16s ease;
}

.ghost-button:hover,
.settings-button:hover {
  background: rgba(255, 255, 255, 0.07);
  border-color: rgba(255, 255, 255, 0.16);
  transform: translateY(-1px);
}

.ghost-button svg {
  width: 15px;
  height: 15px;
  fill: currentColor;
}

.settings-button svg {
  width: 15px;
  height: 15px;
  fill: currentColor;
}

@media (max-width: 720px) {
  .app-header {
    padding: 14px 16px;
  }

  .brand-text p,
  .ghost-label,
  .status-extra {
    display: none;
  }

  .settings-button span {
    display: none;
  }

  .settings-button {
    padding: 0 10px;
  }
}
</style>
