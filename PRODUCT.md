# Product

## Platform

web

(An Electron desktop app. The UI is a web renderer, but it ships as an installed Windows program, not a website.)

## Users

Desk workers: developers, writers and other knowledge workers doing deep-work sessions on a PC. They know which apps their work happens in (an editor, a docs tab, a design tool) and they lose time to everything else. They want something with teeth that keeps them in those apps for a set block of time.

## Product Purpose

Nuggetmon is a focus timer that enforces itself. You list the apps that count as work, start a session, and your partner Nuggetmon watches the foreground window for the whole session. Staying on task earns nuggets, but they are paid only when the session is completed. Nuggets buy capsule pulls for more Nuggetmon to collect.

Success means two things:

- **It works.** It is a working, polished app the owner and other desk workers can actually use day to day.
- **It holds up as a portfolio piece.** The repository, README, screenshots and the running app have to stand up to someone evaluating the work. It is not a commercial product.

The project began as a January 2025 hackathon build and was rebuilt from scratch in November 2026.

## Positioning

The stakes are real, and they belong to something you care about. Off-task time doesn't just stop a timer. Your partner warns you from the corner of the screen, then starts losing HP, and at 0 HP it is gone for good. Rewards are paid only for finished sessions, so quitting early never pays. The reward is a growing collection, which gives every focused session something to keep. Tracking is per app (with optional window-title keywords for browsers) against the user's own allow-list, not a generic website blocker.

## Operating Context

- **Where it runs:** on the user's own Windows PC, alongside the apps they work in. During a session the Nuggetmon window is usually in the background and is only glanced at.
- **What appears during a session:** a warning popup in the bottom-right corner over other apps, a progress bar on the taskbar icon, a quiet system notification at the first warning, and louder ones when HP loss starts and when a session completes or fails.
- **When the main window is used:** between sessions, to set up a session (duration, allowed apps, partner), pull capsules, browse the collection and take breaks.
- **Rhythm:** Pomodoro-like. Sessions default to 25 minutes (1–180 allowed), with a 5-minute break after each and a 15-minute break every 4th session.
- **How people evaluate it:** through the GitHub repo. That means the README with its screenshots in `docs/screenshots/`, the source, and the tests.

## Capabilities and Constraints

**Confirmed functionality**

- Session setup:
  - Lists currently open apps, with their icons, to build the allow-list.
  - Per-app title keywords narrow a browser to particular tabs.
  - Flags a fragile partner (one a give-up would kill) and offers the healthiest spare instead.
- Classification, checked once per second:
  - **On task:** the foreground app is on the allow-list.
  - **Neutral:** Nuggetmon itself, being idle for 5+ minutes, or a locked screen. Neutral time neither earns nor hurts.
  - **Off task:** anything else.
- Suspicion meter:
  - Rises 1 per second off task, falls 1 per second on task, and holds still while neutral.
  - At about 10 it shows the "<Name> is watching you!!" popup.
  - At about 20 the partner loses 5 HP, then another 5 HP every 5 s.
  - Returning to work hides the popup and stops the damage immediately.
  - While suspicion lingers, the session screen says what the next slip would cost and counts down until the partner is calm again.
- Rewards:
  - 1 nugget goes _at stake_ per 15 s on task. It is paid only if the session completes.
  - A +25% perfect-focus bonus applies if the partner never had to warn you.
  - Completing a session heals the partner 20 HP.
- Failure:
  - At 0 HP the partner dies permanently, moves to the Memorial and the stake is lost.
  - Giving up is free in the first 30 s and costs 25 HP after that.
  - Closing the app, killing it or a crash mid-session counts as giving up.
  - When a give-up would kill the partner, the confirmation says so plainly.
  - When the partner dies, the healthiest survivor takes over. If every Nuggetmon is dead, a fresh Nugget "wanders in", so the player is never soft-locked.
- Capsule machine:
  - 100 nuggets per pull, which is about one fully focused 25-minute session.
  - 64 species across Common, Rare, Epic and Legendary, weighted 60/28/10/2.
  - Duplicates are separate individuals with their own HP.
  - Rarer capsules get a longer, bigger build-up. It can be skipped.
  - Multi-pull opens up to 10 capsules at once.
- Collection:
  - My Nuggetmon, which supports renaming and choosing a partner.
  - The Nuggetdex: 64 slots, with undiscovered ones shown as unopened capsules.
  - The Memorial, which records how each Nuggetmon died.
  - Stats: today's focus time from completed sessions, total focus time, and sessions completed and failed.
- Every tuning number lives in `src/shared/balance.ts`.

**Technical constraints that shape design work**

- **Windows**
  - Windows is the primary and only verified OS. macOS works on paper but needs Screen Recording permission for window titles. Linux is X11 only. macOS and Linux are untested.
  - Windows' foreground lock stops programs from switching focus between apps. That is why scripted tests use the dev-only fake window source.
- **Main window**
  - 1180×820 by default, with a 980×700 minimum.
- **Warning popup**
  - A separate 360×250 transparent window that never takes focus and lets clicks pass through. It must never steal focus, because a popup that grabbed focus would itself count as off-task time.
- **Renderer**
  - The renderer is sandboxed with a strict CSP (`img-src 'self' data:`) and loads nothing remote. Fonts and art are bundled.
  - It depends on the `window.nuggetmon` preload bridge, so it does not run in a plain browser tab.
  - The main process owns all game state, and the UI renders snapshots of it.
- **Integrity**
  - Packaged builds ignore every dev knob (time scale, fake window source, Developer menu), so the game can't be cheated.

**Terminology**

| Term                   | Meaning                                                                 |
| ---------------------- | ----------------------------------------------------------------------- |
| nuggets                | the currency                                                            |
| Nuggetmon              | the creatures                                                           |
| partner                | the Nuggetmon on watch this session                                     |
| at stake               | earned but unpaid nuggets                                               |
| suspicion              | builds off task, fades as fast on task; leads to warnings, then HP loss |
| capsule machine / pull | the gacha                                                               |
| Nuggetdex              | the collection index                                                    |
| Memorial               | the Nuggetmon that died                                                 |
| perfect focus          | a session with no warnings                                              |

**Undecided**

- **Gacha style:** a capsule machine, chosen to match the existing gacha art. The original pitch said "claw machine", and the owner hasn't confirmed which.
- **Rarity tiers:** assigned during the rewrite and not reviewed by the owner. Legendary is currently LeBron, Goku, Kendrick vs. Drake and Totoro.
- **Character art size:** the PNGs total about 20 MB and could be downscaled.

## Brand Commitments

- **Name and vocabulary:** Nuggetmon, with nuggets as the currency.
- **Mascot:** Nugget is the starter partner and the original character.
- **Voice:** playful, cute and a little guilt-trippy. The partner nags rather than scolds: "Nugget is watching you!!", "Nugget is losing HP!", "a fresh Nugget wanders in".
- **Original team art:** the Nugget character, the logo, the nugget coin, the capsule-machine art, the warning-popup background and the refresh icon in `src/renderer/public/ui/`. The app icons in `build/` and `resources/` are made from Nugget.
- **Roster:** apart from Nugget, the roster is fan tribute to third-party characters (Pikachu, Kirby, Totoro, LeBron and others). The project stays personal and non-commercial; no Nuggetmon or roster art is ever sold or monetized.

## Evidence on Hand

- `README.md` covers how the game plays, the accountability rules, setup, scripts and architecture.
- `docs/screenshots/` holds focus setup, a running session, a session taking damage, the warning popup, a capsule reveal, a multi-pull and the Nuggetdex. All were captured with fake apps and seeded pulls.
- The test suite: unit and integration tests for the game rules, the session reducer, the danger countdowns, the gacha, the save store and the session controller, plus Playwright end-to-end tests for the first-player flow, the warn → hurt → recover loop, fatal give-ups and off-task deaths, the partner picker at the minimum window size, multi-pull with keyboard control, reduced motion and portrait framing.
- Credits: the January 2025 hackathon team (Tyler Yih, Angela Li, Eric Zhang, Ethan, baglasaga).
- None of the following exist, and none should be invented: users, downloads, testimonials, reviews, usage metrics, press or awards.

## Product Principles

1. **Stakes stay real.** Finishing pays and quitting costs. Don't add escape hatches that defeat the accountability: killing the app counts as giving up, packaged builds ignore dev knobs, and death is permanent. The rules can be tuned, but never softened into meaninglessness.
2. **Warn before you hurt, and stop the moment they return.** A fresh slip always gets a warning before any damage, and going back to work stops the damage at once. Suspicion fades only as fast as it built up, so slipping again soon after brings the warning, or the HP loss, sooner. The UI says so while it lingers. The rules must stay readable at a glance, so a loss always feels earned, never arbitrary.
3. **Stay out of the way of the work.** During a session Nuggetmon lives at the edge of attention. The popup never steals focus or clicks, and session time is tracked time, so sleep doesn't eat it. Between sessions is when the app gets to be fun.
4. **Effort converts visibly into collection.** One focused session is worth about one pull. The amount at stake, the payout and new discoveries should always make that exchange felt.
5. **Never soft-lock the player.** Losing everything ends a streak, not the game. A fresh Nugget always wanders in.
