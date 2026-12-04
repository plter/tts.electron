<script setup lang="ts">
import { computed, ref } from 'vue'
import { MAX_TEXT_LENGTH, useTts } from '../composables/useTts'

const emit = defineEmits<{ (event: 'open-settings'): void }>()
const { bundle, appInfo, busy, ready, state, elapsedMs, generate, cancel } = useTts()

const text = ref('')
const samples = [
  {
    label: '打招呼',
    text: '你好，欢迎使用 TTS Electron。这是一段由 audio.cpp 在本地生成的语音，所有推理都在你的电脑上完成。'
  },
  {
    label: '睡前故事',
    text: '夜晚的城市渐渐安静下来，路灯把影子拉得很长。风从窗边经过，带来一点凉意。愿你今晚有一个好梦。'
  },
  {
    label: '产品介绍',
    text: '本地语音合成为什么值得关注？它意味着更低的延迟、更好的隐私，以及完全离线的工作方式。'
  }
]

const backendLabel = computed(() => {
  const backend = bundle.value?.settings.backend ?? 'best'
  return {
    best: '自动',
    cpu: 'CPU',
    cuda: 'CUDA',
    vulkan: 'Vulkan',
    metal: 'Metal',
    hip: 'HIP'
  }[backend]
})

const missing = computed(() => {
  const list: string[] = []
  if (bundle.value && !bundle.value.cliExists) list.push('audiocpp_cli')
  if (bundle.value && !bundle.value.modelExists) list.push('模型文件/目录')
  return list
})

const shortcutHint = computed(() =>
  appInfo.value?.platform === 'darwin' ? '⌘ + Enter 快速生成' : 'Ctrl + Enter 快速生成'
)

const canGenerate = computed(() => ready.value && !busy.value && Boolean(text.value.trim()))
const count = computed(() => text.value.length)
const nearLimit = computed(() => count.value > MAX_TEXT_LENGTH * 0.9)

const elapsedLabel = computed(() => {
  const seconds = elapsedMs.value / 1000
  if (seconds < 60) return `${seconds.toFixed(1)}s`
  const minutes = Math.floor(seconds / 60)
  return `${minutes}m ${String(Math.floor(seconds % 60)).padStart(2, '0')}s`
})

function useSample(sample: string): void {
  text.value = sample
}

function submit(): void {
  if (canGenerate.value) void generate(text.value)
}
</script>

<template>
  <section class="composer card">
    <div class="panel-heading">
      <div>
        <span class="eyebrow">输入</span>
        <h2>把文字变成声音</h2>
      </div>
      <button v-if="text" class="text-button" type="button" @click="text = ''">清空</button>
    </div>

    <div v-if="missing.length" class="setup-banner">
      <div class="setup-icon" aria-hidden="true">!</div>
      <div class="setup-copy">
        <strong>还差一步即可开始</strong>
        <span>尚未找到 {{ missing.join(' 和 ') }}，请先完成本地配置。</span>
      </div>
      <button type="button" class="mini-button" @click="emit('open-settings')">去配置</button>
    </div>

    <div class="editor-wrap">
      <textarea
        v-model="text"
        class="editor"
        spellcheck="false"
        :maxlength="MAX_TEXT_LENGTH"
        placeholder="在这里输入要合成的文字，例如：你好，欢迎来到 TTS Electron。"
        @keydown.ctrl.enter.prevent="submit"
        @keydown.meta.enter.prevent="submit"
      />
      <div class="editor-foot">
        <span class="hint">{{ shortcutHint }}</span>
        <span class="counter" :class="{ warn: nearLimit }">
          {{ count }} / {{ MAX_TEXT_LENGTH }}
        </span>
      </div>
    </div>

    <div class="samples">
      <span class="samples-label">试试</span>
      <button
        v-for="sample in samples"
        :key="sample.label"
        class="chip"
        type="button"
        @click="useSample(sample.text)"
      >
        {{ sample.label }}
      </button>
    </div>

    <div class="composer-foot">
      <div class="model-info">
        <span class="model-family">{{ bundle?.settings.family || 'qwen3_tts' }}</span>
        <span class="dot-sep">·</span>
        <span>{{ backendLabel }}</span>
        <span v-if="bundle?.settings.threads" class="dot-sep">·</span>
        <span v-if="bundle?.settings.threads">{{ bundle.settings.threads }} 线程</span>
      </div>

      <div class="actions">
        <button v-if="busy" class="cancel-button" type="button" @click="cancel">
          <span class="cancel-square" /> 取消
        </button>
        <button class="generate-button" type="button" :disabled="!canGenerate" @click="submit">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M12 3.5v11m0 0 4.2-4.2M12 14.5 7.8 10.3M5 17.5v1.75A1.75 1.75 0 0 0 6.75 21h10.5A1.75 1.75 0 0 0 19 19.25V17.5"
            />
          </svg>
          <span>{{ busy ? '正在生成' : '生成语音' }}</span>
        </button>
      </div>
    </div>

    <div v-if="busy" class="progress-strip" aria-hidden="true">
      <span class="progress-bar" />
    </div>

    <div v-if="busy" class="running-hint">
      <span class="pulse-dot" />
      正在调用 audio.cpp 合成… 已等待 {{ elapsedLabel }}，首次加载模型可能需要几十秒。
    </div>
    <div v-else-if="state === 'success'" class="success-hint">
      合成完成，可在右侧播放或导出 WAV。
    </div>
  </section>
</template>

<style scoped>
.composer {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 24px;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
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

.setup-banner {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 12px;
  background: rgba(245, 184, 75, 0.08);
  border: 1px solid rgba(245, 184, 75, 0.22);
}

.setup-icon {
  width: 24px;
  height: 24px;
  flex: 0 0 auto;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 13px;
  font-weight: 700;
  color: #1a1206;
  background: var(--warn);
}

.setup-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.setup-copy strong {
  font-size: 12.5px;
  font-weight: 600;
  color: #ffd693;
}

.setup-copy span {
  font-size: 12px;
  color: var(--muted);
}

.mini-button {
  flex: 0 0 auto;
  border: 1px solid rgba(245, 184, 75, 0.4);
  background: rgba(245, 184, 75, 0.12);
  color: #ffd693;
  padding: 6px 11px;
  border-radius: 8px;
  font-size: 12px;
  cursor: pointer;
}

.mini-button:hover {
  background: rgba(245, 184, 75, 0.2);
}

.editor-wrap {
  flex: 1 1 auto;
  min-height: 60px;
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  background: rgba(8, 12, 18, 0.62);
  border: 1px solid var(--border);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.02);
  transition: border-color 0.18s ease;
}

.editor-wrap:focus-within {
  border-color: rgba(255, 138, 92, 0.45);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.02),
    0 0 0 3px rgba(255, 138, 92, 0.08);
}

.editor {
  flex: 1 1 auto;
  min-height: 0;
  resize: none;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 15px;
  line-height: 1.75;
  padding: 16px 18px 6px;
}

.editor::placeholder {
  color: rgba(135, 148, 167, 0.65);
}

.editor-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 16px 10px;
  font-size: 11px;
  color: var(--muted);
}

.counter {
  font-variant-numeric: tabular-nums;
}

.counter.warn {
  color: var(--warn);
}

.samples {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.samples-label {
  font-size: 11px;
  color: var(--muted);
  margin-right: 2px;
}

.chip {
  border: 1px solid var(--border);
  background: rgba(255, 255, 255, 0.03);
  color: var(--text-soft);
  border-radius: 99px;
  padding: 6px 12px;
  font-size: 12px;
  cursor: pointer;
  transition:
    background 0.16s ease,
    border-color 0.16s ease;
}

.chip:hover {
  background: rgba(255, 255, 255, 0.07);
  border-color: rgba(255, 255, 255, 0.16);
}

.composer-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  padding-top: 2px;
}

.model-info {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  color: var(--muted);
}

.model-family {
  color: var(--text-soft);
  font-family: var(--mono);
  font-size: 11.5px;
  padding: 3px 8px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid var(--border);
}

.dot-sep {
  opacity: 0.4;
}

.actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.cancel-button {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 42px;
  padding: 0 16px;
  border-radius: 11px;
  border: 1px solid rgba(255, 107, 107, 0.3);
  background: rgba(255, 107, 107, 0.08);
  color: #ff9b9b;
  font-size: 13px;
  cursor: pointer;
}

.cancel-button:hover {
  background: rgba(255, 107, 107, 0.15);
}

.cancel-square {
  width: 9px;
  height: 9px;
  border-radius: 2px;
  background: currentColor;
}

.generate-button {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  height: 44px;
  padding: 0 22px;
  border: 0;
  border-radius: 12px;
  background: linear-gradient(135deg, #ffb26b, #ff6b78);
  color: #1c0f0a;
  font-size: 13.5px;
  font-weight: 650;
  letter-spacing: 0.2px;
  cursor: pointer;
  box-shadow: 0 14px 32px -12px rgba(255, 107, 120, 0.75);
  transition:
    transform 0.16s ease,
    box-shadow 0.16s ease,
    opacity 0.16s ease;
}

.generate-button svg {
  width: 17px;
  height: 17px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.generate-button:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 18px 38px -12px rgba(255, 107, 120, 0.9);
}

.generate-button:active:not(:disabled) {
  transform: translateY(0) scale(0.99);
}

.generate-button:disabled {
  cursor: not-allowed;
  opacity: 0.42;
  box-shadow: none;
}

.progress-strip {
  height: 2px;
  border-radius: 99px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.06);
  margin: -4px 0 -8px;
}

.progress-bar {
  display: block;
  width: 38%;
  height: 100%;
  border-radius: 99px;
  background: linear-gradient(90deg, transparent, #ff8a5c, #ff6b78, transparent);
  animation: progress-slide 1.8s ease-in-out infinite;
}

@keyframes progress-slide {
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(360%);
  }
}

.running-hint,
.success-hint {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11.5px;
  color: var(--muted);
  margin-top: -6px;
}

.pulse-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent-2);
  box-shadow: 0 0 0 0 rgba(255, 178, 107, 0.6);
  animation: pulse 1.6s ease-out infinite;
}

@keyframes pulse {
  100% {
    box-shadow: 0 0 0 8px rgba(255, 178, 107, 0);
  }
}

.success-hint {
  color: var(--ok);
}

@media (max-width: 720px) {
  .composer {
    padding: 18px;
  }

  .composer-foot {
    align-items: stretch;
  }

  .actions {
    width: 100%;
  }

  .generate-button {
    flex: 1;
    justify-content: center;
  }
}
</style>
