<script setup lang="ts">
import { onMounted, ref } from 'vue'
import AppHeader from './components/AppHeader.vue'
import AudioResult from './components/AudioResult.vue'
import ComposerPanel from './components/ComposerPanel.vue'
import LogConsole from './components/LogConsole.vue'
import SettingsDrawer from './components/SettingsDrawer.vue'
import { initTts, useTts } from './composables/useTts'

const settingsOpen = ref(false)
const { error } = useTts()

onMounted(() => {
  void initTts()
})
</script>

<template>
  <div class="app-shell">
    <div class="ambient" aria-hidden="true">
      <span class="glow glow-a" />
      <span class="glow glow-b" />
    </div>

    <AppHeader @open-settings="settingsOpen = true" />

    <Transition name="alert">
      <div v-if="error" class="alert alert-error" role="alert">
        <div class="alert-mark" aria-hidden="true">!</div>
        <pre class="alert-copy">{{ error }}</pre>
        <button class="alert-close" type="button" aria-label="关闭提示" @click="error = ''">
          <svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18" /></svg>
        </button>
      </div>
    </Transition>

    <main class="workspace">
      <ComposerPanel @open-settings="settingsOpen = true" />
      <AudioResult @open-settings="settingsOpen = true" />
    </main>

    <LogConsole />
    <SettingsDrawer v-model:open="settingsOpen" />
  </div>
</template>

<style scoped>
.app-shell {
  position: relative;
  height: 100vh;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  isolation: isolate;
}

.ambient {
  position: fixed;
  inset: 0;
  z-index: -1;
  overflow: hidden;
  pointer-events: none;
}

.glow {
  position: absolute;
  border-radius: 50%;
  filter: blur(120px);
  opacity: 0.5;
}

.glow-a {
  width: 620px;
  height: 620px;
  top: -280px;
  left: -160px;
  background: radial-gradient(circle, rgba(255, 122, 89, 0.3), transparent 65%);
}

.glow-b {
  width: 700px;
  height: 700px;
  right: -260px;
  bottom: -380px;
  background: radial-gradient(circle, rgba(84, 126, 255, 0.18), transparent 65%);
}

.alert {
  flex: 0 0 auto;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  margin: 16px 28px 0;
  padding: 13px 14px;
  border-radius: 12px;
  font-size: 12.5px;
}

.alert-error {
  border: 1px solid rgba(255, 107, 107, 0.25);
  background: rgba(255, 107, 107, 0.08);
  color: #ffb3b3;
}

.alert-mark {
  flex: 0 0 auto;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 12px;
  font-weight: 700;
  color: #210b0b;
  background: #ff8a8a;
}

.alert-copy {
  flex: 1;
  margin: 0;
  padding-top: 2px;
  max-height: 110px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: var(--mono);
  font-size: 11.5px;
  line-height: 1.65;
}

.alert-close {
  flex: 0 0 auto;
  width: 26px;
  height: 26px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: currentColor;
  opacity: 0.7;
  cursor: pointer;
}

.alert-close:hover {
  opacity: 1;
  background: rgba(255, 255, 255, 0.06);
}

.alert-close svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
}

.alert-enter-active,
.alert-leave-active {
  transition:
    opacity 0.18s ease,
    transform 0.18s ease;
}

.alert-enter-from,
.alert-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

@media (max-width: 720px) {
  .alert {
    margin: 12px 16px 0;
  }
}
</style>
