/// <reference types="vite/client" />

import type { NuggetmonApi } from '@shared/ipc'

declare global {
  interface Window {
    nuggetmon: NuggetmonApi
  }
}

export {}
