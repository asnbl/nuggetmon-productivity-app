/** An expected, player-facing failure (e.g. "Not enough nuggets"). Safe to show in the UI. */
export class GameError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GameError'
  }
}
