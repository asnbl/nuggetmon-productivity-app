import type { Rarity, Species } from './types'

const species = (
  id: string,
  name: string,
  rarity: Rarity,
  extra?: Pick<Species, 'pixel'>
): Species => ({
  id,
  name,
  rarity,
  image: `nuggetmon/${id}.png`,
  ...extra
})

/** Species that were swapped for another in the same Nuggetdex slot: old id → new id. */
export const RENAMED_SPECIES: Readonly<Record<string, string>> = {
  'chill-guy': 'poop-spike'
}

/** Every Nuggetmon that can be pulled, in Nuggetdex order. Images live in src/renderer/public/nuggetmon. */
export const ROSTER: readonly Species[] = [
  // The mascot, and the only Nuggetmon drawn as pixel art.
  species('nugget', 'Nugget', 'common', { pixel: true }),
  species('kai', 'Kai', 'epic'),
  species('lightning-mcqueen', 'Lightning McQueen', 'epic'),
  species('kirby', 'Kirby', 'epic'),
  species('bandana-dee', 'Bandana Dee', 'rare'),
  species('chao', 'Chao', 'common'),
  species('beeg-yoshi', 'Beeg Yoshi', 'rare'),
  species('shy-guy', 'Shy Guy', 'rare'),
  species('kung-fu-dugong', 'Kung Fu Dugong', 'rare'),
  species('oshawott', 'Oshawott', 'rare'),
  species('pikachu', 'Pikachu', 'epic'),
  species('eevee', 'Eevee', 'rare'),
  species('vaporeon', 'Vaporeon', 'rare'),
  species('jeff-the-land-shark', 'Jeff the Land Shark', 'rare'),
  species('kendrick-vs-drake', 'Kendrick Lamar vs. Drake', 'legendary'),
  species('mickey-mouse', 'Mickey Mouse', 'epic'),
  species('dj-khaled', 'DJ Khaled', 'epic'),
  species('chopper', 'Chopper', 'rare'),
  species('pochita', 'Pochita', 'epic'),
  species('winnie-the-pooh', 'Winnie the Pooh', 'common'),
  species('hello-kitty', 'Hello Kitty', 'rare'),
  species('teemo', 'Teemo', 'rare'),
  species('pikmin-trio', 'Pikmin Trio', 'common'),
  species('rock-pikmin', 'Rock Pikmin', 'common'),
  species('purple-pikmin', 'Purple Pikmin', 'common'),
  species('bob-the-builder', 'Bob the Builder', 'common'),
  species('blues-clues', "Blue's Clues", 'common'),
  species('dora-and-boots', 'Dora and Boots', 'common'),
  species('baby-groot', 'Baby Groot', 'rare'),
  species('bob-the-minion', 'Bob the Minion', 'rare'),
  species('totoro', 'Totoro', 'legendary'),
  species('katie', 'Katie', 'common'),
  species('tutter', 'Tutter', 'common'),
  species('mike-wazowski', 'Mike Wazowski', 'rare'),
  species('grimace', 'Grimace', 'epic'),
  species('elmo', 'Elmo', 'common'),
  species('cookie-monster', 'Cookie Monster', 'common'),
  species('bert-and-ernie', 'Bert and Ernie', 'common'),
  species('stewie', 'Stewie', 'rare'),
  species('peter', 'Peter', 'rare'),
  species('ted', 'Ted', 'common'),
  species('jungkook', 'Jungkook', 'epic'),
  species('miga', 'Miga', 'common'),
  species('quatchi', 'Quatchi', 'common'),
  species('sumi', 'Sumi', 'common'),
  species('mukmuk', 'Mukmuk', 'common'),
  species('cinnamoroll', 'Cinnamoroll', 'rare'),
  species('kuromi', 'Kuromi', 'rare'),
  species('pompompurin', 'Pompompurin', 'rare'),
  species('gudetama', 'Gudetama', 'common'),
  species('badtz-maru', 'Badtz-Maru', 'common'),
  species('subway-surfers', 'Subway Surfers', 'common'),
  species('fireboy-and-watergirl', 'Fire Boy and Water Girl', 'common'),
  species('om-nom', 'Om Nom', 'common'),
  species('talking-tom', 'Talking Tom', 'common'),
  species('talking-ben', 'Talking Ben', 'common'),
  species('among-us', 'Among Us', 'common'),
  species('fall-guy', 'Fall Guy', 'common'),
  species('pablo', 'Pablo', 'common'),
  species('toopy-and-binoo', 'Toopy and Binoo', 'common'),
  species('pusheen', 'Pusheen', 'rare'),
  species('poop-spike', 'Poop Spike', 'legendary'),
  species('goku', 'Goku', 'legendary'),
  species('lebron', 'LeBron', 'legendary')
]

export const STARTER_SPECIES_ID = 'nugget'

const byId = new Map(ROSTER.map((s) => [s.id, s]))

export function getSpecies(id: string): Species | undefined {
  return byId.get(id)
}

export const RARITY_ORDER: readonly Rarity[] = ['common', 'rare', 'epic', 'legendary']

export const RARITY_LABEL: Record<Rarity, string> = {
  common: 'Common',
  rare: 'Rare',
  epic: 'Epic',
  legendary: 'Legendary'
}

export function speciesOfRarity(rarity: Rarity): Species[] {
  return ROSTER.filter((s) => s.rarity === rarity)
}
