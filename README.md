# Nuggetmon

**A desktop focus timer with a gacha twist.** Pick the apps you're supposed to be working in, start a session, and your partner Nuggetmon keeps an eye on you. Stay on task and you earn nuggets to spend on capsules full of new Nuggetmon. Wander off and your partner warns you, then starts losing HP. If its HP hits zero, it's gone for good.

![A focus session in progress](docs/screenshots/session.png)

## How it plays

1. **Pick your productive apps.** Nuggetmon lists the apps you have open. Tick the ones that count as work. Installed web apps (like Netflix or Instagram from the Microsoft Store) show up as their own apps, with their own icons, not as the browser behind them. Any app can be narrowed to windows whose title contains certain words (for example `docs, github`).
2. **Start a focus session** with your partner Nuggetmon: 25 minutes by default, or pick 15 or 50, or type your own length. The setup screen sums up the rules in one line, and warns you when your partner is too weak to survive giving up.
3. **Stay on task.** Every 15 seconds in an allowed app puts 5 nuggets _at stake_. A fully focused 25 minutes is about 500 nuggets, enough for five capsules.
4. **Finish the session to get paid.** The stake is paid out only if you complete the session, plus a **+25% perfect-focus bonus** if your partner never had to warn you. Your partner also heals 20 HP and earns XP. Once a day, each Nuggetmon also pays a **partner bonus** of 100 nuggets × its level (1,000 at Lv X) for a session you finish together with at least 10 minutes of focus. It recharges at midnight; each Collection card shows a check while it's ready, or a countdown until it is.
5. **Spend nuggets at the capsule machine.** Each pull is 100 nuggets and gives you one of 64 Nuggetmon, rated Common, Rare, Epic or Legendary. The rarer the capsule, the bigger the build-up. The red **×1** button pulls one; with nuggets saved up, the gold **×N** button opens up to 10 at once. Duplicates are separate friends with their own HP, so they double as spare lives.
6. **Grow your team.** Every focused minute and finished session earns your partner XP. Each level adds 10 max HP and heals a quarter of it, up to level 10, shown as a rainbow **Lv X**, which jumps to a round 200 max HP. In the Collection you can sort your team, mark favourites, nickname anyone (you're offered a nickname as soon as you catch one), open a card with each Nuggetmon's history, and release spares for a few nuggets, one at a time or several at once. Your partner and favourites are never released by accident. Open any species in the Nuggetdex to see its art up close, when you first registered it and how many you've caught.

**Shortcuts:** <kbd>Ctrl</kbd>+<kbd>Enter</kbd> starts a session. At the capsule machine, <kbd>Space</kbd> pulls, then skips straight to the reveal. The other tabs stay locked until the capsule is open. <kbd>Ctrl</kbd>+<kbd>M</kbd> mutes from anywhere. <kbd>F1</kbd> opens a short how-to-play guide, which is also behind the **?** button in the header.

**Sound:** background music plays on a loop. The machine rattles as you pull, with its clunk timed to the capsule landing, and capsules pop open with a sound. The speaker button in the header sets the volume.

### Accountability

| What you do                                                                             | What happens                                                                                                             |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Use an allowed app                                                                      | Nuggets accrue and suspicion fades, one second per second                                                                |
| Use Nuggetmon itself, the taskbar or Start, step away (idle 5+ min), or lock the screen | Nothing. The time neither earns nor hurts, and a running warning pauses where it is                                      |
| Use anything else for ~10 s                                                             | A **"&lt;Name&gt; is watching you!!"** popup appears in the corner of your screen, with a quiet system notification      |
| ...for ~20 s                                                                            | Your partner **loses 5 HP**, then 5 more every 5 s, until you return. A system notification tells you it started         |
| Partner hits 0 HP                                                                       | It **dies permanently** and moves to the Memorial, which remembers what did it. The session fails and the stake is lost  |
| Give up                                                                                 | Free in the first 30 s. After that it costs **25 HP** and the stake. Closing or crashing mid-session counts as giving up |

The popup and the session screen both count down to the next HP loss. Switching back to work hides the popup and stops the damage immediately. Suspicion fades only as fast as it built up, though, so flicking back to work for a second doesn't reset it: slip again soon after a long lapse and the warning, or the HP loss, comes sooner. While it lingers, the session screen says what a slip would cost and counts down until your partner is calm again. A partner too weak to survive giving up is flagged as fragile on the setup screen, which offers your healthiest spare instead, and Nuggetmon says so again before you confirm a give-up. When a partner dies, your healthiest Nuggetmon steps up. If none are left, a fresh Nugget wanders in so you can keep playing.

<p>
  <img src="docs/screenshots/overlay.png" alt="The warning popup" width="300" />
  <img src="docs/screenshots/capsule-reveal.png" alt="Opening a capsule" width="480" />
</p>

<p>
  <img src="docs/screenshots/multi-pull.png" alt="Opening four capsules at once" width="480" />
  <img src="docs/screenshots/nuggetdex.png" alt="The Nuggetdex" width="480" />
</p>

Every number above lives in [`src/shared/balance.ts`](src/shared/balance.ts) if you want to re-tune the game.

## Getting started

Requires **Node.js 22.12+** and npm.

```sh
npm install
npm run dev
```

Active-window tracking uses [`get-windows`](https://github.com/sindresorhus/get-windows), which ships prebuilt binaries for Windows and macOS. There's nothing to compile.

**Platform notes**

- **Windows:** works out of the box.
- **macOS:** grant Nuggetmon _Screen Recording_ permission so it can read window titles (needed for per-app title keywords).
- **Linux:** X11 only, and it needs `xprop` and `xwininfo` installed. Wayland doesn't let apps see which window is active.

## Scripts

| Command                                                 | What it does                                                                             |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `npm run dev`                                           | Run with hot reload                                                                      |
| `npm run build`                                         | Typecheck and build to `out/`                                                            |
| `npm start`                                             | Preview the production build                                                             |
| `npm test`                                              | Unit and integration tests (Vitest)                                                      |
| `npm run test:e2e`                                      | Build, then drive the real app with Playwright                                           |
| `npm run typecheck` / `npm run lint` / `npm run format` | Code quality                                                                             |
| `npm run dist`                                          | Package an installer into `dist/` (NSIS on Windows, DMG on macOS, AppImage/deb on Linux) |
| `npm run dist:dir`                                      | Package without an installer, which is quicker for testing                               |

### Developer knobs (dev builds only)

Packaged builds ignore all of these, so they can't be used to cheat.

| Env var                                       | Effect                                                                                                   |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `NUGGETMON_TIME_SCALE=60`                     | Sessions and the warning timers run 60× faster                                                           |
| `NUGGETMON_FAKE_ACTIVE_APP=fake:focus-app`    | Pretend a fake app is always in front                                                                    |
| `NUGGETMON_FAKE_ACTIVE_APP=@path/to/file.txt` | The file's contents (`fake:focus-app` or `fake:distraction`) name the app in front, re-read every second |
| `NUGGETMON_USER_DATA=path`                    | Use a different save folder                                                                              |
| `NUGGETMON_RNG_SEED=43`                       | Capsule pulls follow a fixed sequence (seed 43 opens with a legendary)                                   |

Dev builds also have a **Developer** menu: grant nuggets, heal everyone, hurt your partner, open the save folder, or reset your save.

## How it's built

**Electron 45 + electron-vite + React 19 + TypeScript.** The main process owns all game state. The UI is a sandboxed renderer that receives a fresh snapshot whenever something changes and sends commands back over a small, validated IPC API.

```
src/
├─ shared/            Shared by main and renderer
│  ├─ balance.ts      Every tuning number
│  ├─ roster.ts       The 64 Nuggetmon and their rarities
│  ├─ mons.ts         Names, partner order, XP, daily bonus and release rules
│  ├─ danger.ts       Countdowns to the next HP loss and to calm again
│  ├─ types.ts        Save file, session and view types
│  ├─ ipc.ts          IPC channel names and the window.nuggetmon API
│  └─ util.ts         Clamping, keyword parsing and time formatting
├─ main/              Electron main process
│  ├─ game/           Pure game logic (no Electron imports; unit tested)
│  │  ├─ classify.ts    Is the active window on-task, off-task or neutral?
│  │  ├─ session.ts     Session reducer: suspicion, warnings, damage, completion
│  │  ├─ rules.ts       Payouts, healing, levels, death, partners, release
│  │  └─ gacha.ts       Capsule pulls and rarity odds
│  ├─ session/        The half-second tick loop that drives a session
│  ├─ store/          JSON save file: validation, corrupt-file backup, atomic writes
│  ├─ tracking/       Active-window source (get-windows), web apps, shell windows, app picker list
│  ├─ windows/        Main window and the always-on-top warning popup
│  ├─ view.ts         Builds the snapshot the UI draws from
│  ├─ menu.ts         Edit and zoom menus, plus the Developer menu in dev builds
│  ├─ ipc.ts          Command handlers
│  └─ index.ts        App lifecycle
├─ preload/           The window.nuggetmon bridge
└─ renderer/          React UI (index.html = app, overlay.html = warning popup)
   └─ public/         Nuggetmon art, UI images and audio
tests/
├─ unit/              Game rules, levels and release, session reducer, danger countdowns,
│                     gacha, save store and migration, window classification, session
│                     controller, sound settings and timing
└─ e2e/               Playwright: first-time player flow, the warn → hurt → recover loop,
                      fatal give-ups and off-task deaths, the partner picker at the
                      smallest window, multi-pull with keyboard control, reduced motion,
                      portrait framing, the sound controls, the collection (sorting,
                      favourites, release), details cards, nicknames and the how-to-play
                      guide
```

- **Save file:** `save.json` in the app's user-data folder (`%APPDATA%\Nuggetmon` on Windows). An unreadable save is backed up next to it and a fresh one is started.
- **Single instance:** only one copy runs at a time, so two trackers can't fight over the save.
- **Session timing:** a session is timed in _tracked_ seconds, so sleeping the laptop doesn't eat (or fast-forward) your session.

## Credits

Built at a hackathon in January 2025 by Tyler Yih, Angela Li, Eric Zhang, Ethan and baglasaga, and rebuilt from the ground up in 2026. Nugget, the capsule machine and the UI art are original. The rest of the roster is fan tribute to characters owned by their respective creators, so this is a personal, non-commercial project.
