import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { detectEnvironment, type EnvInfo } from '@/services/env.service'
import { storageService } from '@/services/storage.service'
import type { BackendType } from '@/types/model'

export type Theme = 'dark' | 'light'

const SETTINGS_KEY = 'app-settings'

export interface AppSettings {
  theme: Theme
  preferredBackend: BackendType | 'auto'
  cameraIntervalMs: number
  enableToolCalling: boolean
}

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  preferredBackend: 'auto',
  cameraIntervalMs: 500,
  enableToolCalling: true,
}

export const useAppStore = defineStore('app', () => {
  const env = ref<EnvInfo | null>(null)
  const settings = ref<AppSettings>({ ...DEFAULT_SETTINGS })
  const online = ref(true)
  const pwaInstallPrompt = ref<BeforeInstallPromptEvent | null>(null)
  const detecting = ref(false)

  const isDark = computed(() => settings.value.theme === 'dark')
  const recommendedBackend = computed<BackendType | null>(() => {
    if (!env.value) return null
    return env.value.webgpu ? 'webgpu' : 'wasm'
  })

  async function init(): Promise<void> {
    if (detecting.value) return
    detecting.value = true
    try {
      env.value = await detectEnvironment()
      online.value = navigator.onLine
      const saved = await storageService.getSetting<AppSettings>(SETTINGS_KEY)
      if (saved) settings.value = { ...DEFAULT_SETTINGS, ...saved }
      applyTheme(settings.value.theme)
    } finally {
      detecting.value = false
    }
  }

  function applyTheme(theme: Theme): void {
    document.body.setAttribute('arco-theme', theme)
    const themeColor = theme === 'dark' ? '#0b0f14' : '#f7f8fa'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeColor)
  }

  async function updateSettings(partial: Partial<AppSettings>): Promise<void> {
    settings.value = { ...settings.value, ...partial }
    if (partial.theme) applyTheme(partial.theme)
    await storageService.setSetting(SETTINGS_KEY, settings.value)
  }

  function setOnline(value: boolean): void {
    online.value = value
  }

  function setPwaPrompt(event: BeforeInstallPromptEvent | null): void {
    pwaInstallPrompt.value = event
  }

  async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
    const prompt = pwaInstallPrompt.value
    if (!prompt) return 'unavailable'
    prompt.prompt()
    const choice = await prompt.userChoice
    pwaInstallPrompt.value = null
    return choice.outcome === 'accepted' ? 'accepted' : 'dismissed'
  }

  async function clearAllData(): Promise<void> {
    await storageService.clearAllData()
  }

  return {
    env,
    settings,
    online,
    pwaInstallPrompt,
    isDark,
    recommendedBackend,
    detecting,
    init,
    applyTheme,
    updateSettings,
    setOnline,
    setPwaPrompt,
    promptInstall,
    clearAllData,
  }
})
