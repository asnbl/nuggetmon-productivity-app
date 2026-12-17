import type { AllowedApp, SaveData } from '@shared/types'
import { createInitialSave } from '../../src/main/game/rules'

export const NOW = new Date(2026, 10, 6, 10, 0, 0).getTime()

export function uidFactory(prefix = 'uid'): () => string {
  let n = 0
  return () => `${prefix}-${++n}`
}

export const CODE_APP: AllowedApp = {
  key: 'c:\\program files\\vscode\\code.exe',
  name: 'Visual Studio Code',
  path: 'C:\\Program Files\\VSCode\\Code.exe',
  keywords: []
}

export function freshSave(overrides: Partial<SaveData> = {}): SaveData {
  const save = createInitialSave(NOW, uidFactory('mon'))
  return { ...save, allowlist: [CODE_APP], ...overrides }
}
