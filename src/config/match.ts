/**
 * THE NUMBERS OF THE MATCH ENGINE (prompt 113, by Ofek's spec of 17.12.2026). One place: a number changed here changes
 * the match everywhere the engine (src/match/engine.ts) is asked. The window of the price is NOT here: it stays in
 * config/matchPrice.ts, unchanged.
 *
 * Prompt 113 builds the engine and its tests only. No screen reads this file yet (that is prompt 114).
 */
import { RENT_MAX } from './priceLimits'

export const CFG = {
  weights: { L: 75, P: 40, R: 25, K: 20, N: 10, F: 5 }, // 43/23/14/11/6/3%
  strong: { score: 86, minLocation: 0.85, minLocationWithPrice: 0.55 },
  maybe: { score: 60 },
  excellentPrice: 0.05, // 5% under the budget
  price: { bonusCap: 0.1, floor: 0.4 },
  rooms: { bonus: 0.1 },
  location: {
    maxMeters: 1500,
    tiers: [
      { upTo: 300, score: 0.75 },
      { upTo: 800, score: 0.55 },
      { upTo: 1500, score: 0.3 },
    ],
  },
  elevator: { maxFloor: 2 }, // floor 1 or 2 with no lift, only at an excellent price
  upgrades: {
    'דירה': ['דירת גן', 'דופלקס', 'מיני פנטהאוז', 'פנטהאוז', 'דירת גג'],
    'מיני פנטהאוז': ['פנטהאוז'],
    'בית דו משפחתי': ["קוטג'", 'בית פרטי', 'וילה'],
    "קוטג'": ['בית פרטי', 'וילה'],
  } as Record<string, string[]>,
  searchTtlDays: 45,
  notify: { maxPushPerDay: 3, rescoreJump: 10 },
} as const

/** the same shape with plain numbers, so a test (or a calibration) can run the engine with one value changed */
export type MatchConfig = {
  weights: Record<'L' | 'P' | 'R' | 'K' | 'N' | 'F', number>
  strong: { score: number; minLocation: number; minLocationWithPrice: number }
  maybe: { score: number }
  excellentPrice: number
  price: { bonusCap: number; floor: number }
  rooms: { bonus: number }
  location: { maxMeters: number; tiers: readonly { upTo: number; score: number }[] }
  elevator: { maxFloor: number }
  upgrades: Record<string, readonly string[]>
  searchTtlDays: number
  notify: { maxPushPerDay: number; rescoreJump: number }
}

/**
 * Gate G0: the sums and the rooms a record must be inside to be matched at all. It keeps out old records that were
 * saved before the forms checked them. The ceilings of a rent are the ones of config/priceLimits.ts (prompt 111) and
 * are read from there, never written twice. The lower ends and the range of a sale are a proposal of the spec, not a
 * decision of the product meeting.
 */
export const LIMITS = {
  sale: { min: 200_000, max: 100_000_000 },
  rent: { min: 1_000, max: RENT_MAX },
  rooms: { min: 1, max: 12, step: 0.5 },
} as const

/**
 * Phase 1 has no map: a neighbourhood from the hand-made list of config/neighborHoods.ts counts as this far from the
 * one the buyer asked for (the spec's number). It is a stand-in, never shown as a real distance.
 */
export const NEAR_HOOD_METERS = 400
