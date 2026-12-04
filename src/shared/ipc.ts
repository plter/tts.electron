/** IPC channel names, shared by main and preload. */
export const IPC = {
  settingsGet: 'settings:get',
  settingsSave: 'settings:save',
  dialogPick: 'dialog:pick',
  cliDetect: 'audiocpp:detect',
  ttsSynthesize: 'audiocpp:synthesize',
  ttsCancel: 'audiocpp:cancel',
  ttsSaveAudio: 'audiocpp:save-audio',
  appInfo: 'app:info',
  openExternal: 'app:open-external',
  logEvent: 'audiocpp:log',
  stateEvent: 'audiocpp:state'
} as const

/** Custom scheme used to stream generated WAV files to the renderer. */
export const MEDIA_SCHEME = 'tts-media'
