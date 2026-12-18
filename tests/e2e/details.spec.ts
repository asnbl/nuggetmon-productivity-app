import { expect, test } from '@playwright/test'
import { launch } from './launch'

interface SavedMon {
  uid: string
  speciesId: string
  nickname: string | null
}

/**
 * Right after a single catch the game offers a nickname, like the handheld games do. Typing in
 * it must not drive the machine: Space is a letter there, and Enter saves the name instead of
 * pressing a reveal button. Seed 43 makes the pull a Totoro.
 */
test('a single catch can be nicknamed from the reveal', async () => {
  const run = await launch({ NUGGETMON_RNG_SEED: '43' }, { save: { nuggets: 200 } })
  const { win } = run

  try {
    await win.getByTestId('nav-gacha').click()
    await win.locator('body').press('Space')
    // Space again skips the show straight to the reveal.
    await expect(win.getByTestId('skip-hint')).toBeVisible()
    await win.keyboard.press('Space')
    await expect(win.getByTestId('reveal-name')).toHaveText('Totoro')

    const prompt = win.getByTestId('nickname-prompt')
    await expect(prompt).toContainText('Give Totoro a nickname?')
    const input = win.getByRole('textbox', { name: 'Give Totoro a nickname?' })
    await input.click()
    await win.keyboard.type('Big Toto')
    // Space was typed, not used to pull: there's still enough for another pull and no new one.
    await expect(input).toHaveValue('Big Toto')
    await expect(win.getByTestId('balance')).toHaveText('100')
    await win.keyboard.press('Enter')

    await expect(win.getByTestId('nickname-saved')).toHaveText('Say hi to Big Toto!')
    await expect(win.getByTestId('reveal')).toBeVisible()
    await expect(win.getByTestId('balance')).toHaveText('100')
    await expect
      .poll(() => run.readSave<{ mons: SavedMon[] }>().mons.find((m) => m.speciesId === 'totoro'))
      .toMatchObject({ nickname: 'Big Toto' })
  } finally {
    await run.close()
  }
})

test('closing the reveal without a nickname keeps the species name', async () => {
  const run = await launch({ NUGGETMON_RNG_SEED: '43' }, { save: { nuggets: 100 } })
  const { win } = run

  try {
    await win.getByTestId('nav-gacha').click()
    await win.getByTestId('pull-button').click()
    await win.getByTestId('skip').click()
    await win.keyboard.press('Enter')
    await expect(win.getByTestId('reveal-name')).toHaveText('Totoro')
    // No Skip: not wanting a nickname is just closing the reveal.
    const prompt = win.getByTestId('nickname-prompt')
    await expect(prompt.getByRole('button')).toHaveText(['Save'])

    // Escape clears a half-typed name first, then closes the reveal.
    await win.getByTestId('nickname-input').fill('Tot')
    await win.keyboard.press('Escape')
    await expect(win.getByTestId('nickname-input')).toHaveValue('')
    await expect(win.getByTestId('reveal')).toBeVisible()
    await win.keyboard.press('Escape')
    await expect(win.getByTestId('reveal')).toBeHidden()

    // The save is written a moment after the pull, so wait for Totoro to be in it.
    await expect
      .poll(() => run.readSave<{ mons?: SavedMon[] }>().mons?.find((m) => m.speciesId === 'totoro'))
      .toMatchObject({ nickname: null })
  } finally {
    await run.close()
  }
})

/** Several capsules at once would mean several prompts; that reveal doesn't ask. */
test('a multi-pull reveal does not ask for nicknames', async () => {
  const run = await launch({ NUGGETMON_RNG_SEED: '104' }, { save: { nuggets: 400 } })
  const { win } = run

  try {
    await win.emulateMedia({ reducedMotion: 'reduce' })
    await win.getByTestId('nav-gacha').click()
    await win.getByTestId('pull-many').click()
    await expect(win.getByTestId('capsule')).toBeFocused()
    await win.keyboard.press('Enter')
    await expect(win.getByTestId('reveal-item')).toHaveCount(4)
    await expect(win.getByTestId('nickname-prompt')).toHaveCount(0)
  } finally {
    await run.close()
  }
})

/** Levels show wherever a partner is picked, and favourites are offered first. */
test('partner levels and favourites in the picker', async () => {
  const run = await launch(
    {},
    {
      save: {
        mons: [
          { uid: 'ted', speciesId: 'ted', hp: 100, level: 4, obtainedAt: 1 },
          { uid: 'goku', speciesId: 'goku', hp: 100, level: 2, obtainedAt: 2 },
          { uid: 'kirby', speciesId: 'kirby', hp: 40, level: 7, obtainedAt: 3, favorite: true }
        ],
        partnerUid: 'ted',
        caught: { ted: 1, goku: 1, kirby: 1 }
      }
    }
  )
  const { win } = run

  try {
    await expect(win.getByTestId('partner-name')).toHaveText('Ted')
    await expect(win.getByTestId('level-badge')).toContainText('Lv 4')

    await win.getByTestId('change-partner').click()
    const options = win.getByTestId('partner-option')
    await expect(options).toHaveCount(3)
    // The partner, then the favourite (despite less HP), then the rest by health.
    await expect(options.nth(0)).toContainText('Ted')
    await expect(options.nth(1)).toContainText('Kirby')
    await expect(options.nth(1)).toContainText('Lv 7')
    await expect(options.nth(1)).toContainText('Favourite')
    await expect(options.nth(2)).toContainText('Goku')
    await expect(options.nth(2)).toContainText('Lv 2')
  } finally {
    await run.close()
  }
})
