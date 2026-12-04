import type { TtsApi } from '../shared/types'

declare global {
  interface Window {
    api: TtsApi
  }
}

export {}
