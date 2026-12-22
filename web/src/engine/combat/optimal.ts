/**
 * "Optimal Attack": picks the attack and skill-level split (OCV, DCV,
 * damage) that does the most expected harm to the opponent, less the harm
 * the hero can expect from the opponent before acting again.
 *
 * Harm is measured as progress towards taking a character out: the larger
 * of the share of their remaining STUN and of their remaining BODY that a
 * blow removes, capped at 1 (overkill counts for nothing). Expected values
 * are exact: damage dice are worked through as probability distributions,
 * after defenses and damage reduction as CombatHero.takeDamage applies them.
 *
 * A choice scores
 *
 *   hit x harm - returns x threat - END overspent
 *
 * where hit is the chance to hit, harm the expected harm of a hit, and
 * threat the expected harm from the opponent's best attack against the
 * hero's DCV. "returns" is how many of those attacks to expect before the
 * hero's next phase. If the opponent has n actions in that time (not
 * counting one spent unstunning), then
 *
 *   returns = n x (1 - hit x down) - hit x stun
 *
 * where down is the chance that a hit leaves the opponent unconscious (STUN
 * 0 or less) or dying (BODY 0 or less), which ends the fight, and stun the
 * chance that it stuns them (STUN past defenses at least their CON) without
 * putting them down, which costs them one action. Both come from the same
 * exact damage odds as harm. Stunning an opponent who is already stunned
 * gains nothing, since they unstun on their next action either way, so the
 * stun term is then left out; so is it when n is 0.
 *
 * A knockout thus counts twice, on purpose: as harm done (the full 1) and
 * as harm the hero is spared. These are different things, not one counted
 * double.
 *
 * Not modelled:
 * - Knockback and its damage, which can also stun or knock out.
 * - A stunned opponent's halved DCV. In a duel it only helps the hero's
 *   next attack when the opponent has no action before it, and trying it
 *   changed one test fight in 1,200. (An opponent already stunned is handled: their
 *   current, halved DCV is what the hero aims at.)
 * - A stun whose lost action falls after the hero's next phase (n is 0).
 *   The next decision does see it, as one action fewer.
 * - The opponent's blow stunning the hero.
 * - Moving to keep range.
 */
import { f32, int, jround } from '../java'
import { Attack, TARGET_ECV, rangeMod } from './actions'
import { type Defense, isResistant, nonResistant } from './defense'
import type { CombatHero } from './combatHero'
import { DCV as DCV_LEVELS, OCV as OCV_LEVELS, SkillLevels } from './powers'
import { phasesFor } from './speedChart'

export interface Choice {
  attack: Attack
  OCVLevels: number
  DCVLevels: number
  damageLevels: number
  /** Expected harm done, less expected harm taken (see above). */
  score: number
}

// ---- dice -------------------------------------------------------------

/** Joint distribution of (STUN, BODY), keyed STUN * KEY + BODY. */
type Dist = Map<number, number>
const KEY = 4096

function convolve(a: Dist, outcomes: [number, number][], p: number): Dist {
  const out: Dist = new Map()
  for (const [k, q] of a) {
    for (const [s, b] of outcomes) {
      const key = k + s * KEY + b
      out.set(key, (out.get(key) ?? 0) + q * p)
    }
  }
  return out
}

const WHOLE_DIE: [number, number][] = [1, 2, 3, 4, 5, 6].map((d) => [d, d === 6 ? 2 : d > 1 ? 1 : 0])
const HALF_DIE: [number, number][] = [1, 2, 3, 4, 5, 6].map((d) => [int((d + 1) / 2), d === 6 ? 1 : 0])
/** Killing STUN multiplier: 1d6-1, minimum 1. */
const STUN_MULTIPLIER: [number, number][] = [[1, 2 / 6], [2, 1 / 6], [3, 1 / 6], [4, 1 / 6], [5, 1 / 6]]

const distCache = new Map<string, Dist>()

/** Rolled damage before defenses, exactly as the Damage constructor rolls it. */
export function rolled(damageClass: number, isKilling: boolean, isStunOnly: boolean): Dist {
  const cacheKey = `${damageClass}|${isKilling}|${isStunOnly}`
  const hit = distCache.get(cacheKey)
  if (hit) return hit
  let dice: number
  let remainder: number
  if (isKilling) {
    dice = int(f32(damageClass / 3))
    remainder = f32(f32(damageClass / 3) - dice)
  } else {
    dice = int(damageClass)
    remainder = f32(damageClass - dice)
  }
  let d: Dist = new Map([[0, 1]])
  for (let i = 0; i < dice; ++i) d = convolve(d, WHOLE_DIE, 1 / 6)
  if (remainder >= 0.5) d = convolve(d, HALF_DIE, 1 / 6)
  else if (remainder > 0.33) d = convolve(d, [[1, 0]], 1)
  if (isKilling) {
    // the dice total is the BODY; STUN is that times the multiplier
    const k: Dist = new Map()
    for (const [key, p] of d) {
      const body = Math.floor(key / KEY)
      for (const [m, q] of STUN_MULTIPLIER) {
        const nk = body * m * KEY + body
        k.set(nk, (k.get(nk) ?? 0) + p * q)
      }
    }
    d = k
  }
  if (isStunOnly) {
    const s: Dist = new Map()
    for (const [key, p] of d) {
      const nk = Math.floor(key / KEY) * KEY
      s.set(nk, (s.get(nk) ?? 0) + p)
    }
    d = s
  }
  if (distCache.size > 500) distCache.clear()
  distCache.set(cacheKey, d)
  return d
}

/** STUN and BODY that get through, as takeDamage and takeDamageAfterDefenses apply them. */
export function afterDefenses(
  target: CombatHero, stun: number, body: number, defense: Defense, isKilling: boolean,
): [number, number] {
  body -= target.defenses[defense]
  if (isKilling && isResistant(defense) && target.defenses[defense] > 0) stun -= target.defenses[nonResistant(defense)]
  else stun -= target.defenses[defense]
  if (body < 0) body = 0
  if (stun < body) stun = body
  const r = (x: number, red: number) => int(f32(f32(x * f32(1 - red)) + f32(0.49)))
  body = r(body, target.bodyReductions[defense])
  stun = r(stun, target.stunReductions[defense])
  if (body < 0) body = 0
  if (stun < body) stun = body
  return [stun, body]
}

/** rolled() as flat arrays, for the hot loop in expectedHarm. */
interface Odds { stun: Int32Array; body: Int32Array; p: Float64Array }
const oddsCache = new Map<Dist, Odds>()

function oddsOf(d: Dist): Odds {
  let o = oddsCache.get(d)
  if (o) return o
  o = { stun: new Int32Array(d.size), body: new Int32Array(d.size), p: new Float64Array(d.size) }
  let i = 0
  for (const [key, p] of d) {
    o.stun[i] = Math.floor(key / KEY)
    o.body[i] = key % KEY
    o.p[i++] = p
  }
  if (oddsCache.size > 500) oddsCache.clear()
  oddsCache.set(d, o)
  return o
}

/** What one hit can be expected to do. */
export interface Blow {
  /** Expected progress towards taking the target out (see the header). */
  harm: number
  /** Chance it leaves the target unconscious or dying. */
  down: number
  /** Chance it stuns the target without putting them down. */
  stun: number
}

/** The odds for one hit: the same arithmetic as afterDefenses, with the
 * target's numbers looked up once. */
export function blowOdds(attack: Attack, damageClass: number, target: CombatHero): Blow {
  const stunLeft = Math.max(target.STUN.value, 1)
  const bodyLeft = Math.max(target.BODY.value, 1)
  const defense = attack.defense
  const bodyDefense = target.defenses[defense]
  const stunDefense = attack.isKilling && isResistant(defense) && bodyDefense > 0
    ? target.defenses[nonResistant(defense)] : bodyDefense
  const bodyKept = f32(1 - target.bodyReductions[defense])
  const stunKept = f32(1 - target.stunReductions[defense])
  const half = f32(0.49)
  const odds = oddsOf(rolled(damageClass, attack.isKilling, attack.isStunOnly))
  const stunValue = target.STUN.value
  const bodyValue = target.BODY.value
  const con = target.CON.value
  let harm = 0
  let down = 0
  let stunned = 0
  for (let i = 0; i < odds.p.length; i++) {
    let body = odds.body[i] - bodyDefense
    let stun = odds.stun[i] - stunDefense
    if (body < 0) body = 0
    if (stun < body) stun = body
    body = int(f32(f32(body * bodyKept) + half))
    stun = int(f32(f32(stun * stunKept) + half))
    if (body < 0) body = 0
    if (stun < body) stun = body
    const share = stun / stunLeft > body / bodyLeft ? stun / stunLeft : body / bodyLeft
    harm += odds.p[i] * (share < 1 ? share : 1)
    if (stun >= stunValue || body >= bodyValue) down += odds.p[i]
    else if (stun >= con) stunned += odds.p[i]
  }
  return { harm, down, stun: stunned }
}

/** Chance that 3d6 rolls at most n (18 always misses). */
const CDF_3D6: number[] = (() => {
  const counts = new Array<number>(19).fill(0)
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) for (let c = 1; c <= 6; c++) counts[a + b + c]++
  const cdf: number[] = []
  let sum = 0
  for (let n = 0; n <= 18; n++) cdf.push((sum += counts[n]) / 216)
  return cdf
})()

export function hitChance(toHit: number): number {
  return CDF_3D6[Math.max(0, Math.min(17, toHit))]
}

// ---- characters -------------------------------------------------------

/** Skill levels usable with an action, as CombatHero.calculateSkillLevels counts them. */
function levelsFor(hero: CombatHero, attack: Attack): { free: number; OCVOnly: number; DCVOnly: number } {
  let free = 0
  let OCVOnly = 0
  let DCVOnly = 0
  for (const p of hero.parsedPowers) {
    if (p instanceof SkillLevels && p.applyAction(attack)) {
      if (p.type === DCV_LEVELS) DCVOnly += p.value
      else if (p.type === OCV_LEVELS) OCVOnly += p.value
      else free += p.value
    }
  }
  return { free, OCVOnly, DCVOnly }
}

const baseCV = (characteristic: number) => jround(f32(characteristic / 3))

/** An attack's OCV modifier without its current range penalty and half move. */
function baseOCV(a: Attack): number {
  return a.OCV - (a.noRangeMod ? 0 : rangeMod(a.distance)) + (a.halfMove != null ? 1 : 0)
}

/** How many times the opponent can act before the hero's next phase, after
 * the hero acts now (losing one action to unstunning if stunned). */
export function opponentActions(hero: CombatHero): number {
  const target = hero.target!
  const combat = hero.combat
  if (!combat) return 1
  const now = combat.phase
  const ours = phasesFor(hero.SPD.value)
  const next = ours.find((s) => s > now) ?? ours[0] + 12
  // on a shared segment the higher DEX (hero1) goes first
  const theyGoFirst = combat.hero1 === target
  let n = combat.actsLaterThisSegment(target) ? 1 : 0
  for (const s of phasesFor(target.SPD.value)) {
    for (const seg of [s, s + 12]) {
      if (seg > now && (seg < next || (seg === next && theyGoFirst))) n++
    }
  }
  if (target.stunned && n > 0) n--
  return n
}

/** The most harm the opponent can expect to do with one of their attacks,
 * against the hero at this hex and DCV, splitting their usable skill levels
 * between OCV and damage however suits them best. (Levels they might keep
 * for DCV don't change the harm they do, so aren't considered.) */
function threat(hero: CombatHero, x: number, DCV: number, harms: Map<string, number>): number {
  const foe = hero.target!
  const distance = Math.abs(x - foe.x) - 1
  const halfMove = foe.getHalfMove(foe.direction)?.distance ?? 0
  let worst = 0
  for (const a of foe.actionsVector) {
    if (!(a instanceof Attack) || a.chargesLeft() === 0) continue
    let moving = false
    let shotDistance = distance
    if (a.range < distance) {
      if (a.range + halfMove < distance) continue
      moving = true
      shotDistance = distance - halfMove
    }
    const levels = levelsFor(foe, a)
    const OCV = baseCV(foe.DEX.value) + baseOCV(a) + (a.noRangeMod ? 0 : rangeMod(Math.max(shotDistance, 0)))
      - (moving ? 1 : 0) + levels.OCVOnly
    // g levels to damage, the rest to OCV (which mental attacks can't use)
    for (let g = 0; g <= levels.free; g++) {
      const toHit = a.target === TARGET_ECV
        ? 11 + baseCV(foe.EGO.value) - hero.ECV
        : 11 + OCV + levels.free - g - DCV
      const key = `${foe.actionsVector.indexOf(a)}|${g}`
      let h = harms.get(key)
      if (h == null) harms.set(key, (h = blowOdds(a, f32(a.damageClass + f32(g / 2)), hero).harm))
      const harm = hitChance(toHit) * h
      if (harm > worst) worst = harm
    }
  }
  return worst
}

/** Expected STUN lost to overspending END, as a share of the hero's STUN. */
function exhaustion(hero: CombatHero, a: Attack): number {
  const cost = a.enduranceCost + (a.halfMove?.enduranceCost ?? 0)
  const over = Math.min(cost, cost - hero.END.value)
  if (over <= 0) return 0
  // spendEndurance: over/2 normal dice of STUN, about 1.75 STUN per point overspent
  return Math.min(1, (1.75 * over) / Math.max(hero.STUN.value, 1))
}

/** The best attack among the actions possible now, and how to spend skill levels with it. */
export function optimalAttack(hero: CombatHero, actions: readonly unknown[]): Choice | null {
  const foe = hero.target
  const attacks = actions.filter((a): a is Attack => a instanceof Attack)
  if (attacks.length === 0) return null
  const foeTurns = foe ? opponentActions(hero) : 0
  let best: Choice | null = null
  // the opponent's harm to the hero per attack, worked out once
  const foeHarms = new Map<string, number>()
  for (const a of attacks) {
    const levels = levelsFor(hero, a)
    const x = hero.x + (a.halfMove ? a.halfMove.distance * a.halfMove.direction : 0)
    const blowByDamage = new Map<number, Blow>()
    const threatByDCV = new Map<number, number>()
    const cost = exhaustion(hero, a)
    for (let o = 0; o <= levels.free; o++) {
      for (let d = 0; d <= levels.free - o; d++) {
        const g = levels.free - o - d
        let score = -cost
        if (foe) {
          const toHit = a.target === TARGET_ECV
            ? 11 + hero.ECV - foe.ECV
            : 11 + baseCV(hero.DEX.value) + a.OCV + o + levels.OCVOnly - foe.DCV
          const damageClass = f32(a.damageClass + f32(g / 2))
          let blow = blowByDamage.get(g)
          if (blow == null) blowByDamage.set(g, (blow = blowOdds(a, damageClass, foe)))
          const hit = hitChance(toHit)
          score += hit * blow.harm
          if (foeTurns > 0) {
            const DCV = baseCV(hero.DEX.value) + a.DCV + d + levels.DCVOnly
            let danger = threatByDCV.get(DCV)
            if (danger == null) threatByDCV.set(DCV, (danger = threat(hero, x, DCV, foeHarms)))
            // A blow that puts the opponent down costs them every action. One
            // that stuns them costs one action, unless they are stunned
            // already: then they unstun on their next action all the same.
            let turns = foeTurns * (1 - hit * blow.down)
            if (!foe.stunned) turns -= hit * blow.stun
            score -= turns * danger
          }
        } else score += a.damageClass // no opponent yet: biggest dice
        const better = best == null || score > best.score + 1e-9
          || (Math.abs(score - best.score) <= 1e-9 && a.enduranceCost < best.attack.enduranceCost)
        if (better) best = { attack: a, OCVLevels: o, DCVLevels: d, damageLevels: g, score }
      }
    }
  }
  return best
}
