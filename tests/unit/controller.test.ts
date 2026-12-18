import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { BALANCE } from '@shared/balance'
import type { OverlayView } from '@shared/types'
import type { WindowSnapshot } from '../../src/main/game/classify'
import { createSession } from '../../src/main/game/session'
import { SessionController, type ControllerHooks } from '../../src/main/session/controller'
import { SaveStore } from '../../src/main/store/saveStore'
import { CODE_APP, NOW, uidFactory } from './helpers'

const CODE: WindowSnapshot = {
  title: 'index.ts - Visual Studio Code',
  appKey: CODE_APP.key,
  appName: 'Visual Studio Code',
  appPath: CODE_APP.path,
  processId: 10
}
const GAME: WindowSnapshot = {
  title: 'Totally not a game',
  appKey: 'c:\\games\\game.exe',
  appName: 'Game',
  appPath: 'C:\\Games\\game.exe',
  processId: 11
}

let dir: string
let store: SaveStore
let foreground: WindowSnapshot | undefined
let locked: boolean
let overlays: (OverlayView | null)[]
let notify: Mock<(title: string, body: string, options?: { silent?: boolean }) => void>
let escalated: Mock<() => void>
let hooks: ControllerHooks

function makeController(timeScale = 1): SessionController {
  return new SessionController({
    store,
    windows: { active: async () => foreground, list: async () => [] },
    isSelf: () => false,
    system: { isLocked: () => locked, idleSeconds: () => 0 },
    now: () => Date.now(),
    makeUid: uidFactory('c'),
    timeScale,
    hooks
  })
}

const lastOverlay = (): OverlayView | null => overlays[overlays.length - 1] ?? null
const partner = (): ReturnType<SaveStore['get']>['mons'][number] =>
  store.get().mons.find((m) => m.uid === store.get().partnerUid)!

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuggetmon-ctrl-'))
  store = new SaveStore(path.join(dir, 'save.json'), {
    now: () => Date.now(),
    makeUid: uidFactory('mon'),
    writeDelayMs: 0
  })
  store.load()
  store.update((d) => {
    d.allowlist = [CODE_APP]
  })
  foreground = CODE
  locked = false
  overlays = []
  notify = vi.fn<(title: string, body: string, options?: { silent?: boolean }) => void>()
  escalated = vi.fn<() => void>()
  hooks = {
    changed: () => {},
    overlay: (view) => void overlays.push(view),
    progress: () => {},
    notify,
    escalated
  }
})

afterEach(() => {
  vi.useRealTimers()
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('SessionController', () => {
  it('pays out after a focused session and suggests a break', async () => {
    const controller = makeController()
    controller.startSession(1)
    expect(store.get().activeSession).not.toBeNull()

    await vi.advanceTimersByTimeAsync(61_000)

    const { lastResult, session } = controller.view()
    expect(session).toBeNull()
    expect(lastResult?.outcome).toBe('completed')
    // 60s focused → 20 nuggets + 5 perfect-focus bonus.
    expect(lastResult?.nuggetsEarned).toBe(25)
    expect(store.get().nuggets).toBe(BALANCE.startingNuggets + 25)
    expect(store.get().activeSession).toBeNull()
    expect(lastResult?.suggestedBreak).toBe('short')
    expect(notify).toHaveBeenCalledWith('Session complete!', expect.any(String))
  })

  it('warns, then hurts, then calms down when you get back to work', async () => {
    const controller = makeController()
    controller.startSession(25)
    foreground = GAME

    await vi.advanceTimersByTimeAsync(BALANCE.suspicionWarnAt * 1000)
    expect(lastOverlay()?.kind).toBe('warning')
    expect(lastOverlay()?.appName).toBe('Game')
    expect(lastOverlay()?.secondsToHurt).toBe(BALANCE.suspicionHurtAt - BALANCE.suspicionWarnAt)
    // The popup can't take focus, so a quiet notification says the same thing.
    expect(notify).toHaveBeenCalledWith(
      'Nugget is watching you!!',
      "Game isn't on your list. HP loss in 0:10.",
      { silent: true }
    )

    await vi.advanceTimersByTimeAsync((BALANCE.suspicionHurtAt - BALANCE.suspicionWarnAt) * 1000)
    expect(lastOverlay()?.kind).toBe('hurting')
    expect(escalated).toHaveBeenCalledTimes(1)
    expect(notify).toHaveBeenCalledWith(
      'Nugget is losing HP!',
      "Game isn't on your list. Get back to work!"
    )
    expect(lastOverlay()?.secondsToHurt).toBeNull()
    expect(lastOverlay()?.secondsToNextHit).toBe(BALANCE.secondsPerHit)
    // Damage is written to the save straight away, so a crash can't undo it.
    expect(partner().hp).toBe(BALANCE.maxHp - BALANCE.damagePerHit)

    foreground = CODE
    await vi.advanceTimersByTimeAsync(1000)
    expect(lastOverlay()).toBeNull()
    expect(controller.view().session?.bonusIntact).toBe(false)
  })

  it("says when a listed app's window misses its keywords, rather than calling it unlisted", async () => {
    store.update((d) => {
      d.allowlist = [{ ...CODE_APP, keywords: ['nuggetmon'] }]
    })
    const controller = makeController()
    controller.startSession(25)
    foreground = { ...CODE, title: 'notes.md - Visual Studio Code' }

    await vi.advanceTimersByTimeAsync(BALANCE.suspicionWarnAt * 1000)
    expect(lastOverlay()?.keywordMiss).toBe(true)
    expect(controller.view().session?.keywordMiss).toBe(true)
    expect(notify).toHaveBeenCalledWith(
      'Nugget is watching you!!',
      "This Visual Studio Code window doesn't match your keywords. HP loss in 0:10.",
      { silent: true }
    )

    foreground = GAME
    await vi.advanceTimersByTimeAsync(500)
    expect(lastOverlay()?.appName).toBe('Game')
    expect(lastOverlay()?.keywordMiss).toBe(false)
  })

  it('sends at most one warning notification while you flick in and out', async () => {
    const controller = makeController()
    controller.startSession(25)
    foreground = GAME
    await vi.advanceTimersByTimeAsync(BALANCE.suspicionWarnAt * 1000)
    for (let i = 0; i < 5; i++) {
      foreground = CODE
      await vi.advanceTimersByTimeAsync(1000)
      foreground = GAME
      await vi.advanceTimersByTimeAsync(1000)
    }
    const warnings = notify.mock.calls.filter(([title]) => title.includes('is watching you'))
    expect(warnings).toHaveLength(1)
    expect(controller.view().session?.alert).toBe('warning')
  })

  it('treats a locked screen as neutral (no damage while you are away)', async () => {
    const controller = makeController()
    controller.startSession(25)
    foreground = GAME
    locked = true
    await vi.advanceTimersByTimeAsync(120_000)
    expect(controller.view().session?.suspicion).toBe(0)
    expect(partner().hp).toBe(BALANCE.maxHp)
  })

  it('fails the session when the partner faints, and sends in a new Nugget', async () => {
    store.update((d) => {
      d.mons[0].hp = 10
    })
    const original = partner().uid
    const controller = makeController()
    controller.startSession(25)
    foreground = GAME

    // Hit on entering the hurt zone (20s) and again 5s later: 10 HP → 0.
    await vi.advanceTimersByTimeAsync((BALANCE.suspicionHurtAt + BALANCE.secondsPerHit + 1) * 1000)

    const result = controller.view().lastResult
    expect(result?.outcome).toBe('failed')
    expect(result?.died).toBe(true)
    expect(result?.newPartner?.wanderedIn).toBe(true)
    const fallen = store.get().mons.find((m) => m.uid === original)
    expect(fallen?.diedAt).not.toBeNull()
    expect(fallen?.fate).toEqual({ outcome: 'failed', app: 'Game' })
    expect(lastOverlay()?.kind).toBe('died')
    expect(lastOverlay()?.appName).toBe('Game')
    expect(notify).toHaveBeenCalledWith(
      'Nugget has left you...',
      'Lost to Game. The nuggets at stake were lost too.'
    )

    await vi.advanceTimersByTimeAsync(6000)
    expect(lastOverlay()).toBeNull()
  })

  it('cancels for free right after starting', async () => {
    const controller = makeController()
    controller.startSession(25)
    await vi.advanceTimersByTimeAsync(5000)
    expect(controller.giveUp(true)).toBe('cancelled')
    expect(controller.view().lastResult).toBeNull()
    expect(partner().hp).toBe(BALANCE.maxHp)
    expect(store.get().activeSession).toBeNull()
  })

  it('asks for a confirm when a free cancel arrives after the free window closed', async () => {
    const controller = makeController()
    controller.startSession(25)
    await vi.advanceTimersByTimeAsync((BALANCE.freeCancelSeconds + 1) * 1000)
    // The button still said "free" when it was clicked; nothing may happen without the confirm.
    expect(controller.giveUp(true)).toBe('needs-confirm')
    expect(controller.isSessionActive).toBe(true)
    expect(partner().hp).toBe(BALANCE.maxHp)
    // The confirmed give-up then costs HP as usual.
    expect(controller.giveUp()).toBe('gave-up')
    expect(partner().hp).toBe(BALANCE.maxHp - BALANCE.giveUpDamage)
  })

  it('runs faster with a dev time scale', async () => {
    const controller = makeController(60)
    controller.startSession(10)
    await vi.advanceTimersByTimeAsync(11_000)
    expect(controller.view().lastResult?.outcome).toBe('completed')
  })

  it('counts a session left over from a crash as interrupted', () => {
    store.update((d) => {
      d.activeSession = {
        ...createSession({
          id: 'old',
          now: NOW,
          plannedSeconds: 1500,
          partnerUid: d.partnerUid!,
          partnerHp: 100
        }),
        elapsedSeconds: 600,
        focusedSeconds: 600
      }
    })
    const controller = makeController()
    controller.recoverInterruptedSession()
    expect(controller.view().lastResult?.outcome).toBe('interrupted')
    expect(partner().hp).toBe(BALANCE.maxHp - BALANCE.giveUpDamage)
    expect(store.get().activeSession).toBeNull()
  })
})
