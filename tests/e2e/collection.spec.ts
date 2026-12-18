import { expect, test, type Page } from '@playwright/test'
import { allowFakeFocusApp, launch, resizeMainWindow } from './launch'

/** A partner, a favourite, four others and one who has fallen. */
const SAVE = {
  nuggets: 100,
  partnerUid: 'nug',
  mons: [
    { uid: 'nug', speciesId: 'nugget', obtainedAt: 1, level: 4 },
    { uid: 'kirby', speciesId: 'kirby', obtainedAt: 2, favorite: true },
    { uid: 'osha', speciesId: 'oshawott', obtainedAt: 3, level: 2 },
    { uid: 'chao', speciesId: 'chao', obtainedAt: 4, nickname: 'Bean' },
    { uid: 'teemo', speciesId: 'teemo', obtainedAt: 5 },
    { uid: 'goku', speciesId: 'goku', obtainedAt: 6 },
    {
      uid: 'ted',
      speciesId: 'ted',
      obtainedAt: 0,
      hp: 0,
      diedAt: 7,
      sessionsCompleted: 3,
      fate: { outcome: 'gave-up', app: null }
    }
  ]
}

interface SavedMon {
  uid: string
  favorite: boolean
}

/** The card names, top-left first. */
const cardNames = (win: Page): Promise<string[]> =>
  win
    .getByTestId('mon-card')
    .getByRole('button', { name: /^Details for / })
    .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')!.slice(12)))

test('sorting, favourites and opening a card', async () => {
  const run = await launch({}, { save: SAVE })
  const { win, readSave } = run

  try {
    await win.evaluate(() => localStorage.clear())
    await win.getByTestId('nav-collection').click()
    await expect(win.getByRole('heading', { name: 'Collection' })).toBeAttached()
    // No session or pull yet: one friendly line instead of a strip of zeros.
    await expect(win.getByTestId('stats')).toHaveText(
      'Your totals show up here after your first session.'
    )

    // Rarity by default; the partner leads and the favourite follows whatever the order.
    expect(await cardNames(win)).toEqual(['Nugget', 'Kirby', 'Goku', 'Oshawott', 'Teemo', 'Bean'])
    await expect(win.getByTestId('mon-card').first().getByTestId('level-badge')).toContainText(
      'Lv 4'
    )

    const sort = win.getByLabel('Sort by')
    await sort.selectOption('name')
    expect(await cardNames(win)).toEqual(['Nugget', 'Kirby', 'Bean', 'Goku', 'Oshawott', 'Teemo'])
    await sort.selectOption('newest')
    expect(await cardNames(win)).toEqual(['Nugget', 'Kirby', 'Goku', 'Teemo', 'Bean', 'Oshawott'])

    // The choice is remembered.
    await win.getByTestId('nav-focus').click()
    await win.getByTestId('nav-collection').click()
    await expect(sort).toHaveValue('newest')

    // ♥ is saved, and a new favourite moves up beside the other.
    const heart = win.getByRole('button', { name: 'Favourite Teemo' })
    await expect(heart).toHaveAttribute('aria-pressed', 'false')
    await heart.click()
    await expect(heart).toHaveAttribute('aria-pressed', 'true')
    await expect
      .poll(() => readSave<{ mons: SavedMon[] }>().mons.find((m) => m.uid === 'teemo')?.favorite)
      .toBe(true)
    expect(await cardNames(win)).toEqual(['Nugget', 'Teemo', 'Kirby', 'Goku', 'Bean', 'Oshawott'])

    // Each card is one stop for the keyboard, plus its heart.
    const goku = win.getByTestId('mon-card').filter({ hasText: 'Goku' })
    await expect(goku.getByRole('button')).toHaveCount(2)
    // A click anywhere on it opens its details. Its blank corner, away from the heart:
    await goku.click({ position: { x: 16, y: 16 } })
    const details = win.getByTestId('mon-details')
    await expect(details).toContainText('Goku')
    // How many of the species you've caught lives in the Nuggetdex now, not on each card.
    await expect(win.getByTestId('details-caught')).toHaveCount(0)
    // Renaming is on the details card; Esc cancels the edit and leaves the card open.
    await details.getByRole('button', { name: 'Rename Goku' }).click()
    await expect(win.getByLabel('Nickname for Goku')).toBeFocused()
    await win.keyboard.press('Escape')
    await expect(details).toBeVisible()
    await win.keyboard.press('Escape')
    await expect(details).toBeHidden()

    // The Nuggetdex names each found one's rarity in words, not just the frame's colour.
    await win.getByTestId('dex-tab').click()
    const kirby = win.getByTestId('dex-cell').filter({ hasText: 'Kirby' })
    await expect(kirby.getByTestId('dex-rarity')).toHaveText('Epic')

    // Plaques too, from the keyboard.
    await win.getByRole('tab', { name: /Memorial/ }).click()
    await win.getByRole('button', { name: 'Ted' }).focus()
    await win.keyboard.press('Enter')
    await expect(win.getByTestId('mon-details')).toContainText('Ted')
    await win.keyboard.press('Escape')
    await win.getByRole('button', { name: 'Ted' }).hover()
    await run.shot(win, 'collection-memorial')
  } finally {
    await run.close()
  }
})

test('favourites filter narrows the team and is remembered', async () => {
  const run = await launch({}, { save: SAVE })
  const { win } = run

  try {
    await win.evaluate(() => localStorage.clear())
    await win.getByTestId('nav-collection').click()
    const filter = win.getByTestId('favorites-filter')
    await expect(filter).toHaveAttribute('aria-pressed', 'false')
    expect(await cardNames(win)).toHaveLength(6)

    // Only the favourite is left; the partner is shown only if it is also a favourite.
    await filter.click()
    await expect(filter).toHaveAttribute('aria-pressed', 'true')
    expect(await cardNames(win)).toEqual(['Kirby'])

    // The choice is remembered.
    await win.getByTestId('nav-focus').click()
    await win.getByTestId('nav-collection').click()
    await expect(win.getByTestId('favorites-filter')).toHaveAttribute('aria-pressed', 'true')
    expect(await cardNames(win)).toEqual(['Kirby'])

    // Unfavouriting the last one leaves a note, not an empty grid.
    await win.getByRole('button', { name: 'Favourite Kirby' }).click()
    await expect(win.getByTestId('no-favorites')).toBeVisible()
    expect(await cardNames(win)).toEqual([])

    // Turning the filter off brings the whole team back.
    await win.getByTestId('favorites-filter').click()
    await expect(win.getByTestId('favorites-filter')).toHaveAttribute('aria-pressed', 'false')
    expect(await cardNames(win)).toHaveLength(6)
    await expect(win.getByTestId('no-favorites')).toHaveCount(0)
  } finally {
    await run.close()
  }
})

/** Found entries open up for a closer look; the unfound stay shut. */
test('opening a Nuggetdex entry', async () => {
  const registered = new Date(2026, 10, 8, 12).getTime()
  const run = await launch(
    {},
    // Pikachu was found once and has since gone; Kirby has a registration date.
    { save: { ...SAVE, discovered: ['pikachu'], discoveredAt: { kirby: registered } } }
  )
  const { win } = run

  try {
    await win.getByTestId('nav-collection').click()
    await win.getByTestId('dex-tab').click()
    // Only the 8 found are buttons.
    await expect(win.locator('button[data-testid="dex-cell"]')).toHaveCount(8)
    await expect(win.getByTestId('dex-cell').filter({ hasText: '???' }).first()).not.toHaveRole(
      'button'
    )

    const kirby = win.getByRole('button', { name: /Kirby/ })
    await kirby.click()
    const details = win.getByTestId('dex-details')
    await expect(details.getByRole('heading', { name: 'Kirby' })).toBeVisible()
    await expect(win.getByTestId('dex-details-number')).toHaveText('#004')
    await expect(details).toContainText('Epic')
    await expect(win.getByTestId('dex-details-registered')).toContainText('Registered')
    await expect(win.getByTestId('dex-details-registered').locator('time')).toHaveAttribute(
      'datetime',
      new Date(registered).toISOString()
    )
    await expect(win.getByTestId('dex-details-caught')).toHaveText('1')
    await expect(win.getByTestId('dex-details-owned')).toHaveText('1')
    await expect(win.getByTestId('dex-details-fallen')).toHaveText('0')
    await win.waitForTimeout(400) // let the dialog pop in
    await run.shot(win, 'collection-dex-details')
    await win.keyboard.press('Escape')
    await expect(details).toBeHidden()
    await expect(kirby).toBeFocused()

    // From the keyboard: one who has fallen, then one released, neither with a date.
    await win.getByRole('button', { name: /Ted/ }).focus()
    await win.keyboard.press('Enter')
    await expect(win.getByTestId('dex-details-owned')).toHaveText('0')
    await expect(win.getByTestId('dex-details-fallen')).toHaveText('1')
    await win.getByRole('button', { name: 'Close' }).click()
    await expect(details).toBeHidden()

    await win.getByRole('button', { name: /Pikachu/ }).press('Enter')
    await expect(details).toContainText('Pikachu')
    await expect(win.getByTestId('dex-details-registered')).toHaveCount(0)
    await expect(win.getByTestId('dex-details-caught')).toHaveText('1')
    await expect(win.getByTestId('dex-details-owned')).toHaveText('0')
  } finally {
    await run.close()
  }
})

test('releasing several at once', async () => {
  const run = await launch({}, { save: SAVE })
  const { app, win, readSave, shot } = run

  try {
    await win.getByTestId('nav-collection').click()
    await shot(win, 'collection-team')
    await win.getByTestId('select-mode').click()
    // The same button leaves again; the release bar has no second Cancel.
    await expect(win.getByTestId('select-mode')).toHaveText('Cancel')
    await expect(win.getByTestId('release-bar').getByRole('button')).toHaveCount(1)
    await shot(win, 'collection-select-start')

    // The partner and the favourite can't be picked, and say why.
    const partner = win.getByRole('checkbox', { name: 'Select Nugget' })
    await expect(partner).toHaveAttribute('aria-disabled', 'true')
    await expect(partner).toHaveAccessibleDescription(/is your partner/)
    await partner.click({ force: true })
    await expect(partner).toHaveAttribute('aria-checked', 'false')
    const favourite = win.getByRole('checkbox', { name: 'Select Kirby' })
    await favourite.click({ force: true })
    await expect(favourite).toHaveAttribute('aria-checked', 'false')
    await expect(favourite).toHaveAttribute('title', /is a favourite/)

    // Select all takes only the releasable ones; Clear empties it.
    await win.getByRole('button', { name: 'Select all releasable' }).click()
    await expect(win.getByTestId('release-selected')).toHaveText(/Release 4 · \+160/)
    // The confirm calls out the Legendary it swept up, and the species that would be gone.
    await win.getByTestId('release-selected').click()
    const sweep = win.getByTestId('release-confirm')
    const gokuItem = sweep.getByRole('listitem').filter({ hasText: 'Goku' })
    await expect(gokuItem).toContainText('Legendary')
    await expect(gokuItem).toContainText('Your last Goku')
    await expect(win.getByTestId('release-warning')).toContainText(
      '4 species will be gone from your team.'
    )
    await sweep.getByRole('button', { name: 'Keep them all' }).click()
    await win.getByRole('button', { name: 'Clear' }).click()
    await expect(win.getByTestId('release-selected')).toBeDisabled()

    // Esc leaves select mode.
    await win.getByRole('checkbox', { name: 'Select Bean' }).click()
    await win.keyboard.press('Escape')
    await expect(win.getByTestId('release-bar')).toBeHidden()
    await expect(win.getByRole('button', { name: 'Details for Bean' })).toBeVisible()

    // Pick a rare and a common: 25 + 10.
    await win.getByTestId('select-mode').click()
    await win.getByRole('checkbox', { name: 'Select Oshawott' }).click()
    await win.getByRole('checkbox', { name: 'Select Bean' }).click()
    await expect(win.getByRole('checkbox', { name: 'Select Bean' })).toHaveAttribute(
      'aria-checked',
      'true'
    )
    await expect(win.getByTestId('release-selected')).toHaveText(/Release 2 · \+35/)
    await shot(win, 'collection-select')
    await resizeMainWindow(app, 980, 660)
    await shot(win, 'collection-select-small')

    await win.getByTestId('release-selected').click()
    const confirm = win.getByTestId('release-confirm')
    await expect(confirm).toContainText('Release 2 Nuggetmon?')
    await expect(confirm).toContainText('Oshawott')
    await expect(confirm).toContainText('Bean')
    await expect(confirm).toContainText("can't be undone")
    await expect(win.getByTestId('release-warning')).toContainText(
      'No Oshawott or Chao will be left on your team.'
    )
    await win.waitForTimeout(400) // let the dialog pop in
    await shot(win, 'collection-release-confirm')
    await win.getByTestId('confirm-release').click()

    await expect(win.getByText('Released 2 Nuggetmon. +35 nuggets')).toBeVisible()
    await expect(win.getByTestId('release-bar')).toBeHidden()
    await expect(win.getByTestId('mon-card')).toHaveCount(4)
    await expect(win.getByTestId('balance')).toHaveText('135')
    await expect
      .poll(() => {
        const save = readSave<{ nuggets: number; mons: SavedMon[] }>()
        return { nuggets: save.nuggets, uids: save.mons.map((m) => m.uid).sort() }
      })
      .toEqual({ nuggets: 135, uids: ['goku', 'kirby', 'nug', 'ted', 'teemo'] })
  } finally {
    await run.close()
  }
})

test('stats, an empty Memorial and the partner lock during a session', async () => {
  const run = await launch(
    {},
    {
      save: {
        nuggets: 100,
        partnerUid: 'nug',
        mons: [
          { uid: 'nug', speciesId: 'nugget', obtainedAt: 1 },
          { uid: 'kirby', speciesId: 'kirby', obtainedAt: 2 }
        ],
        stats: {
          sessionsCompleted: 3,
          sessionsFailed: 1,
          sessionsAbandoned: 1,
          nuggetsEarned: 123456
        }
      }
    }
  )
  const { win } = run

  try {
    await win.getByTestId('nav-collection').click()
    const stats = win.getByTestId('stats')
    await expect(stats.getByRole('definition').nth(2)).toHaveText('2')
    await expect(stats).toContainText('Sessions cut short')
    // Big numbers are shortened, with the exact one on hover.
    const earned = stats.getByRole('definition').nth(4)
    await expect(earned).toHaveText('123K')
    await expect(earned).toHaveAttribute('title', '123,456')

    await win.getByRole('tab', { name: /Memorial/ }).click()
    await expect(win.getByTestId('memorial-empty')).toContainText('No one has fallen.')

    // Stats belong to the team tab; the Nuggetdex and Memorial start right under the tabs.
    await expect(stats).toBeHidden()

    // Mid-session, the reason "Make partner" is greyed out is written out, not just a tooltip.
    await win.getByTestId('nav-focus').click()
    await allowFakeFocusApp(win)
    await win.getByTestId('start-button').click()
    await expect(win.getByTestId('give-up')).toBeVisible({ timeout: 15_000 })
    await win.getByTestId('nav-collection').click()
    await win.getByRole('tab', { name: /My Nuggetmon/ }).click()
    await win.getByRole('button', { name: 'Details for Kirby' }).click()
    const makePartner = win.getByTestId('details-make-partner')
    await expect(makePartner).toBeDisabled()
    await expect(makePartner).toHaveAccessibleDescription(
      "You can't switch partners during a session."
    )
    await expect(win.getByTestId('partner-locked')).toBeVisible()
  } finally {
    await run.close()
  }
})

/** Each card says whether its daily bonus is ready, or counts down to midnight. */
test('daily partner bonus on the cards', async () => {
  const save = {
    ...SAVE,
    mons: SAVE.mons.map((m) => (m.uid === 'nug' ? { ...m, bonusClaimedAt: Date.now() } : m))
  }
  const run = await launch({}, { save })
  const { win } = run

  try {
    await win.getByTestId('nav-collection').click()
    const cards = win.getByTestId('mon-card')
    // The Lv 4 partner used today's bonus; Kirby (Lv 1) still has its own.
    await expect(cards.nth(0).getByTestId('bonus-cooldown')).toHaveText(
      /^Bonus in \d+:\d\d(:\d\d)?$/
    )
    await expect(cards.nth(1).getByTestId('bonus-ready')).toHaveText('Bonus +100')

    // The Focus page says the same about the partner, and leaves it out of the earn line.
    await win.getByTestId('nav-focus').click()
    await expect(win.getByTestId('bonus-cooldown')).toBeVisible()
  } finally {
    await run.close()
  }
})
