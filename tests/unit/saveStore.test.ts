import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BALANCE } from '@shared/balance'
import { xpForNextLevel } from '@shared/mons'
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

  it('fills in levels, favourites and counts, and repairs junk', () => {
    const save = normalizeSave(
      {
        version: 1,
        caught: { kirby: 4, elmo: 'lots', bogus: 9, chao: -2 },
        stats: { released: 'many' },
        mons: [
          { uid: 'a', speciesId: 'kirby', hp: 100 },
          {
            uid: 'b',
            speciesId: 'elmo',
            level: 'high',
            xp: -5,
            focusSeconds: 'forever',
            favorite: 'yes'
          },
          { uid: 'c', speciesId: 'kirby', level: 999, xp: 50, hp: 999, maxHp: 1e9 },
          { uid: 'd', speciesId: 'chao', level: 3.4, xp: 10_000, favorite: true },
          { uid: 'e', speciesId: 'nugget', level: 5 }
        ]
      },
      NOW,
      uidFactory()
    )
    const [a, b, c, d, e] = save.mons
    expect(a).toMatchObject({ level: 1, xp: 0, focusSeconds: 0, favorite: false, maxHp: 100 })
    expect(b).toMatchObject({ level: 1, xp: 0, focusSeconds: 0, favorite: false })
    // At the cap there is no next level to save XP toward.
    expect(c).toMatchObject({ level: BALANCE.maxLevel, xp: 0 })
    // XP is progress into the current level, so it stops one short of the next.
    expect(d).toMatchObject({ level: 3, xp: xpForNextLevel(3) - 1, favorite: true })
    // Missing max HP is worked out from the level.
    expect(e).toMatchObject({ level: 5, maxHp: 140, hp: 140 })
    expect(save.stats.released).toBe(0)
    // Junk counts go; a species is never counted fewer times than it is owned.
    expect(save.caught).toEqual({ kirby: 4, elmo: 1, chao: 1, nugget: 1 })
  })

  describe('saves from before levels', () => {
    const record = (
      id: string,
      partnerUid: string,
      outcome: string,
      focusedSeconds: number
    ): Record<string, unknown> => ({ id, partnerUid, outcome, focusedSeconds, endedAt: NOW })

    const legacy = (): Record<string, unknown> => ({
      version: 1,
      partnerUid: 'a',
      discovered: ['nugget', 'kirby', 'goku'],
      mons: [
        { uid: 'a', speciesId: 'nugget', hp: 60, sessionsCompleted: 2 },
        { uid: 'b', speciesId: 'kirby', hp: 100 },
        { uid: 'c', speciesId: 'kirby', hp: 0, diedAt: NOW - 1000 }
      ],
      history: [
        record('1', 'a', 'completed', 1500),
        record('2', 'a', 'gave-up', 600),
        record('3', 'a', 'completed', 1500),
        record('4', 'c', 'failed', 300),
        record('5', 'b', 'completed', 60 * 60),
        record('6', 'a', 'cancelled', 900),
        record('7', 'gone', 'completed', 1500)
      ]
    })

    it('earns back the XP and time together that their history shows, without healing', () => {
      const save = normalizeSave(legacy(), NOW, uidFactory())
      const [a, b, c] = save.mons
      // Two completed 25-minute sessions: 70 XP, so level 2 with 40 toward level 3.
      expect(a).toMatchObject({ level: 2, xp: 40, maxHp: 110, hp: 60, focusSeconds: 3600 })
      // One completed hour: 70 XP too, and a full HP bar that doesn't grow to the new max.
      expect(b).toMatchObject({ level: 2, xp: 40, maxHp: 110, hp: 100, focusSeconds: 3600 })
      // A failed session still counts as time together, but earns no XP.
      expect(c).toMatchObject({ level: 1, xp: 0, focusSeconds: 300, hp: 0 })
    })

    it('counts catches from the collection and the Nuggetdex', () => {
      const save = normalizeSave(legacy(), NOW, uidFactory())
      expect(save.caught).toEqual({ nugget: 1, kirby: 2, goku: 1 })
    })

    it('only does it once', () => {
      const once = normalizeSave(legacy(), NOW, uidFactory())
      const twice = normalizeSave(JSON.parse(JSON.stringify(once)), NOW, uidFactory())
      expect(twice).toEqual(once)
    })

    it('counts a Nugget that wanders in while loading', () => {
      const save = normalizeSave(
        { version: 1, mons: [{ uid: 'a', speciesId: 'nugget', hp: 0, diedAt: NOW }] },
        NOW,
        uidFactory('new')
      )
      expect(save.partnerUid).toBe('new-1')
      expect(save.caught).toEqual({ nugget: 2 })
    })
  })

  describe('Nuggetdex dates', () => {
    it('keeps valid dates and drops junk or species not in the Nuggetdex', () => {
      const save = normalizeSave(
        {
          version: 1,
          discovered: ['nugget', 'kirby', 'elmo', 'chao'],
          discoveredAt: { nugget: NOW - 9000, kirby: 'yesterday', elmo: -5, goku: NOW, bogus: 1 },
          mons: [{ uid: 'a', speciesId: 'nugget', obtainedAt: NOW - 1000 }]
        },
        NOW,
        uidFactory()
      )
      expect(save.discoveredAt).toEqual({ nugget: NOW - 9000 })
    })

    it('dates older saves by the oldest copy still owned, fallen ones included', () => {
      const save = normalizeSave(
        {
          version: 1,
          discovered: ['nugget', 'kirby', 'goku', 'elmo'],
          mons: [
            { uid: 'a', speciesId: 'nugget', obtainedAt: NOW - 5000 },
            { uid: 'b', speciesId: 'kirby', obtainedAt: NOW - 2000 },
            { uid: 'c', speciesId: 'kirby', hp: 0, diedAt: NOW, obtainedAt: NOW - 4000 },
            // No date of its own, so it says nothing about when elmo was found.
            { uid: 'd', speciesId: 'elmo' }
          ]
        },
        NOW,
        uidFactory()
      )
      // goku was released long ago and elmo's only copy is undated: neither gets today's date.
      expect(save.discoveredAt).toEqual({ nugget: NOW - 5000, kirby: NOW - 4000 })
      // Only once: elmo's copy was given today's date on load, which must not date elmo later.
      const again = normalizeSave(JSON.parse(JSON.stringify(save)), NOW + 1000, uidFactory())
      expect(again.discoveredAt).toEqual(save.discoveredAt)
    })

    it('keeps dates through a save and reload', () => {
      const store = makeStore()
      store.load()
      store.update((d) => {
        d.discovered.push('kirby')
        d.discoveredAt.kirby = NOW + 1234
      })
      const reloaded = makeStore()
      reloaded.load()
      expect(reloaded.get().discoveredAt).toEqual({ nugget: NOW, kirby: NOW + 1234 })
    })
  })

  it('keeps catch counts and levels through a save and reload', () => {
    const store = makeStore()
    store.load()
    store.update((d) => {
      d.caught.nugget = 3
      d.mons[0].level = 4
      d.mons[0].xp = 7
      d.mons[0].favorite = true
    })
    const reloaded = makeStore()
    reloaded.load()
    expect(reloaded.get().caught).toEqual({ nugget: 3 })
    expect(reloaded.get().mons[0]).toMatchObject({ level: 4, xp: 7, favorite: true })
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

describe('Lv X max HP migration', () => {
  it('raises a maxed Nuggetmon from the old 190 to 200, and its HP with it', () => {
    const save = normalizeSave(
      {
        mons: [
          { uid: 'a', speciesId: 'nugget', level: 10, maxHp: 190, hp: 150 },
          { uid: 'b', speciesId: 'kirby', level: 10, maxHp: 190, hp: 0, diedAt: 1 }
        ],
        caught: {}
      },
      NOW,
      uidFactory()
    )
    expect(save.mons[0]).toMatchObject({ maxHp: 200, hp: 160 })
    expect(save.mons[1]).toMatchObject({ maxHp: 200, hp: 0 })
  })
})

describe('swapped species', () => {
  it('turns an old Chill Guy into a Poop Spike, keeping the dex entry and catch count', () => {
    const save = normalizeSave(
      {
        mons: [{ uid: 'c', speciesId: 'chill-guy', nickname: 'Chillin', level: 3 }],
        discovered: ['nugget', 'chill-guy'],
        caught: { nugget: 1, 'chill-guy': 2 },
        discoveredAt: { 'chill-guy': 5 }
      },
      NOW,
      uidFactory()
    )
    expect(save.mons[0]).toMatchObject({ speciesId: 'poop-spike', nickname: 'Chillin', level: 3 })
    expect(save.discovered).toContain('poop-spike')
    expect(save.discovered).not.toContain('chill-guy')
    expect(save.caught['poop-spike']).toBe(2)
    expect(save.discoveredAt['poop-spike']).toBe(5)
  })
})
