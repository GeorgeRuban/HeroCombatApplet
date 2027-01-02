/** Who notices whom, and from how far away, when a fight starts apart. The
 * rules (5th Edition Revised) give no encounter distances; these come from
 * turning the Range Modifier around: how far away could this roll have
 * succeeded? */
import type { Hero } from '../hero'
import { f32, jround } from '../java'
import { attackRoll } from '../rng'
import type { Fighter } from './fighter'

/** The farthest anyone notices anyone, in hexes. */
export const FARTHEST = 64
/** Not noticed even from the next hex. */
export const UNNOTICED = -1

/** What a hero (or one of their powers) has for noticing others and staying hidden. */
export interface Senses {
  /** Bonuses to Perception rolls. */
  sight: number
  hearing: number
  /** Telescopic senses: bonuses that only offset the Range Modifier. */
  farSight: number
  farHearing: number
  /** Levels that add to a Stealth roll. */
  stealthLevels: number
  /** Skill rolls, 0 without the skill. */
  stealth: number
  dangerSense: number
  /** A sense that walls don't stop, or ''. */
  throughWalls: string
}

/** Senses that reach through walls by the rules for Enhanced Senses, or find living things without
 * seeing them. Radar and Active Sonar don't: they bounce off whatever is in the way. */
const THROUGH_WALLS: readonly [string, RegExp][] = [
  ['N-Ray Vision', /\bn-?ray\b|\bx-?ray vision/i],
  ['Spatial Awareness', /spatial awareness/i],
  ['Detect Life', /^(detect|sense)\b(?=.*(@|at|:) *range|.*ranged).*\b(life|living|sentient|heartbeat)/i],
]
/** Something else about those senses, or one that's no use for it. */
const NOT_THROUGH = /^(targeting|discrim|enhanced|telescopic|360.degree sensing|invisib)|d6|anything solid|\bonly through/i

/** A Perception roll without bonuses: 9 + INT/5. */
export const perceptionOf = (hero: Hero) => 9 + jround(f32(hero.INT.value / 5))

/** What one power, as written, adds. */
export function sensesIn(text: string, hero: Hero): Senses {
  const s: Senses = { sight: 0, hearing: 0, farSight: 0, farHearing: 0, stealthLevels: 0, stealth: 0, dangerSense: 0, throughWalls: '' }

  // "+3 to Perception rolls", "+4 w/Hearing Per Rolls". Not a Detect's own
  // bonus, one for smell, or one for special conditions such as "Only Underwater".
  if (!/^(detect|sense)|underwater|only vs/i.test(text)) {
    for (const m of text.matchAll(/\+(\d+)\s+(?:to\s+|w\/\s*)?(?:(visual|sight|hearing|smell|enhanced)\s+)?per(?:ceptions?)?\b(?!\s+vs)/gi)) {
      const sense = m[2]?.toLowerCase()
      if (sense === 'smell') continue
      if (sense !== 'hearing') s.sight += Number(m[1])
      if (sense !== 'visual' && sense !== 'sight') s.hearing += Number(m[1])
    }
  }

  // "Telescopic Vision, +6 vs Range Mods", "4 levels Telescope Vision", "x1000
  // Telescope Vision". Each level, or doubling of the range, offsets 2 points.
  if (/telescop/i.test(text)) {
    const offsets = /\+(\d+)[^,;]*?(?:range mod|\bRM\b)/i.exec(text)
    const levels = /(\d+) levels? telescop/i.exec(text)
    const times = /x([\d,]+) telescop/i.exec(text)
    const bonus = offsets ? Number(offsets[1]) : levels ? 2 * Number(levels[1])
      : times ? 2 * Math.round(Math.log2(Number(times[1].replaceAll(',', '')))) : 0
    if (/telescop\w* hearing/i.test(text)) s.farHearing = bonus
    else s.farSight = bonus
  }

  // "Breakfall, Climbing, Stealth 14-"; "+3 w/Shadowing, Stealth, Tracking"
  s.stealth = Number(/stealth.*?(\d+)-/i.exec(text)?.[1] ?? 0)
  s.stealthLevels = Number(/^\+(\d+) w\/.*stealth/i.exec(text)?.[1] ?? 0)

  // "Danger Sense, In/Out of Combat 14-"; otherwise it uses the Perception roll
  if (/^danger sense/i.test(text)) {
    const roll = /(\d+)-/.exec(text)
    s.dangerSense = roll ? Number(roll[1]) : perceptionOf(hero)
  }

  if (!NOT_THROUGH.test(text)) s.throughWalls = THROUGH_WALLS.find(([, written]) => written.test(text))?.[0] ?? ''
  return s
}

export function sensesOf(hero: Fighter): Senses {
  const total = sensesIn('', hero)
  for (const p of hero.written.powers) {
    const s = sensesIn(p.text, hero.written)
    total.sight += s.sight
    total.hearing += s.hearing
    total.stealthLevels += s.stealthLevels
    for (const k of ['farSight', 'farHearing', 'stealth', 'dangerSense'] as const) total[k] = Math.max(total[k], s[k])
    total.throughWalls ||= s.throughWalls
  }
  if (total.stealth > 0) total.stealth += total.stealthLevels
  return total
}

/** How the character sheet shows what a power adds; '' if nothing. */
export function describeSenses(text: string, hero: Hero): string {
  const { sight, hearing, farSight, farHearing, stealthLevels, stealth, dangerSense, throughWalls } = sensesIn(text, hero)
  return [
    sight > 0 && `+${sight} ${hearing === sight ? '' : 'Sight '}Perception`,
    hearing > 0 && hearing !== sight && `+${hearing} Hearing Perception`,
    farSight > 0 && `Telescopic Sight, +${farSight} vs. range`,
    farHearing > 0 && `Telescopic Hearing, +${farHearing} vs. range`,
    stealthLevels > 0 && `+${stealthLevels} Stealth`,
    stealth > 0 && `Stealth ${stealth}-`,
    dangerSense > 0 && `Danger Sense ${dangerSense}-`,
    throughWalls && `${throughWalls}, through walls`,
  ].filter(Boolean).join('; ')
}

/** How far away (in hexes between the two) a Perception roll made by this
 * much notices someone: 4", doubling for every 2 points, as the Range
 * Modifier does. Telescopic senses extend that, but can't mend a failed roll. */
export function noticedAt(madeBy: number, telescopic = 0): number {
  return madeBy < 0 ? UNNOTICED : Math.min(FARTHEST, 4 * 2 ** Math.floor((madeBy + telescopic) / 2))
}

export interface Look {
  distance: number
  /** What the other made a Stealth roll by, which also hampers Danger Sense. */
  hidden: number
  /** The rolls, for the log. */
  rolls: string
}

/** Rolls Perception, by whichever of sight and hearing reaches farther,
 * against the other's Stealth, if they have it: whatever Stealth is made by
 * comes off the Perception roll (p. 353). `bonus` adds to the roll: for
 * shots that have flown past, when looking again. */
export function look(viewer: Fighter, other: Fighter, bonus = 0): Look {
  const senses = sensesOf(viewer)
  const { stealth } = sensesOf(other)
  const roll = attackRoll()
  const stealthRoll = stealth > 0 ? attackRoll() : 0
  const hidden = Math.max(0, stealth - stealthRoll)
  const by = (name: string, sharper: number, far: number) => {
    const needs = perceptionOf(viewer) + sharper + bonus
    return { name, needs, far, distance: noticedAt(needs - roll - hidden, far) }
  }
  const sight = by('sight', senses.sight, senses.farSight)
  const hearing = by('hearing', senses.hearing, senses.farHearing)
  const best = hearing.distance > sight.distance || (hearing.distance === sight.distance && hearing.needs > sight.needs) ? hearing : sight

  let rolls = `Perception ${best.needs}-${best === hearing ? ' by hearing' : ''}, rolls ${roll}`
  if (bonus > 0) rolls = rolls.replace('-', `- with +${bonus} for the shots that missed`)
  if (best.far > 0) rolls += `, telescopic ${best.name} +${best.far}`
  if (stealth > 0) rolls += `; ${other.name}'s Stealth ${stealth}-, rolls ${stealthRoll}`
  return { distance: best.distance, hidden, rolls }
}

/** A Danger Sense roll against a surprise attack (Talent, and p. 353 for
 * Stealth against it); null without Danger Sense. */
export function senseDanger(hero: Fighter, hidden: number): { success: boolean; rolls: string } | null {
  const { dangerSense } = sensesOf(hero)
  if (dangerSense === 0) return null
  const roll = attackRoll()
  return { success: roll <= dangerSense - hidden, rolls: `${dangerSense}-${hidden > 0 ? `, -${hidden} for Stealth` : ''}, rolls ${roll}` }
}
