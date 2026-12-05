<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import type { PickKind, TtsSettings } from '../../../shared/types'
import { useTts } from '../composables/useTts'

const open = defineModel<boolean>('open', { required: true })

const {
  bundle,
  detectResult,
  detecting,
  appInfo,
  saveSettings,
  pick,
  runDetect,
  openDocs,
  openModels
} = useTts()

const FAMILIES = [
  'qwen3_tts',
  'cosyvoice3',
  'index_tts2',
  'breeze_tts',
  'fireredtts3',
  'pocket_tts',
  'chatterbox',
  'kokoro_tts',
  'vibevoice',
  'supertonic'
]

/** Built-in voices of the Qwen3-TTS CustomVoice checkpoint (audio.cpp spec). */
const QWEN_VOICE_IDS = [
  'aiden',
  'dylan',
  'eric',
  'ono_anna',
  'ryan',
  'serena',
  'sohee',
  'uncle_fu',
  'vivian'
]

const BACKENDS = [
  { value: 'best', label: '自动（推荐）' },
  { value: 'cpu', label: 'CPU' },
  { value: 'cuda', label: 'CUDA' },
  { value: 'vulkan', label: 'Vulkan' },
  { value: 'metal', label: 'Metal' },
  { value: 'hip', label: 'HIP / ROCm' }
] as const

const draft = reactive<TtsSettings>({
  cliPath: '',
  modelPath: '',
  family: 'qwen3_tts',
  backend: 'best',
  threads: null,
  voiceRef: '',
  referenceText: '',
  voiceId: 'vivian',
  extraArgs: '',
  outputDir: '',
  timeoutSec: 600
})

const saving = ref(false)
const saveError = ref('')
const savedNotice = ref('')
const drawerEl = ref<HTMLElement | null>(null)
const voiceBoxEl = ref<HTMLElement | null>(null)
const voiceInputEl = ref<HTMLInputElement | null>(null)
const voiceListEl = ref<HTMLElement | null>(null)
const voiceOpen = ref(false)
const voiceStyle = ref<Record<string, string>>({})

const VOICE_LIST_MAX_HEIGHT = 230

const dirty = computed(() => {
  if (!bundle.value) return false
  return (Object.keys(draft) as (keyof TtsSettings)[]).some(
    (key) => draft[key] !== bundle.value?.settings[key]
  )
})

const isQwenFamily = computed(() => {
  const family = draft.family.trim().toLowerCase()
  return family === '' || family.includes('qwen')
})

const resolvedCli = computed(() => bundle.value?.resolved.cliPath ?? '')
const resolvedModel = computed(() => bundle.value?.resolved.modelPath ?? '')
const resolvedOutput = computed(() => bundle.value?.resolved.outputDir ?? '')

watch(open, async (value) => {
  voiceOpen.value = false
  if (!value) return
  saveError.value = ''
  savedNotice.value = ''
  if (bundle.value) Object.assign(draft, bundle.value.settings)
  await nextTick()
  drawerEl.value?.focus()
})

/** Position the voice list as a fixed popup anchored to the input. */
function updateVoicePosition(): void {
  const input = voiceInputEl.value
  if (!input) return

  const rect = input.getBoundingClientRect()
  const gap = 4
  const margin = 12
  const spaceBelow = window.innerHeight - rect.bottom - gap - margin
  const spaceAbove = rect.top - gap - margin
  const openUp = spaceBelow < 140 && spaceAbove > spaceBelow
  const maxHeight = Math.max(80, Math.min(VOICE_LIST_MAX_HEIGHT, openUp ? spaceAbove : spaceBelow))

  voiceStyle.value = {
    left: `${rect.left}px`,
    width: `${rect.width}px`,
    maxHeight: `${maxHeight}px`,
    ...(openUp
      ? { bottom: `${window.innerHeight - rect.top + gap}px` }
      : { top: `${rect.bottom + gap}px` })
  }
}

function openVoice(): void {
  updateVoicePosition()
  voiceOpen.value = true
}

function toggleVoice(): void {
  if (voiceOpen.value) {
    voiceOpen.value = false
    return
  }
  openVoice()
}

function pickVoice(voice: string): void {
  draft.voiceId = voice
  voiceOpen.value = false
}

function isInsideVoiceBox(node: Node | null): boolean {
  if (!node) return false
  return Boolean(voiceBoxEl.value?.contains(node) || voiceListEl.value?.contains(node))
}

function onVoiceFocusOut(event: FocusEvent): void {
  if (isInsideVoiceBox(event.relatedTarget as Node | null)) return
  voiceOpen.value = false
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (!open.value || event.key !== 'Escape') return
  if (voiceOpen.value) {
    voiceOpen.value = false
    return
  }
  close()
}

function onDocumentPointerDown(event: PointerEvent): void {
  if (!voiceOpen.value) return
  if (isInsideVoiceBox(event.target as Node | null)) return
  voiceOpen.value = false
}

function onWindowScrollOrResize(): void {
  if (voiceOpen.value) updateVoicePosition()
}

onMounted(() => {
  document.addEventListener('keydown', onDocumentKeydown)
  document.addEventListener('pointerdown', onDocumentPointerDown)
  window.addEventListener('scroll', onWindowScrollOrResize, true)
  window.addEventListener('resize', onWindowScrollOrResize)
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onDocumentKeydown)
  document.removeEventListener('pointerdown', onDocumentPointerDown)
  window.removeEventListener('scroll', onWindowScrollOrResize, true)
  window.removeEventListener('resize', onWindowScrollOrResize)
})

async function save(): Promise<boolean> {
  if (saving.value) return false
  saving.value = true
  saveError.value = ''
  savedNotice.value = ''
  try {
    await saveSettings({ ...draft })
    savedNotice.value = '设置已保存'
    return true
  } catch (error) {
    saveError.value = error instanceof Error ? error.message : String(error)
    return false
  } finally {
    saving.value = false
  }
}

async function detectNow(): Promise<void> {
  if (dirty.value) {
    const ok = await save()
    if (!ok) return
  }
  await runDetect()
}

async function browse(kind: PickKind): Promise<void> {
  const selected = await pick(kind)
  if (!selected) return
  if (kind === 'cli') draft.cliPath = selected
  else if (kind === 'model' || kind === 'model-file') draft.modelPath = selected
  else if (kind === 'voice') draft.voiceRef = selected
  else if (kind === 'output') draft.outputDir = selected
}

function onThreads(event: Event): void {
  const value = (event.target as HTMLInputElement).value
  draft.threads = value === '' ? null : Math.max(1, Number(value) || 1)
}

function onTimeout(event: Event): void {
  const value = Number((event.target as HTMLInputElement).value)
  draft.timeoutSec = Number.isFinite(value) && value > 0 ? value : 600
}

function close(): void {
  open.value = false
}

function deviceLabel(backend: string, description: string, name: string): string {
  const label = description || name || backend
  return `${backend.toUpperCase()} · ${label}`
}
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="open" class="drawer-backdrop" @click="close" />
    </Transition>

    <Transition name="slide">
      <aside
        v-if="open"
        ref="drawerEl"
        class="drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        tabindex="-1"
      >
        <header class="drawer-head">
          <div>
            <span class="eyebrow">Configuration</span>
            <h2 id="settings-title">设置</h2>
          </div>
          <button class="icon-button" type="button" aria-label="关闭设置" @click="close">
            <svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18" /></svg>
          </button>
        </header>

        <div class="drawer-body">
          <section class="group">
            <div class="group-title">
              <h3>运行环境</h3>
              <button class="link-button" type="button" @click="openDocs">获取 audio.cpp</button>
            </div>

            <div class="field">
              <label for="cli-path">audiocpp_cli 路径</label>
              <div class="input-row">
                <input
                  id="cli-path"
                  v-model="draft.cliPath"
                  class="input mono"
                  placeholder="留空自动在 resources/audiocpp 和 PATH 中查找"
                  spellcheck="false"
                />
                <button class="browse-button" type="button" @click="browse('cli')">选择…</button>
              </div>
              <p class="field-hint">
                默认位置：<code>{{ resolvedCli || '未找到' }}</code>
              </p>
            </div>

            <div class="detect-row">
              <button class="detect-button" type="button" :disabled="detecting" @click="detectNow">
                <span v-if="detecting" class="spinner" />
                {{ detecting ? '检测中…' : '检测 CLI 与设备' }}
              </button>

              <div
                v-if="detectResult"
                class="detect-status"
                :class="detectResult.ok ? 'ok' : 'bad'"
              >
                <span class="status-dot" />
                <span v-if="detectResult.ok">CLI 可用</span>
                <span v-else>{{ detectResult.error || '检测失败' }}</span>
              </div>
            </div>

            <div v-if="detectResult?.devices.length" class="devices">
              <span
                v-for="device in detectResult.devices"
                :key="`${device.backend}-${device.name}`"
                class="device-chip"
                :class="{ gpu: device.type === 'gpu' }"
              >
                {{ deviceLabel(device.backend, device.description, device.name) }}
              </span>
            </div>

            <details v-if="detectResult?.detail && !detectResult?.ok" class="detail">
              <summary>查看命令输出</summary>
              <pre>{{ detectResult.detail }}</pre>
            </details>
          </section>

          <section class="group">
            <div class="group-title">
              <h3>模型</h3>
              <button class="link-button" type="button" @click="openModels">下载模型</button>
            </div>

            <div class="field">
              <label for="family">模型 family</label>
              <input
                id="family"
                v-model="draft.family"
                class="input mono"
                list="family-options"
                placeholder="qwen3_tts"
                spellcheck="false"
              />
              <datalist id="family-options">
                <option v-for="family in FAMILIES" :key="family" :value="family" />
              </datalist>
              <p class="field-hint">
                中文推荐 <code>qwen3_tts</code> 或 <code>cosyvoice3</code>，英文轻量模型可选
                <code>pocket_tts</code>。
              </p>
            </div>

            <div class="field">
              <label for="model-path">模型文件 / 目录</label>
              <div class="input-row">
                <input
                  id="model-path"
                  v-model="draft.modelPath"
                  class="input mono"
                  placeholder="留空则自动使用 resources/models 下匹配的模型"
                  spellcheck="false"
                />
                <button class="browse-button" type="button" @click="browse('model-file')">
                  文件…
                </button>
                <button class="browse-button" type="button" @click="browse('model')">目录…</button>
              </div>
              <p class="field-hint">
                可选择一个 .gguf 文件，或包含单个模型的目录。当前：<code>{{
                  resolvedModel || '未设置'
                }}</code>
              </p>
            </div>

            <div class="grid-2">
              <div class="field">
                <label for="backend">推理后端</label>
                <select id="backend" v-model="draft.backend" class="input">
                  <option v-for="item in BACKENDS" :key="item.value" :value="item.value">
                    {{ item.label }}
                  </option>
                </select>
              </div>

              <div class="field">
                <label for="threads">线程数</label>
                <input
                  id="threads"
                  class="input"
                  type="number"
                  min="1"
                  max="256"
                  :value="draft.threads ?? ''"
                  placeholder="自动"
                  @input="onThreads"
                />
              </div>
            </div>
          </section>

          <section class="group">
            <h3>声音</h3>

            <div class="field">
              <label for="voice-ref">参考音频（可选）</label>
              <div class="input-row">
                <input
                  id="voice-ref"
                  v-model="draft.voiceRef"
                  class="input mono"
                  placeholder="用于声音克隆的 WAV 文件"
                  spellcheck="false"
                />
                <button class="browse-button" type="button" @click="browse('voice')">选择…</button>
              </div>
              <button
                v-if="draft.voiceRef"
                class="link-button inline"
                type="button"
                @click="draft.voiceRef = ''"
              >
                清除参考音频
              </button>
            </div>

            <div class="field">
              <label for="reference-text">参考文本（可选）</label>
              <textarea
                id="reference-text"
                v-model="draft.referenceText"
                class="input mono textarea"
                rows="2"
                placeholder="参考音频对应的文字"
                spellcheck="false"
              />
              <p class="field-hint">
                部分克隆模型（如 Qwen3-TTS Base）要求提供参考音频的转写文本。
              </p>
            </div>

            <div class="field">
              <label for="voice-id">内置音色 ID（可选）</label>

              <div
                v-if="isQwenFamily"
                ref="voiceBoxEl"
                class="voice-combo"
                @focusout="onVoiceFocusOut"
              >
                <input
                  id="voice-id"
                  ref="voiceInputEl"
                  v-model="draft.voiceId"
                  class="input mono"
                  placeholder="输入或选择音色，默认 vivian"
                  spellcheck="false"
                  autocomplete="off"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-controls="voice-id-list"
                  :aria-expanded="voiceOpen"
                  @focus="openVoice"
                  @click="openVoice"
                />
                <button
                  type="button"
                  class="voice-combo-toggle"
                  aria-label="展开音色列表"
                  :aria-expanded="voiceOpen"
                  @click="toggleVoice"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
              </div>

              <Teleport to="body">
                <ul
                  v-if="voiceOpen && isQwenFamily"
                  id="voice-id-list"
                  ref="voiceListEl"
                  class="voice-combo-list"
                  role="listbox"
                  :style="voiceStyle"
                >
                  <li v-for="voice in QWEN_VOICE_IDS" :key="voice" role="presentation">
                    <button
                      type="button"
                      class="voice-combo-option"
                      :class="{ active: draft.voiceId === voice }"
                      role="option"
                      :aria-selected="draft.voiceId === voice"
                      @click="pickVoice(voice)"
                    >
                      <span>{{ voice }}</span>
                      <span v-if="voice === 'vivian'" class="voice-combo-tag">默认</span>
                    </button>
                  </li>
                </ul>
              </Teleport>

              <input
                v-if="!isQwenFamily"
                id="voice-id"
                v-model="draft.voiceId"
                class="input mono"
                placeholder="留空则不指定，例如 serena"
                spellcheck="false"
              />

              <p v-if="isQwenFamily" class="field-hint">
                输入或点击右侧箭头选择音色。Qwen3-TTS CustomVoice 内置 9 个音色，默认 vivian； Base
                模型需配合参考音频。
              </p>
              <p v-else class="field-hint">其他模型的音色名请参考对应文档。</p>
            </div>
          </section>

          <section class="group">
            <details class="advanced">
              <summary>高级选项</summary>
              <div class="advanced-body">
                <div class="field">
                  <label for="extra-args">额外 CLI 参数</label>
                  <textarea
                    id="extra-args"
                    v-model="draft.extraArgs"
                    class="input mono textarea"
                    rows="3"
                    placeholder="例如：--request-option temperature=0.7"
                    spellcheck="false"
                  />
                  <p class="field-hint">参数会追加在自动生成的参数之后，支持使用引号包裹空格。</p>
                </div>

                <div class="field">
                  <label for="output-dir">输出目录</label>
                  <div class="input-row">
                    <input
                      id="output-dir"
                      v-model="draft.outputDir"
                      class="input mono"
                      placeholder="默认为用户数据目录/outputs"
                      spellcheck="false"
                    />
                    <button class="browse-button" type="button" @click="browse('output')">
                      选择…
                    </button>
                  </div>
                  <p class="field-hint">
                    当前：<code>{{ resolvedOutput || '未设置' }}</code>
                  </p>
                </div>

                <div class="field">
                  <label for="timeout">超时时间（秒）</label>
                  <input
                    id="timeout"
                    class="input"
                    type="number"
                    min="10"
                    max="3600"
                    :value="draft.timeoutSec"
                    @input="onTimeout"
                  />
                </div>
              </div>
            </details>
          </section>

          <p v-if="saveError" class="save-error">{{ saveError }}</p>
          <p v-else-if="savedNotice" class="save-ok">{{ savedNotice }}</p>
        </div>

        <footer class="drawer-foot">
          <div class="version">
            <span>TTS Electron {{ appInfo?.version ?? '' }}</span>
            <span>Electron {{ appInfo?.electron ?? '' }}</span>
            <span v-if="appInfo">{{ appInfo.platform }} / {{ appInfo.arch }}</span>
          </div>
          <div class="foot-actions">
            <button class="close-button" type="button" @click="close">关闭</button>
            <button class="save-button" type="button" :disabled="saving || !dirty" @click="save">
              <span v-if="dirty" class="dirty-dot" />
              {{ saving ? '保存中…' : '保存设置' }}
            </button>
          </div>
        </footer>
      </aside>
    </Transition>
  </Teleport>
</template>

<style scoped>
.drawer-backdrop {
  position: fixed;
  inset: 0;
  z-index: 40;
  background: rgba(4, 7, 11, 0.6);
  backdrop-filter: blur(3px);
}

.drawer {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 50;
  width: min(460px, 100vw);
  display: flex;
  flex-direction: column;
  background: #0e141c;
  border-left: 1px solid var(--border);
  box-shadow: -30px 0 80px rgba(0, 0, 0, 0.55);
}

.drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 22px 22px 16px;
  border-bottom: 1px solid var(--border);
}

.eyebrow {
  display: block;
  font-size: 10px;
  letter-spacing: 1.7px;
  text-transform: uppercase;
  color: var(--accent-2);
  margin-bottom: 5px;
}

.drawer-head h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
}

.icon-button {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  border: 1px solid var(--border);
  background: rgba(255, 255, 255, 0.03);
  color: var(--muted);
  cursor: pointer;
  display: grid;
  place-items: center;
}

.icon-button:hover {
  background: rgba(255, 255, 255, 0.08);
  color: var(--text);
}

.icon-button svg {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
}

.drawer-body {
  flex: 1;
  overflow-y: auto;
  padding: 20px 22px 24px;
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.group {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.group h3 {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.4px;
  color: var(--text-soft);
}

.group-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.link-button {
  border: 0;
  background: none;
  padding: 0;
  color: var(--accent-2);
  font-size: 11.5px;
  cursor: pointer;
}

.link-button:hover {
  text-decoration: underline;
}

.link-button.inline {
  align-self: flex-start;
  color: var(--muted);
  margin-top: -6px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.field label {
  font-size: 11.5px;
  color: var(--muted);
}

.input {
  width: 100%;
  height: 38px;
  padding: 0 12px;
  border-radius: 9px;
  border: 1px solid var(--border);
  background: rgba(255, 255, 255, 0.025);
  color: var(--text);
  font: inherit;
  font-size: 12.5px;
  outline: none;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}

.input:focus {
  border-color: rgba(255, 138, 92, 0.45);
  box-shadow: 0 0 0 3px rgba(255, 138, 92, 0.08);
}

.input::placeholder {
  color: rgba(135, 148, 167, 0.55);
}

.mono {
  font-family: var(--mono);
  font-size: 11.5px;
}

.input-row {
  display: flex;
  gap: 8px;
}

.input-row .input {
  flex: 1;
  min-width: 0;
}

.voice-combo {
  position: relative;
}

.voice-combo .input {
  padding-right: 36px;
}

.voice-combo-toggle {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  display: grid;
  place-items: center;
}

.voice-combo-toggle:hover {
  color: var(--text);
  background: rgba(255, 255, 255, 0.06);
}

.voice-combo-toggle svg {
  width: 13px;
  height: 13px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.9;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: transform 0.15s ease;
}

.voice-combo-toggle[aria-expanded='true'] svg {
  transform: rotate(180deg);
}

.voice-combo-list {
  position: fixed;
  z-index: 70;
  margin: 0;
  padding: 4px;
  list-style: none;
  overflow-y: auto;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: #131b25;
  box-shadow: 0 18px 40px rgba(0, 0, 0, 0.5);
}

.voice-combo-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 7px 10px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--text-soft);
  font-family: var(--mono);
  font-size: 11.5px;
  text-align: left;
  cursor: pointer;
}

.voice-combo-option:hover,
.voice-combo-option.active {
  color: #ffcf9c;
  background: rgba(255, 178, 107, 0.12);
}

.voice-combo-tag {
  font-family: var(--mono);
  font-size: 9px;
  line-height: 1;
  padding: 2px 4px;
  border-radius: 4px;
  color: #0e141c;
  background: #ffb26b;
}

.browse-button {
  flex: 0 0 auto;
  height: 38px;
  padding: 0 13px;
  border-radius: 9px;
  border: 1px solid var(--border);
  background: rgba(255, 255, 255, 0.03);
  color: var(--text-soft);
  font-size: 12px;
  cursor: pointer;
}

.browse-button:hover {
  background: rgba(255, 255, 255, 0.08);
}

.field-hint {
  margin: 0;
  font-size: 10.5px;
  line-height: 1.6;
  color: rgba(135, 148, 167, 0.75);
  word-break: break-all;
}

.field-hint code {
  font-family: var(--mono);
  font-size: 10px;
  color: var(--text-soft);
}

.grid-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

select.input {
  appearance: none;
  color-scheme: dark;
  background-image:
    linear-gradient(45deg, transparent 50%, var(--muted) 50%),
    linear-gradient(135deg, var(--muted) 50%, transparent 50%);
  background-position:
    calc(100% - 16px) 16px,
    calc(100% - 11px) 16px;
  background-size: 5px 5px;
  background-repeat: no-repeat;
  padding-right: 30px;
  cursor: pointer;
}

select.input option {
  background: #0e141c;
  color: var(--text);
}

.detect-row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.detect-button {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 34px;
  padding: 0 14px;
  border-radius: 9px;
  border: 1px solid rgba(255, 178, 107, 0.3);
  background: rgba(255, 178, 107, 0.08);
  color: #ffcf9c;
  font-size: 12px;
  cursor: pointer;
}

.detect-button:hover:not(:disabled) {
  background: rgba(255, 178, 107, 0.15);
}

.detect-button:disabled {
  opacity: 0.6;
  cursor: wait;
}

.spinner {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 1.5px solid rgba(255, 207, 156, 0.3);
  border-top-color: currentColor;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.detect-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  min-width: 0;
}

.detect-status.ok {
  color: var(--ok);
}

.detect-status.bad {
  color: var(--err);
}

.detect-status .status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  flex: 0 0 auto;
}

.devices {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.device-chip {
  font-size: 10px;
  padding: 3px 8px;
  border-radius: 99px;
  border: 1px solid var(--border);
  background: rgba(255, 255, 255, 0.03);
  color: var(--muted);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.device-chip.gpu {
  color: #a8e6c1;
  border-color: rgba(61, 220, 151, 0.25);
  background: rgba(61, 220, 151, 0.06);
}

.detail {
  font-size: 11px;
  color: var(--muted);
}

.detail summary {
  cursor: pointer;
}

.detail pre {
  margin: 8px 0 0;
  max-height: 160px;
  overflow: auto;
  padding: 10px;
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.3);
  font-family: var(--mono);
  font-size: 10px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
}

.advanced summary {
  cursor: pointer;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-soft);
  letter-spacing: 0.4px;
}

.advanced-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-top: 14px;
}

.textarea {
  height: auto;
  padding: 9px 12px;
  line-height: 1.6;
  resize: vertical;
}

.save-error,
.save-ok {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.6;
  padding: 9px 12px;
  border-radius: 8px;
  white-space: pre-wrap;
}

.save-error {
  color: #ffb3b3;
  background: rgba(255, 107, 107, 0.08);
  border: 1px solid rgba(255, 107, 107, 0.2);
}

.save-ok {
  color: #9be8c3;
  background: rgba(61, 220, 151, 0.07);
  border: 1px solid rgba(61, 220, 151, 0.18);
}

.drawer-foot {
  border-top: 1px solid var(--border);
  padding: 14px 22px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  background: rgba(10, 14, 20, 0.8);
}

.version {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  font-size: 10px;
  color: rgba(135, 148, 167, 0.6);
}

.foot-actions {
  display: flex;
  justify-content: flex-end;
  gap: 9px;
}

.close-button {
  height: 38px;
  padding: 0 16px;
  border-radius: 9px;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--text-soft);
  font-size: 12.5px;
  cursor: pointer;
}

.close-button:hover {
  background: rgba(255, 255, 255, 0.05);
}

.save-button {
  height: 38px;
  padding: 0 18px;
  border-radius: 9px;
  border: 0;
  background: linear-gradient(135deg, #ffb26b, #ff6b78);
  color: #1c0f0a;
  font-size: 12.5px;
  font-weight: 650;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.save-button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.dirty-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #1c0f0a;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

.slide-enter-active,
.slide-leave-active {
  transition: transform 0.26s cubic-bezier(0.22, 1, 0.36, 1);
}

.slide-enter-from,
.slide-leave-to {
  transform: translateX(100%);
}

@media (max-width: 520px) {
  .grid-2 {
    grid-template-columns: 1fr;
  }
}
</style>
