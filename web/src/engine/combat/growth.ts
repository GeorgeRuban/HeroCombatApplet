/** Growth: heroes who can grow fight at full size throughout. */
import { Hero, type Power } from '../hero'
import { f32, idiv, parseInt32 } from '../java'
import { ENERGY_DEFENSE, PHYSICAL_DEFENSE } from './defense'
import { AttackPower, DefensePower, OCV, ParsedPower, SkillLevels } from './powers'

export class Growth extends ParsedPower {
  readonly levels: number
  /** Whether the hero's written STR, BODY and STUN already count these levels. */
  readonly included: boolean

  constructor(p: Power, levels: number, included: boolean) {
    super()
    this.copyPower(p)
    this.levels = levels
    this.included = included
  }

  override shortForm(): string {
    const n = this.levels
    let buf = `${n} level${n === 1 ? '' : 's'} Growth: `
    if (!this.included) buf += `+${n * 5} STR, +${n} BODY, +${n} STUN, `
    buf += `-${n}" knockback`
    if (n >= 3) buf += `, -${sizePenalty(n)} DCV, ${reachOf(n)}" reach`
    return buf
  }
}

/** What so many levels of Growth take off DCV. */
export const sizePenalty = (levels: number) => 2 * idiv(levels, 3)

/** How far away someone with so many levels of Growth can hit hand to hand. */
export const reachOf = (levels: number) => (levels < 3 ? 0 : 2 ** (idiv(levels, 3) - 1))

/** "8 levels Growth 0 End", say. Growth that is always on is usually counted
 * in the written characteristics; if so, the STR cost less than full price. */
function parseLevels(p: Power, hero: Hero): Growth | null {
  const m = /^(\d+) levels? (?:of )?growth/i.exec(p.text)
  if (!m) return null
  const discounted = hero.STR.cost < hero.STR.boughtValue - 10
  return new Growth(p, parseInt32(m[1]), /always on|persist/i.test(p.text) && discounted)
}

/** Levels of Growth, and powers that come with size: "+15 pd / +15 ed,
 * +1/level of growth" or "+7 w/HTH OCV, +1/2 levels of growth". */
export function parseGrowth(p: Power, hero: Hero): ParsedPower | null {
  const defense = /^\+(\d+)(?: pd)? ?\/ ?\+?(\d+) (?:pd\/)?ed\b.*growth/i.exec(p.text)
  if (defense) {
    const d = new DefensePower('Growth', p)
    d.defenses[PHYSICAL_DEFENSE] = parseInt32(defense[1])
    d.defenses[ENERGY_DEFENSE] = parseInt32(defense[2])
    return d
  }
  const levels = /^\+(\d+) (w\/HTH )?OCV.*growth/i.exec(p.text)
  if (levels) {
    const sl = new SkillLevels()
    sl.copyPower(p)
    sl.type = OCV
    sl.value = parseInt32(levels[1])
    if (levels[2]) sl.with = 'HTH'
    return sl
  }
  return parseLevels(p, hero)
}

/** All a hero's levels of Growth. */
export const growthLevels = (h: Hero) => h.powers.reduce((sum, p) => sum + (parseLevels(p, h)?.levels ?? 0), 0)

/** The hero at full size: with the STR, BODY and STUN of any Growth not
 * already counted in their characteristics. (It adds no figured ones.) */
export function grown(h: Hero): Hero {
  const added = h.powers.reduce((sum, p) => {
    const g = parseLevels(p, h)
    return g && !g.included ? sum + g.levels : sum
  }, 0)
  if (added === 0) return h
  const big = new Hero()
  big.copy(h)
  big.STR.value += added * 5
  big.BODY.value += added
  big.STUN.value += added
  return big
}

/** Adjusts a power written for normal size to a grown hero's STR. */
export function applyGrownStrength(pp: ParsedPower, strength: AttackPower, STR: number): void {
  if (pp === strength) {
    // "0 End on 50 Str" leaves the STR above that at full END
    const m = /(\d+) str/i.exec(pp.text)
    if (m) strength.enduranceCost += idiv(Math.max(0, STR - parseInt32(m[1])) + 4, 10)
  } else if (pp instanceof AttackPower && pp.isMartial && !pp.isKilling && !pp.isStunOnly) {
    // "Strike +2d6 = 7d6" gives the total for normal STR
    const plus = /\+(\d+)d6/.exec(pp.text)
    pp.damageClass = plus ? f32(strength.damageClass + parseInt32(plus[1])) : Math.max(pp.damageClass, strength.damageClass)
  }
}
