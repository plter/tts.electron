<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { SynthesizeResult } from '../../../shared/types'

const props = defineProps<{ result: SynthesizeResult }>()

const BAR_COUNT = 88

const audioEl = ref<HTMLAudioElement | null>(null)
const playing = ref(false)
const time = ref(0)
const mediaDuration = ref(0)
const volume = ref(0.9)
const peaks = ref<number[]>(fallbackPeaks(props.result.text))
const pendingAutoplay = ref(false)
const decodeToken = ref(0)

const duration = computed(() => mediaDuration.value || props.result.durationSec || 0)
const progress = computed(() => (duration.value > 0 ? Math.min(1, time.value / duration.value) : 0))

watch(
  () => props.result.id,
  () => {
    time.value = 0
    mediaDuration.value = 0
    playing.value = false
    peaks.value = fallbackPeaks(props.result.text)
    pendingAutoplay.value = true
    void loadPeaks(props.result.url)
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  audioEl.value?.pause()
})

function toggle(): void {
  const audio = audioEl.value
  if (!audio) return
  if (audio.paused) {
    void audio.play().catch(() => undefined)
  } else {
    audio.pause()
  }
}

function onCanPlay(): void {
  const audio = audioEl.value
  if (!audio) return
  if (!mediaDuration.value && Number.isFinite(audio.duration)) {
    mediaDuration.value = audio.duration
  }
  if (pendingAutoplay.value) {
    pendingAutoplay.value = false
    void audio.play().catch(() => undefined)
  }
}

function onLoadedMetadata(): void {
  const audio = audioEl.value
  if (audio && Number.isFinite(audio.duration)) mediaDuration.value = audio.duration
  if (audio) audio.volume = volume.value
}

function onTimeUpdate(): void {
  time.value = audioEl.value?.currentTime ?? 0
}

function onSeek(ratio: number): void {
  const audio = audioEl.value
  if (!audio || !duration.value) return
  const clamped = Math.max(0, Math.min(1, ratio))
  audio.currentTime = clamped * duration.value
  time.value = audio.currentTime
}

function onWaveClick(event: MouseEvent): void {
  const el = event.currentTarget as HTMLElement
  const rect = el.getBoundingClientRect()
  onSeek((event.clientX - rect.left) / rect.width)
}

function onWaveKey(event: KeyboardEvent): void {
  const audio = audioEl.value
  if (!audio) return
  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    event.preventDefault()
    onSeek((audio.currentTime + (event.key === 'ArrowRight' ? 2 : -2)) / (duration.value || 1))
  } else if (event.key === ' ' || event.key === 'Enter') {
    event.preventDefault()
    toggle()
  }
}

function onVolume(event: Event): void {
  const value = Number((event.target as HTMLInputElement).value)
  volume.value = value
  if (audioEl.value) audioEl.value.volume = value
}

async function loadPeaks(url: string): Promise<void> {
  const token = ++decodeToken.value
  try {
    const response = await fetch(url)
    if (!response.ok) return
    const buffer = await response.arrayBuffer()
    const ctx = new AudioContext()
    const decoded = await ctx.decodeAudioData(buffer)
    await ctx.close()
    if (token !== decodeToken.value) return

    const data = decoded.getChannelData(0)
    const block = Math.max(1, Math.floor(data.length / BAR_COUNT))
    const values: number[] = []
    let max = 0.0001

    for (let i = 0; i < BAR_COUNT; i++) {
      const start = i * block
      const end = Math.min(data.length, start + block)
      const step = Math.max(1, Math.floor((end - start) / 240))
      let peak = 0
      for (let j = start; j < end; j += step) {
        const value = Math.abs(data[j] ?? 0)
        if (value > peak) peak = value
      }
      max = Math.max(max, peak)
      values.push(peak)
    }

    peaks.value = values.map((value) => 0.1 + 0.9 * Math.sqrt(value / max))
  } catch {
    // Decoding is optional; the deterministic fallback stays visible.
  }
}

function fallbackPeaks(text: string): number[] {
  let seed = 7
  for (let i = 0; i < text.length; i++) seed = (seed * 31 + text.charCodeAt(i)) % 100000
  const values: number[] = []
  for (let i = 0; i < BAR_COUNT; i++) {
    seed = (seed * 1103515245 + 12345) % 2147483648
    const random = seed / 2147483648
    const envelope = Math.pow(Math.sin((Math.PI * (i + 1)) / (BAR_COUNT + 1)), 0.55)
    values.push(0.18 + 0.82 * random * envelope)
  }
  return values
}

function formatTime(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '0:00'
  const total = Math.floor(value)
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}
</script>

<template>
  <div class="player">
    <audio
      ref="audioEl"
      :src="result.url"
      preload="metadata"
      @loadedmetadata="onLoadedMetadata"
      @canplay="onCanPlay"
      @timeupdate="onTimeUpdate"
      @play="playing = true"
      @pause="playing = false"
      @ended="playing = false"
    />

    <div class="player-main">
      <button
        class="play-button"
        :class="{ playing }"
        type="button"
        :aria-label="playing ? '暂停' : '播放'"
        @click="toggle"
      >
        <svg v-if="!playing" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M8 5.5v13a1 1 0 0 0 1.53.85l10-6.5a1 1 0 0 0 0-1.7l-10-6.5A1 1 0 0 0 8 5.5z" />
        </svg>
        <svg v-else viewBox="0 0 24 24" aria-hidden="true">
          <rect x="6" y="4" width="4" height="16" rx="1.2" />
          <rect x="14" y="4" width="4" height="16" rx="1.2" />
        </svg>
      </button>

      <div class="player-body">
        <div
          ref="waveformEl"
          class="waveform"
          :class="{ 'is-playing': playing }"
          role="slider"
          tabindex="0"
          aria-label="播放进度"
          :aria-valuemin="0"
          :aria-valuemax="Math.round(duration)"
          :aria-valuenow="Math.round(time)"
          @click="onWaveClick"
          @keydown="onWaveKey"
        >
          <span
            v-for="(peak, index) in peaks"
            :key="index"
            class="wave-bar"
            :class="{ active: index / peaks.length < progress }"
            :style="{ height: `${Math.max(6, peak * 100)}%` }"
          />
        </div>

        <div class="player-meta">
          <span class="time">{{ formatTime(time) }}</span>
          <span class="time-sep">/</span>
          <span class="time">{{ formatTime(duration) }}</span>
          <span class="player-spacer" />
          <label class="volume" title="音量">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 9v6h4l5 4V5L8 9H4zm12.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4z" />
            </svg>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              :value="volume"
              aria-label="音量"
              @input="onVolume"
            />
          </label>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.player {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.player-main {
  display: flex;
  align-items: center;
  gap: 14px;
}

.play-button {
  flex: 0 0 auto;
  width: 46px;
  height: 46px;
  border: 0;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: #1a0f0b;
  background: linear-gradient(135deg, #ffb26b, #ff6b78);
  box-shadow: 0 10px 30px -8px rgba(255, 107, 120, 0.7);
  cursor: pointer;
  transition:
    transform 0.18s ease,
    box-shadow 0.18s ease;
}

.play-button:hover {
  transform: translateY(-1px) scale(1.03);
  box-shadow: 0 14px 34px -8px rgba(255, 107, 120, 0.85);
}

.play-button:active {
  transform: scale(0.97);
}

.play-button svg {
  width: 22px;
  height: 22px;
  fill: currentColor;
}

.play-button.playing {
  color: #ffd9c9;
  background: rgba(255, 255, 255, 0.09);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12);
}

.player-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.waveform {
  display: flex;
  align-items: center;
  gap: 2px;
  height: 46px;
  padding: 2px 0;
  cursor: pointer;
  border-radius: 8px;
  outline: none;
}

.waveform:focus-visible {
  box-shadow: 0 0 0 2px rgba(255, 138, 92, 0.35);
}

.wave-bar {
  flex: 1;
  min-width: 2px;
  border-radius: 99px;
  background: rgba(255, 255, 255, 0.16);
  transition:
    background 0.15s linear,
    transform 0.15s ease;
  transform-origin: center;
}

.wave-bar.active {
  background: linear-gradient(180deg, #ffb26b, #ff6b78);
}

.waveform.is-playing .wave-bar.active {
  animation: bar-pulse 1.6s ease-in-out infinite;
}

@keyframes bar-pulse {
  0%,
  100% {
    transform: scaleY(1);
  }
  50% {
    transform: scaleY(0.82);
  }
}

.player-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.time-sep {
  opacity: 0.45;
}

.player-spacer {
  flex: 1;
}

.volume {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--muted);
}

.volume svg {
  width: 15px;
  height: 15px;
  fill: currentColor;
  opacity: 0.8;
}

.volume input {
  width: 68px;
  accent-color: var(--accent);
}
</style>
