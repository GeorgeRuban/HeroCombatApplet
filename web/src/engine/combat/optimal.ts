/**
 * "Optimal Attack": picks the attack and skill-level split (OCV, DCV,
 * damage) that does the most expected harm to the opponent, less the harm
 * the hero can expect from the opponent before acting again. It may back
 * off first, or move instead of attacking, to shoot from out of reach; or
 * dodge, to sit out an attack and strike when the opponent can't answer.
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
 * chance that it stuns them (more STUN past defenses than their CON) without
 * putting them down, which costs them one action. Both come from the same
 * exact damage odds as harm. Stunning an opponent who is already stunned
 * gains nothing, since they unstun on their next action either way, so the
 * stun term is then left out; so is it when n is 0.
 *
 * A knockout thus counts twice, on purpose: as harm done (the full 1) and
 * as harm the hero is spared. These are different things, not one counted
 * double.
 *
 * Movement. The opponent is taken to come at the hero as hard as they can:
 * if no attack of theirs reaches (its range plus a half move), they spend
 * actions on full moves towards the hero until one does, and attack with
 * the rest. So from far enough away, n above is smaller, or nothing. To
 * use that, the hero may also:
 * - make a half move away before attacking (at any range penalty for the
 *   longer shot). Distances tried: the longest, the shortest that puts each of
 *   the opponent's attacks out of reach, and the longest at each range
 *   penalty.
 * - make a full move, away or towards, instead of attacking. Stopping
 *   places tried: as far as possible, the farthest at each range penalty,
 *   and just beyond each of the opponent's attacks' reach, now or after
 *   they have closed in. With no attack possible this is all there is, so
 *   the hero closes in.
 * To compare choices that leave the two different distances apart, each
 * score has added to it the score of the hero's best attack at their next
 * phase, from where the opponent's reply is expected to leave them.
 *
 * Backing off is held to two rules, since by score alone a hero who is
 * losing would run for ever, or shoot from where they can hardly hit:
 * - it must leave at least half (KEEP) the harm the hero could expect to
 *   do by holding their ground. A full move gives up a whole attack, so
 *   the attack that follows must do at least as much as one made now.
 * - a full move away must lead to a better attack next phase than staying
 *   would, and one worth more than it costs.
 *
 * Dodging. A hero may Dodge (+3 DCV, or more with a martial Dodge)
 * instead of attacking, with every free level in DCV, where they stand
 * or after closing in. It scores as a move does: no harm done, the
 * opponent's reply worked out against the higher DCV, plus the hero's best
 * attack at their next phase. It is tried only when the opponent gets fewer
 * actions after the hero's next phase than after this one: otherwise a
 * hero who is losing would dodge for ever.
 *
 * Recovering. If a Recovery is possible, it scores the STUN regained, as a
 * share of what the hero has left, and the STUN that the END regained should
 * save them from losing to exhaustion before the next free Recovery; both
 * times the chance that no blow spoils it, if the opponent is still to act
 * this segment. Against that stands the opponent's reply, worked out at half
 * DCV and with no Force Field. As for a Dodge, the hero's best attack at
 * their next phase is added. It is tried only when the hero is too short of
 * END for that attack: otherwise a hero under no pressure would recover
 * after every blow, and the fight would never end.
 *
 * Being prone. A maneuver that ends with the hero lying down is judged with
 * their DCV halved until their next phase. One that puts the opponent down is
 * worth a better chance to hit them next time, but only if they don't act
 * first, since they get up at the start of their phase.
 *
 * Surprise. An opponent who hasn't noticed the hero has half DCV against an
 * attack made now from beyond where they would notice them, so shooting from
 * a distance can beat closing in.
 *
 * Learned Attack is the same choice made from what the hero believes about
 * the opponent, rather than from their character sheet: see knowledge.ts.
 *
 * Not modelled:
 * - The opponent dodging or blocking (though a DCV they already have from
 *   a Dodge is what the hero aims at), and Block, which the engine lacks.
 * - Knockback and its damage, which can also stun or knock out, and usually
 *   leaves the opponent prone; nor the half phase that getting up costs them.
 * - A stunned opponent's halved DCV. In a duel it only helps the hero's
 *   next attack when the opponent has no action before it, and trying it
 *   changed one test fight in 1,200. (An opponent already stunned is handled: their
 *   current, halved DCV is what the hero aims at.)
 * - A stun whose lost action falls after the hero's next phase (n is 0).
 *   The next decision does see it, as one action fewer.
 * - The opponent's blow stunning the hero.
 * - Opponents who don't come at the hero: one who backs off too, or
 *   dodges, or moves at random leaves the hero's forecast wrong.
 * - More than one phase ahead, and what the opponent recovers.
 */
import { sizePenalty } from './growth'
import { f32, idiv, int, jround } from '../java'
import { Action, Attack, Move, RECOVER, TARGET_ECV, rangeMod } from './actions'
import { type Defense, isResistant, nonResistant } from './defense'
import type { CombatHero } from './combatHero'
import type { Fighter } from './fighter'
import type { Knowledge } from './knowledge'
import { MovementPower } from './powers'
import { phasesFor } from './speedChart'

export interface Choice {
  /** The attack to make, or null to dodge or make a full move instead. */
  attack: Attack | null
  /** The Dodge to make instead of attacking, if any. */
  dodge: Action | null
  /** Take a Recovery instead. */
  recover?: Action
  /** The full move to make; or with an attack, a half move away to make
   * first (null if there is none: a half move towards is the attack's own);
   * or with a Dodge, the half move towards to make first, if any. */
  move: Move | null
  OCVLevels: number
  DCVLevels: number
  damageLevels: number
  /** Expected harm done, less expected harm taken (see above). */
  score: number
  /** Expected harm done by the attack itself. */
  harm: number
}

// ---- dice -------------------------------------------------------------

/** Joint distribution of (STUN, BODY), keyed STUN * KEY + BODY. */
export type Dist = Map<number, number>
export const KEY = 4096

export function convolve(a: Dist, outcomes: [number, number][], p: number): Dist {
  const out: Dist = new Map()
  for (const [k, q] of a) {
    for (const [s, b] of outcomes) {
      const key = k + s * KEY + b
      out.set(key, (out.get(key) ?? 0) + q * p)
    }
  }
  return out
}

export const WHOLE_DIE: [number, number][] = [1, 2, 3, 4, 5, 6].map((d) => [d, d === 6 ? 2 : d > 1 ? 1 : 0])
const HALF_DIE: [number, number][] = [1, 2, 3, 4, 5, 6].map((d) => [int((d + 1) / 2), d >= 4 ? 1 : 0])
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
  target: Fighter, stun: number, body: number, defense: Defense, isKilling: boolean,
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

/** Average STUN and BODY one hit does, after defenses (without knockback). */
export function averageDamage(attack: Attack, damageClass: number, target: CombatHero): { STUN: number; BODY: number } {
  const average = { STUN: 0, BODY: 0 }
  for (const [key, p] of rolled(damageClass, attack.isKilling, attack.isStunOnly)) {
    const [stun, body] = afterDefenses(target, Math.floor(key / KEY), key % KEY, attack.defense, attack.isKilling)
    average.STUN += p * stun
    average.BODY += p * body
  }
  return average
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
    else if (stun > con) stunned += odds.p[i]
  }
  return { harm, down, stun: stunned }
}

/** Chance that 3d6 rolls at most n (3 always hits, 18 always misses). */
const CDF_3D6: number[] = (() => {
  const counts = new Array<number>(19).fill(0)
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) for (let c = 1; c <= 6; c++) counts[a + b + c]++
  const cdf: number[] = []
  let sum = 0
  for (let n = 0; n <= 18; n++) cdf.push((sum += counts[n]) / 216)
  return cdf
})()

export function hitChance(toHit: number): number {
  return CDF_3D6[Math.max(3, Math.min(17, toHit))]
}

// ---- characters -------------------------------------------------------

const baseCV = (characteristic: number) => jround(f32(characteristic / 3))

/** What a hero needs to roll, or less, on 3d6 to hit with an attack as it is
 * now aimed, using this many skill levels for OCV (which mental attacks can't use). */
export function toHitRoll(hero: CombatHero, a: Attack, OCVLevels: number, foe: CombatHero): number {
  return a.target === TARGET_ECV
    ? 11 + baseCV(hero.EGO.value) - foe.ECV
    : 11 + baseCV(hero.DEX.value) + a.OCV + OCVLevels - foe.DCVFrom(a.distance)
}

/** Whether the opponent is still to act this segment. If the hero only
 * believes they know the opponent's Speed: if that Speed acts now, and the
 * hero has gone first. */
function actsAfter(hero: CombatHero, believedSPD: number | null): boolean {
  const target = hero.target!
  const combat = hero.combat
  if (!combat) return false
  return believedSPD == null ? combat.actsLaterThisSegment(target)
    : combat.opening !== hero && combat.hero1 !== target && phasesFor(believedSPD).includes(combat.phase)
}

/** How many times the opponent can act before the hero's next phase, after
 * the hero acts now (losing one action to unstunning if stunned). With
 * `later`, the same count between the hero's next phase and the one after. */
export function opponentActions(hero: CombatHero, later = false, believedSPD: number | null = null): number {
  const target = hero.target!
  const combat = hero.combat
  if (!combat) return 1
  const now = combat.phase
  const theirs = phasesFor(believedSPD ?? target.SPD.value)
  // a free action before the first segment: the hero's next phase is in it
  const opening = combat.opening === hero
  const ours = phasesFor(hero.SPD.value)
  const coming = [0, 12, 24].flatMap((turn) => ours.map((s) => s + turn)).filter((s) => (opening ? s >= now : s > now))
  const from = later ? coming[0] : opening ? now - 1 : now
  const to = later ? coming[1] : coming[0]
  // on a shared segment the higher DEX (hero1) goes first
  const theyGoFirst = combat.hero1 === target
  const stillToAct = actsAfter(hero, believedSPD)
  let n = !later && stillToAct ? 1 : 0
  for (const s of theirs) {
    for (const seg of [s, s + 12, s + 24]) {
      const after = seg > from || (later && seg === from && !theyGoFirst)
      if (after && (seg < to || (seg === to && theyGoFirst))) n++
    }
  }
  if (!later && target.stunned && n > 0) n--
  return n
}

/** The farthest a hero can go in a full or half move. */
function farthest(hero: CombatHero, half: boolean): number {
  let distance = 0
  for (const p of hero.parsedPowers) {
    if (p instanceof MovementPower && p.charges !== 0) distance = Math.max(distance, half ? idiv(p.distance + 1, 2) : p.distance)
  }
  return distance
}

/** Expected STUN lost to overspending END, as a share of the hero's STUN. */
function exhaustion(hero: CombatHero, cost: number): number {
  const over = Math.min(cost, cost - hero.END.value)
  if (over <= 0) return 0
  // spendEndurance: over/2 normal dice of STUN, about 1.75 STUN per point overspent
  return Math.min(1, (1.75 * over) / Math.max(hero.STUN.value, 1))
}

/** The hero with their Force Field down. */
function unshielded(hero: CombatHero): CombatHero {
  const fields = hero.forceFields().filter((f) => f.up)
  if (fields.length === 0) return hero
  const defenses = hero.defenses.map((value, d) => fields.reduce((left, f) => left - f.defenses[d], value))
  return Object.create(hero, { defenses: { value: defenses } }) as CombatHero
}

/** One way the opponent can come at the hero: full moves to get an attack
 * within reach, then that attack each action. */
interface Reply {
  /** Full moves needed first. */
  moves: number
  /** Expected harm from each attack after that. */
  harm: number
  /** Chance that each such attack hits and hurts. */
  hit: number
  /** Hexes between the two once the first attack is made. */
  after: number
}

/** The expected harm from the opponent's best reply over n actions, given the
 * chances that the hero's blow puts them down or stuns them first. A blow
 * that puts the opponent down costs them every action. One that stuns them
 * costs one action. */
function danger(replies: Reply[], n: number, down: number, stun: number): number {
  let worst = 0
  for (const r of replies) {
    const harm = ((n - r.moves) * (1 - down) - stun) * r.harm
    if (harm > worst) worst = harm
  }
  return worst
}

/** Backing off must leave the hero at least this share of the harm they
 * could expect to do by holding their ground. */
const KEEP = 0.5

/** A hero going by what they have learned, whose best attack is expected to
 * do less than this (as a share of what the opponent has left), tries
 * something untested instead. */
const GETTING_NOWHERE = 0.1

/** The best action among those possible now, and how to spend skill levels
 * with it. With `known`, the choice is made from what the hero has learned
 * about the opponent (see knowledge.ts) rather than from the truth. */
export function optimalAttack(hero: CombatHero, actions: readonly unknown[], known: Knowledge | null = null): Choice | null {
  const best = choose(hero, actions, known, false)
  if (known == null || best?.attack == null || best.harm >= GETTING_NOWHERE) return best
  // getting nowhere: is there an attack that would do better if the
  // opponent had no defense against it? Only one not yet tested could be.
  const hopeful = choose(hero, actions, known, true)
  return hopeful?.attack != null && !known.defenses[hopeful.attack.defense] && hopeful.harm > best.harm ? hopeful : best
}

function choose(hero: CombatHero, actions: readonly unknown[], known: Knowledge | null, hopeful: boolean): Choice | null {
  const listed = actions.filter((a): a is Attack => a instanceof Attack)
  if (!hero.target) {
    // no opponent yet: biggest dice
    let best: Choice | null = null
    for (const a of listed) {
      const score = a.damageClass - exhaustion(hero, a.enduranceCost)
      if (best == null || score > best.score || (score === best.score && a.enduranceCost < best.attack!.enduranceCost)) {
        best = { attack: a, dodge: null, move: null, OCVLevels: 0, DCVLevels: 0, damageLevels: hero.levelsFor(a).free, score, harm: 0 }
      }
    }
    return best
  }
  // the opponent as they are; or, for Learned Attack, as the hero believes them to be
  const foe = known ? known.view(hero, hero.target, hopeful) : hero.target
  const usable = (h: CombatHero) => h.actionsVector.filter((a): a is Attack => a instanceof Attack && a.chargesLeft() !== 0)
  const heroAttacks = usable(hero)
  const expected = known?.expected(hero, hero.target)
  const foeAttacks = expected ? expected.map((e) => e.attack) : usable(foe)
  const heroLevels = heroAttacks.map((a) => hero.levelsFor(a))
  const foeLevels = expected ? expected.map((e) => e.levels) : foeAttacks.map((a) => foe.levelsFor(a))
  const heroCV = baseCV(hero.DEX.value)
  const heroHalf = farthest(hero, true)
  const reach = known?.movement(hero, hero.target)
  const foeHalf = reach ? reach.half : farthest(foe, true)
  const foeFull = reach ? reach.full : farthest(foe, false)
  // the opponent's Speed, if the hero has yet to learn it: their own
  const believedSPD = known && !known.speed ? hero.SPD.value : null
  const foeTurns = opponentActions(hero, false, believedSPD)
  // END a Force Field will take before anything else this phase, unless a
  // Recovery is no longer possible because the phase has already begun
  const canRecover = actions.includes(RECOVER)
  const fields = canRecover ? hero.forceFields().reduce((sum, f) => sum + f.enduranceCost, 0) : 0
  const upkeep = fields <= hero.END.value ? fields : 0

  // the opponent's harm to the hero per attack and damage levels, worked out once
  const foeHarms = new Map<number, number>()
  const replyCache = new Map<number, Reply[]>()
  /** How the opponent can come at the hero from this many hexes away, splitting
   * their usable skill levels between OCV and damage however suits them best.
   * (Levels they might keep for DCV don't change the harm they do, so aren't
   * considered.) */
  function replies(distance: number, DCV: number, halved = false, recovering = false): Reply[] {
    DCV = Math.max(0, DCV - sizePenalty(hero.growth))
    if (halved) DCV = idiv(DCV + 1, 2)
    // recovering, they have no Force Field (and this is asked only once, so isn't remembered)
    const victim = recovering ? unshielded(hero) : hero
    const harms = recovering ? new Map<number, number>() : foeHarms
    const cacheKey = distance * 1024 + DCV + 512
    let out = recovering ? undefined : replyCache.get(cacheKey)
    if (out) return out
    out = []
    if (!recovering) replyCache.set(cacheKey, out)
    foeAttacks.forEach((a, i) => {
      const short = distance - a.range - foeHalf
      if (short > 0 && foeFull === 0) return
      const moves = short > 0 ? Math.ceil(short / foeFull) : 0
      const from = Math.max(0, distance - moves * foeFull)
      const halfMove = a.range < from ? Math.min(foeHalf, from) : 0
      const levels = foeLevels[i]
      const OCV = baseCV(foe.DEX.value) + a.baseOCV + (a.noRangeMod ? 0 : rangeMod(from - halfMove)) + levels.OCVOnly
      let worst = 0
      let hit = 0
      // g levels to damage, the rest to OCV (which mental attacks can't use)
      for (let g = 0; g <= levels.free; g++) {
        const toHit = a.target === TARGET_ECV
          ? 11 + baseCV(foe.EGO.value) - hero.ECV
          : 11 + OCV + levels.free - g - DCV
        let h = harms.get(i * 64 + g)
        if (h == null) harms.set(i * 64 + g, (h = blowOdds(a, f32(a.damageClass + f32(g / 2)), victim).harm))
        const harm = hitChance(toHit) * h
        if (harm > worst) {
          worst = harm
          hit = hitChance(toHit)
        }
      }
      out!.push({ moves, harm: worst, hit, after: from - halfMove })
    })
    return out
  }

  /** Hexes between the two at the hero's next phase, if the opponent spends
   * n actions on the reply that hurts most (or, if none can hurt yet, on
   * the one soonest in reach). */
  function gapAfter(options: Reply[], distance: number, n: number): number {
    let best: Reply | null = null
    let most = -1
    for (const r of options) {
      const harm = Math.max(0, n - r.moves) * r.harm
      if (harm > most || (harm === most && r.moves < best!.moves)) {
        best = r
        most = harm
      }
    }
    if (best == null || n === 0) return distance
    return n > best.moves ? best.after : Math.max(0, distance - n * foeFull)
  }

  const retreatCache = new Map<number, number[]>()
  /** Half moves away worth trying: the longest, the shortest that puts each
   * of the opponent's attacks out of reach, and the longest at each range penalty. */
  function retreats(distance: number): number[] {
    let out = retreatCache.get(distance)
    if (!out) {
      const tries = new Set([heroHalf])
      for (const a of foeAttacks) tries.add(a.range + foeHalf + 1 - distance)
      for (const edge of [4, 8, 16, 32, 64]) tries.add(edge - distance)
      retreatCache.set(distance, (out = [...tries].filter((h) => h >= 1 && h <= heroHalf)))
    }
    return out
  }

  const blows = new Map<number, Blow>()
  const futures = new Map<number, Choice | null>()
  const laterTurns = opponentActions(hero, true, believedSPD)
  // an opponent lying down gets up if they act before the hero's next phase
  // (and has noticed the hero by then)
  const laterDCV = foe.DCVIf((foe.prone || foe.recovering != null) && foeTurns === 0)
  /** The hero's best attack at their next phase, from this far away. */
  function future(distance: number, foeDCV = laterDCV): Choice | null {
    const key = distance * 256 + foeDCV
    let choice = futures.get(key)
    if (choice === undefined) futures.set(key, (choice = bestAttack(distance, laterTurns, false, foeDCV)))
    return choice
  }

  /** What an attack does to the opponent on average: the chance to hit times the harm. */
  function harmDone(i: number, OCV: number, o: number, g: number, foeDCV: number): number {
    const a = heroAttacks[i]
    let blow = blows.get(i * 64 + g)
    if (blow == null) blows.set(i * 64 + g, (blow = blowOdds(a, f32(a.damageClass + f32(g / 2)), foe)))
    const hit = hitChance(a.target === TARGET_ECV
      ? 11 + baseCV(hero.EGO.value) - foe.ECV
      : 11 + heroCV + OCV + o + heroLevels[i].OCVOnly - foeDCV)
    return hit * blow.harm
  }

  const standingCache = new Map<number, number>()
  /** The most harm the hero can expect to do from this far away without backing off. */
  function standing(distance: number): number {
    let most = standingCache.get(distance)
    if (most != null) return most
    most = 0
    heroAttacks.forEach((a, i) => {
      const halfMove = a.range >= distance ? 0 : Math.min(heroHalf, distance)
      if (a.range + halfMove < distance) return
      const OCV = a.baseOCV + (a.noRangeMod ? 0 : rangeMod(distance - halfMove))
      const DCV = foe.DCVFrom(distance - halfMove)
      for (let o = 0; o <= heroLevels[i].free; o++) most = Math.max(most!, harmDone(i, OCV, o, heroLevels[i].free - o, DCV))
    })
    standingCache.set(distance, most)
    return most
  }

  /** The best attack from this many hexes away, with n opponent's actions to
   * follow. `now` is for the choice in hand, rather than a look ahead: only
   * then do the hero's END, the opponent's being stunned, and what the next
   * phase is worth count, and only the attacks listed are tried. */
  function bestAttack(distance: number, n: number, now: boolean, laterDCV = 0): Choice | null {
    // no half move now if the hero has just spent half the phase getting up
    const half = now && hero.halfPhase ? 0 : heroHalf
    let best: Choice | null = null
    let bestEND = 0
    heroAttacks.forEach((a, i) => {
      if (now && !listed.includes(a)) return
      // half moves: none if in range (or some away); else as far towards as possible
      let halfMoves: number[]
      if (a.range >= distance) halfMoves = [0, ...(half === 0 ? [] : retreats(distance)).filter((h) => distance + h <= a.range).map((h) => -h)]
      else if (a.range + half >= distance) halfMoves = [Math.min(half, distance)]
      else return
      const levels = heroLevels[i]
      for (const halfMove of halfMoves) {
        const gap = distance - halfMove
        const OCV = a.baseOCV + (a.noRangeMod ? 0 : rangeMod(gap))
        const move = !now || halfMove === 0 ? null
          : halfMove > 0 ? hero.getHalfMove(hero.direction) : hero.getHalfMove(-hero.direction, -halfMove)
        const END = a.enduranceCost + (move?.enduranceCost ?? 0)
        const foeDCV = now ? foe.DCVFrom(gap) : laterDCV
        const cost = now ? exhaustion(hero, END + upkeep) : 0
        for (let o = 0; o <= levels.free; o++) {
          for (let d = 0; d <= levels.free - o; d++) {
            const g = levels.free - o - d
            const harm = harmDone(i, OCV, o, g, foeDCV)
            if (halfMove < 0 && harm < KEEP * standing(distance)) continue
            const blow = blows.get(i * 64 + g)!
            const hit = harm > 0 ? harm / blow.harm : 0
            let score = harm - cost
            let gapNext = gap
            if (n > 0) {
              const options = replies(gap, heroCV + a.DCV + d + levels.DCVOnly, a.selfFalls)
              // stunning an opponent already stunned gains nothing: they
              // unstun on their next action all the same
              score -= danger(options, n, hit * blow.down, now && foe.stunned ? 0 : hit * blow.stun)
              gapNext = gapAfter(options, gap, n)
            }
            if (now) {
              const next = future(gapNext)?.score ?? 0
              score += next
              // an opponent who falls and can't act first is an easier target next time
              if (a.targetFalls && n === 0) score += hit * ((future(gapNext, foe.DCVIf(true))?.score ?? 0) - next)
            }
            const better = best == null || score > best.score + 1e-9
              || (Math.abs(score - best.score) <= 1e-9 && END < bestEND)
            if (better) {
              best = { attack: a, dodge: null, move: halfMove < 0 ? move : null, OCVLevels: o, DCVLevels: d, damageLevels: g, score, harm }
              bestEND = END
            }
          }
        }
      }
    })
    return best
  }

  const distance = Math.abs(hero.x - foe.x) - 1
  let best = bestAttack(distance, foeTurns, true)
  // Full moves, with every free level in DCV. Stopping places worth trying:
  // as far as possible, the farthest at each range penalty, and just beyond
  // the reach of each of the opponent's attacks, now or after they close in.
  const full = farthest(hero, hero.halfPhase)
  const ways = new Set(actions.filter((m): m is Move => m instanceof Move).map((m) => m.direction))
  if (full > 0 && ways.size > 0) {
    const gaps = new Set([Math.max(0, distance - full), distance + full, 4, 8, 16, 32, 64])
    for (const a of foeAttacks) {
      for (let k = 0; k <= foeTurns; k++) gaps.add(a.range + foeHalf + 1 + k * foeFull)
    }
    for (const gap of gaps) {
      const away = gap > distance
      const direction = away ? -hero.direction : hero.direction
      // as findActions has it, never back off beyond the longest attack
      if (gap === distance || Math.abs(gap - distance) > full || (away && gap > hero.range) || !ways.has(direction)) continue
      const m = hero.getMove(direction, Math.abs(gap - distance))
      if (m == null) continue
      const levels = hero.levelsFor(m)
      const options = replies(gap, heroCV + m.DCV + levels.free + levels.DCVOnly)
      const then = future(foeTurns > 0 ? gapAfter(options, gap, foeTurns) : gap)
      const next = then?.score ?? 0
      // Back off only to a better place to attack from, never just to get
      // away; and since that takes two phases for one attack, only if that
      // attack does twice the share of harm that must be kept.
      if (away && (next <= Math.max(0, future(distance)?.score ?? 0) || then!.harm < 2 * KEEP * standing(distance))) continue
      const score = next - exhaustion(hero, m.enduranceCost + upkeep) - (foeTurns > 0 ? danger(options, foeTurns, 0, 0) : 0)
      if (best == null || score > best.score + 1e-9) {
        best = { attack: null, dodge: null, move: m, OCVLevels: 0, DCVLevels: levels.free, damageLevels: 0, score, harm: 0 }
      }
    }
  }
  // A Dodge instead of attacking, with every free level in DCV, where it
  // stands or after closing in. Only when the opponent gets fewer actions
  // after the hero's next phase than after this one: that is, to sit out
  // the opponent's attacks and strike when they can't answer. Otherwise a
  // hero who is losing would dodge for ever.
  // (Nor against an opponent who hasn't noticed the hero, and so won't attack.)
  if (foeTurns > laterTurns && !hero.target.unaware) {
    for (const a of actions) {
      if (!(a instanceof Action) || a instanceof Attack || a instanceof Move || a.original == null || a.chargesLeft() === 0) continue
      const levels = hero.levelsFor(a)
      const closing = hero.getHalfMove(hero.direction)
      for (const m of closing ? [null, closing] : [null]) {
        const gap = distance - (m?.distance ?? 0)
        const options = replies(gap, heroCV + a.DCV + levels.free + levels.DCVOnly)
        const score = (future(gapAfter(options, gap, foeTurns))?.score ?? 0)
          - exhaustion(hero, a.enduranceCost + (m?.enduranceCost ?? 0) + upkeep) - danger(options, foeTurns, 0, 0)
        if (best == null || score > best.score + 1e-9) {
          best = { attack: null, dodge: a, move: m, OCVLevels: 0, DCVLevels: levels.free, damageLevels: 0, score, harm: 0 }
        }
      }
    }
  }
  if (canRecover && (future(distance)?.attack?.enduranceCost ?? 0) + fields > hero.END.value) {
    const REC = hero.REC.value
    const phase = hero.combat?.phase ?? 12
    // at the end of segment 12 another Recovery comes free
    const free = phase === 12 ? REC : 0
    const regained = (c: 'STUN' | 'END') => Math.max(0, Math.min(REC, hero.original[c].value - hero[c].value - free))
    // END they would otherwise run short by before the next free Recovery
    const acts = phasesFor(hero.SPD.value).filter((s) => phase === 12 || s > phase).length
    const short = acts * ((best?.attack?.enduranceCost ?? 0) + fields) - hero.END.value - free
    const saved = 1.75 * Math.max(0, Math.min(regained('END'), short))
    const gain = Math.min(1, (regained('STUN') + saved) / Math.max(hero.STUN.value, 1))
    const options = replies(distance, heroCV, true, true)
    const spoiled = actsAfter(hero, believedSPD) && !foe.stunned && !hero.target.unaware
      ? Math.max(0, ...options.filter((r) => r.moves === 0 && r.harm > 0).map((r) => r.hit)) : 0
    const score = (1 - spoiled) * gain - danger(options, foeTurns, 0, 0)
      + (future(gapAfter(options, distance, foeTurns))?.score ?? 0)
    if (best == null || score > best.score + 1e-9) {
      best = { attack: null, dodge: null, recover: RECOVER, move: null, OCVLevels: 0, DCVLevels: 0, damageLevels: 0, score, harm: 0 }
    }
  }
  return best
}
