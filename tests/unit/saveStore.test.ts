import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SaveStore, normalizeSave } from '../../src/main/store/saveStore'
import { NOW, uidFactory } from './helpers'

let dir: string
let file: string

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuggetmon-test-'))
  file = path.join(dir, 'save.json')
})

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true })
})

const makeStore = (): SaveStore =>
  new SaveStore(file, { now: () => NOW, makeUid: uidFactory(), writeDelayMs: 0 })

describe('SaveStore', () => {
  it('creates a fresh save on first launch', () => {
    const store = makeStore()
    expect(store.load()).toBe('fresh')
    expect(fs.existsSync(file)).toBe(true)
    expect(store.get().mons[0].speciesId).toBe('nugget')
  })

  it('persists updates and reloads them', () => {
    const store = makeStore()
    store.load()
    store.update((d) => {
      d.nuggets = 4321
    })
    const reloaded = makeStore()
    expect(reloaded.load()).toBe('loaded')
    expect(reloaded.get().nuggets).toBe(4321)
    expect(fs.existsSync(`${file}.tmp`)).toBe(false)
  })

  it('does not commit an update that throws', () => {
    const store = makeStore()
    store.load()
    expect(() =>
      store.update((d) => {
        d.nuggets = 999
        throw new Error('nope')
      })
    ).toThrow('nope')
    expect(store.get().nuggets).toBe(100)
  })

  it('notifies subscribers on change', () => {
    const store = makeStore()
    store.load()
    let calls = 0
    store.subscribe(() => calls++)
    store.update((d) => {
      d.nuggets += 1
    })
    expect(calls).toBe(1)
  })

  it('backs up a corrupt save instead of crashing', () => {
    fs.writeFileSync(file, '{ this is not json')
    const store = makeStore()
    expect(store.load()).toBe('recovered-corrupt')
    const backups = fs.readdirSync(dir).filter((f) => f.includes('.corrupt-'))
    expect(backups).toHaveLength(1)
    expect(fs.readFileSync(path.join(dir, backups[0]), 'utf8')).toBe('{ this is not json')
    expect(store.get().nuggets).toBe(100)
  })
})

describe('normalizeSave', () => {
  it('keeps what it can and repairs the rest', () => {
    const save = normalizeSave(
      {
        version: 1,
        nuggets: -50,
        mons: [
          { uid: 'a', speciesId: 'kirby', hp: 500, maxHp: 100 },
          { uid: 'b', speciesId: 'not-a-real-mon', hp: 100 },
          { uid: 'c', speciesId: 'elmo', hp: 0 },
          'garbage'
        ],
        partnerUid: 'c',
        discovered: ['nugget', 'bogus'],
        settings: { focusMinutes: 100000 }
      },
      NOW,
      uidFactory()
    )
    expect(save.nuggets).toBe(0)
    expect(save.mons.map((m) => m.uid)).toEqual(['a', 'c'])
    expect(save.mons[0].hp).toBe(100)
    // A Nuggetmon with 0 HP is dead, so the partner moves to the survivor.
    expect(save.mons[1].diedAt).toBe(NOW)
    expect(save.partnerUid).toBe('a')
    expect(save.discovered.sort()).toEqual(['elmo', 'kirby', 'nugget'])
    expect(save.settings.focusMinutes).toBe(180)
  })

  it('keeps how a Nuggetmon died, and drops a fate that is broken or belongs to the living', () => {
    const save = normalizeSave(
      {
        version: 1,
        mons: [
          {
            uid: 'a',
            speciesId: 'kirby',
            hp: 0,
            diedAt: NOW,
            fate: { outcome: 'failed', app: 'Steam' }
          },
          { uid: 'b', speciesId: 'elmo', hp: 0, diedAt: NOW, fate: { outcome: 'exploded' } },
          { uid: 'c', speciesId: 'elmo', hp: 0, diedAt: NOW },
          { uid: 'd', speciesId: 'nugget', hp: 80, fate: { outcome: 'gave-up', app: null } }
        ]
      },
      NOW,
      uidFactory()
    )
    expect(save.mons.map((m) => m.fate)).toEqual([
      { outcome: 'failed', app: 'Steam' },
      null,
      null,
      null
    ])
  })

  it('rejects data from a newer, unknown save version', () => {
    expect(() => normalizeSave({ version: 2 }, NOW, uidFactory())).toThrow(/version/)
  })
})

describe('normalizeSave allowlist keys', () => {
  const DISCORD = 'c:\\users\\me\\appdata\\local\\discord\\discord.exe'
  const SPOTIFY =
    'c:\\program files\\windowsapps\\spotifyab.spotifymusic__zpdnekdrzrea0\\spotify.exe'

  it('drops version folders, so apps saved before an update still match', () => {
    const save = normalizeSave(
      {
        version: 1,
        allowlist: [
          {
            key: 'c:\\users\\me\\appdata\\local\\discord\\app-1.0.9273\\discord.exe',
            name: 'Discord',
            path: 'C:\\Users\\me\\AppData\\Local\\Discord\\app-1.0.9273\\Discord.exe',
            keywords: []
          },
          {
            key: 'c:\\program files\\windowsapps\\spotifyab.spotifymusic_1.2.3.0_x64__zpdnekdrzrea0\\spotify.exe',
            name: 'Spotify',
            path: null,
            keywords: ['podcast']
          },
          { key: 'c:\\program files\\vscode\\code.exe', name: 'Code', path: null, keywords: [] }
        ]
      },
      NOW,
      uidFactory()
    )
    expect(save.allowlist.map((a) => a.key)).toEqual([
      DISCORD,
      SPOTIFY,
      'c:\\program files\\vscode\\code.exe'
    ])
    expect(save.allowlist[1].keywords).toEqual(['podcast'])
  })

  it('merges two versions of an app into one entry that still allows what either did', () => {
    const save = normalizeSave(
      {
        version: 1,
        allowlist: [
          {
            key: 'c:\\users\\me\\appdata\\local\\discord\\app-1.0.9273\\discord.exe',
            name: 'Discord',
            path: null,
            keywords: ['study']
          },
          'garbage',
          {
            key: 'c:\\users\\me\\appdata\\local\\discord\\app-1.0.9301\\discord.exe',
            name: 'Discord',
            path: null,
            keywords: []
          }
        ]
      },
      NOW,
      uidFactory()
    )
    // The newer entry had no keywords, so every Discord window was allowed; it still is.
    expect(save.allowlist).toEqual([{ key: DISCORD, name: 'Discord', path: null, keywords: [] }])
  })

  it('unions keywords when every collapsed entry has some', () => {
    const entry = (version: string, keywords: string[]): Record<string, unknown> => ({
      key: `c:\\users\\me\\appdata\\local\\discord\\app-${version}\\discord.exe`,
      name: 'Discord',
      path: null,
      keywords
    })
    const save = normalizeSave(
      { version: 1, allowlist: [entry('1.0.1', ['study']), entry('1.0.2', ['study', 'work'])] },
      NOW,
      uidFactory()
    )
    expect(save.allowlist).toEqual([
      { key: DISCORD, name: 'Discord', path: null, keywords: ['study', 'work'] }
    ])
  })
})
