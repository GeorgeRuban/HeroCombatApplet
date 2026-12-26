/**
 * The app's controller: the roster, the two combatant panels and the fight.
 * Mirrors the event handling in hero/gui/CombatApplet.java and HeroLister.java
 * (when a new fight starts, what happens after each Fight button, how edits
 * are applied). Engine objects are mutable, so the store bumps a version
 * number on every change and React re-renders from it.
 */
import { Combat } from '../engine/combat/combat'
import { CombatHero, LEARNED_ATTACK, SPECIAL_ACTIONS } from '../engine/combat/combatHero'
import { type Action, Attack, Move } from '../engine/combat/actions'
import { averageDamage, hitChance, toHitRoll } from '../engine/combat/optimal'
import { Hero } from '../engine/hero'
import { f32 } from '../engine/java'
import { actionMs, DEFAULT_SPEED, SPEEDS } from './pacing'

const SOUND_KEY = 'hero-combat-sound'
const ODDS_KEY = 'hero-combat-odds'
const APART_KEY = 'hero-combat-start-apart'
/** How long auto mode shows where the heroes start, at 1x. */
const MEETING_MS = 1500

/** An on/off setting, on unless it was turned off. */
function readSetting(key: string): boolean {
  try {
    return localStorage.getItem(key) !== 'off'
  } catch {
    return true
  }
}

function saveSetting(key: string, on: boolean): void {
  try {
    localStorage.setItem(key, on ? 'on' : 'off')
  } catch {
    // storage unavailable (private mode): just don't remember it
  }
}
import { isNetBook, readNetBook } from '../engine/parser/netBook'
import { LineReader, SamBellParser, toSamBell } from '../engine/parser/samBell'

/** What a fighter's panel shows: the sheet until a fight starts, unless the
 * user switches. */
export type View = 'combat' | 'sheet' | 'edit'
export type FightStep = 'phase' | 'round' | 'turn'

export interface Side {
  hero: CombatHero | null
  /** Roster entry the hero was made from. */
  source: Hero | null
  view: View
  /** Index of the choice (a strategy or an action) in
   * hero.currentActionsVector; -1 if the chosen action isn't possible now. */
  strategyIndex: number
  /** The strategy the computer plays this side with, when it is in charge. */
  computer: Action
  editText: string
  editError: string | null
}

function newSide(): Side {
  return { hero: null, source: null, view: 'sheet', strategyIndex: -1, computer: LEARNED_ATTACK, editText: '', editError: null }
}

const readHeroes = (text: string) => (isNetBook(text) ? readNetBook(text) : new SamBellParser().readAll(text))

export class Arena {
  roster: Hero[] = []
  sides: [Side, Side] = [newSide(), newSide()]
  combat: Combat | null = null
  /** Combatant name -> side, fixed when the fight starts (names may get a 1/2 suffix). */
  private combatSides = new Map<string, number>()
  message: string | null = null
  loadError: string | null = null

  version = 0
  private listeners = new Set<() => void>()

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  getVersion = () => this.version
  private changed() {
    this.version++
    this.listeners.forEach((fn) => fn())
  }

  /** Groups in order of first appearance. */
  groups(): string[] {
    return [...new Set(this.roster.map((h) => h.group))]
  }

  /** Replaces the roster with heroes from Sam Bell text or Net Book sheets. */
  loadRoster(text: string): void {
    const { heroes, error } = readHeroes(text)
    this.roster = heroes
    this.loadError = error ? `Stopped reading after ${heroes.length} heroes: ${error.message}` : null
    this.stopAuto()
    this.combat = null
    this.combatSides.clear()
    this.message = null
    this.sides = [newSide(), newSide()]
    this.changed()
  }

  /** Adds heroes from the user's own files, of Sam Bell text or Net Book sheets. */
  appendFiles(files: { name: string; text: string }[]): number {
    const problems: string[] = []
    let count = 0
    for (const { name, text } of files) {
      const { heroes, error } = readHeroes(text)
      this.roster.push(...heroes)
      count += heroes.length
      if (error) problems.push(`${name}: ${error.message}`)
      else if (heroes.length === 0) problems.push(`${name}: no heroes found`)
    }
    this.loadError = problems.length > 0 ? `Read ${count} heroes, but not everything. ${problems.join('; ')}` : null
    this.changed()
    return count
  }

  setView(side: number, view: View): void {
    const s = this.sides[side]
    if (view === 'edit' && s.view !== 'edit') {
      s.editText = s.hero?.text ?? ''
      s.editError = null
    }
    s.view = view
    this.changed()
  }

  /** HeroLister.setHero: a fresh CombatHero, which also ends any fight it was in. */
  selectHero(side: number, h: Hero): void {
    const s = this.sides[side]
    s.source = h
    s.view = 'sheet'
    this.message = null
    s.hero = new CombatHero(h)
    // a new hero is played by the computer, as it last played this side
    s.hero.actionChoice = s.computer
    s.editText = h.text ?? ''
    s.editError = null
    this.refreshCombatOptions(s)
    // the other hero's fight is over too: back to full strength for the next
    const other = this.sides[1 - side]
    if (other.hero?.target) {
      other.hero.reinitialize()
      other.hero.direction = 0
      this.refreshCombatOptions(other)
    }
    this.changed()
  }

  /** HeroLister.setCombatOptions. Note selectAction re-rolls random choices. */
  private refreshCombatOptions(s: Side): void {
    const hero = s.hero
    if (!hero) return
    const actions = hero.findActions()
    const choice = hero.actionChoice
    // a move is made again at whatever distance suits (see selectAction)
    const wanted = choice instanceof Move ? hero.getMove(choice.direction) : choice
    s.strategyIndex = actions.findIndex((a) => wanted?.equals(a))
    hero.selectAction(hero.actionChoice)
  }

  chooseStrategy(side: number, index: number): void {
    const s = this.sides[side]
    if (!s.hero) return
    s.strategyIndex = index
    if (index < SPECIAL_ACTIONS.length) s.computer = SPECIAL_ACTIONS[index]
    s.hero.selectActionAt(index)
    this.changed()
  }

  /** Hands the hero to the computer, playing as it last did on this side. */
  playComputer(side: number): void {
    if (this.strategy(side) == null) this.chooseStrategy(side, SPECIAL_ACTIONS.findIndex((a) => a === this.sides[side].computer))
  }

  /** The strategy in charge, or null if the player chooses the actions. */
  strategy(side: number): Action | null {
    const choice = this.sides[side].hero?.actionChoice
    return SPECIAL_ACTIONS.find((a) => a === choice) ?? null
  }

  /** The player takes over from a strategy, starting from what it had planned. */
  takeOver(side: number): void {
    const hero = this.sides[side].hero
    if (!hero || this.strategy(side) == null) return
    const planned = hero.currentActionsVector.findIndex((a) => a === hero.action)
    const index = planned >= 0 ? planned : SPECIAL_ACTIONS.length
    if (index < hero.currentActionsVector.length) this.chooseStrategy(side, index)
  }

  /** Chance to hit the other side's hero as things stand, and the average
   * damage of a hit; null without an opponent. Counts the skill levels the
   * player assigned, but not those a strategy may assign. */
  odds(side: number, attack: Attack): { hit: number; STUN: number; BODY: number } | null {
    const hero = this.sides[side].hero
    const foe = this.sides[1 - side].hero
    if (!hero || !foe) return null
    const levels = hero.levelsFor(attack)
    const usable = this.strategy(side) == null ? levels.free : 0
    const OCV = Math.min(hero.OCVLevels, usable)
    const damage = Math.min(hero.damageLevels, usable - OCV)
    return {
      hit: hitChance(toHitRoll(hero, attack, OCV + levels.OCVOnly, foe)),
      ...averageDamage(attack, f32(attack.damageClass + f32(damage / 2)), foe),
    }
  }

  /** Whether to show those odds, remembered between visits. */
  showOdds: boolean = readSetting(ODDS_KEY)

  toggleOdds(): void {
    this.showOdds = !this.showOdds
    saveSetting(ODDS_KEY, this.showOdds)
    this.changed()
  }

  /** True when the player may assign free skill levels by hand. */
  levelsEditable(side: number): boolean {
    const s = this.sides[side]
    return !!s.hero && s.strategyIndex >= SPECIAL_ACTIONS.length && s.hero.freeLevels > 0
  }

  /** Invalid assignments are re-randomised, as in the original. Returns false then. */
  assignLevels(side: number, ocv: number, dcv: number, damage: number): boolean {
    const hero = this.sides[side].hero
    if (!hero) return false
    // Unparseable input is ignored; out-of-range input re-randomises (engine rule).
    const ok = [ocv, dcv, damage].every(Number.isInteger) && hero.assignSkillLevels(ocv, dcv, damage)
    this.changed()
    return ok
  }

  setKnockdown(side: number, on: boolean): void {
    const hero = this.sides[side].hero
    if (!hero) return
    hero.useKnockdown = on
    this.changed()
  }

  setEditText(side: number, text: string): void {
    this.sides[side].editText = text
    this.changed()
  }

  /** Re-parses the edit text. asNew adds it to the roster instead of replacing.
   * Empty text reverts. Returns true on success. */
  applyEdit(side: number, asNew: boolean): boolean {
    const s = this.sides[side]
    const text = s.editText
    if (text.trim().length === 0) {
      s.editText = s.hero?.text ?? ''
      s.editError = null
      s.view = 'sheet'
      this.changed()
      return true
    }
    let h: Hero
    try {
      if (isNetBook(text)) {
        const { heroes, error } = readNetBook(text, s.source?.group)
        if (error) throw error
        h = heroes[0]
      } else {
        const parser = new SamBellParser()
        parser.defaultGroup = s.source?.group ?? null
        h = parser.readHero(new LineReader(text))
      }
      void new CombatHero(h) // surface power-parsing failures now, not mid-fight
    } catch (e) {
      s.editError = e instanceof Error ? `${e.name}: ${e.message}` : String(e)
      this.changed()
      return false
    }
    const i = s.source ? this.roster.indexOf(s.source) : -1
    if (asNew || i < 0) this.roster.push(h)
    else this.roster[i] = h
    s.editError = null
    this.selectHero(side, h)
    return true
  }

  /** "New Hero": a blank 0-point character, ready to edit. */
  newHero(side: number): void {
    const h = new Hero()
    h.text = toSamBell(h)
    this.roster.push(h)
    this.selectHero(side, h)
    this.setView(side, 'edit')
  }

  /** Start fights at whatever distance the heroes notice each other, rather
   * than side by side. Remembered between visits. */
  startApart: boolean = readSetting(APART_KEY)

  setStartApart(on: boolean): void {
    this.startApart = on
    saveSetting(APART_KEY, on)
    this.changed()
  }

  /** The fight between the two selected heroes, starting a new one when
   * needed (none yet, the last one is over, or a hero was changed). */
  private currentCombat(): Combat | null {
    const [a, b] = this.sides
    if (!a.hero || !b.hero) {
      this.message = 'Select a hero on each side first.'
      return null
    }
    this.message = null
    if (!this.combat || this.combat.finished() || !this.combat.includes(a.hero) || !this.combat.includes(b.hero)) {
      a.view = b.view = 'combat'
      a.hero.reinitialize()
      b.hero.reinitialize()
      this.combat = new Combat(a.hero, b.hero)
      // the engine puts the higher DEX on the left; here the first side always is
      a.hero.x = 0
      a.hero.direction = 1
      b.hero.x = 1
      b.hero.direction = -1
      this.combatSides = new Map([[a.hero.name, 0], [b.hero.name, 1]])
      if (this.startApart) this.combat.meet()
    }
    return this.combat
  }

  /** The fight, unless a hero has been changed since it started. */
  get fightInView(): Combat | null {
    const [a, b] = this.sides
    return this.combat && a.hero && b.hero && this.combat.includes(a.hero) && this.combat.includes(b.hero) ? this.combat : null
  }

  private afterFighting(): void {
    this.refreshCombatOptions(this.sides[0])
    this.refreshCombatOptions(this.sides[1])
    this.changed()
  }

  /** CombatApplet's Fight buttons (these stop auto mode). */
  fight(step: FightStep): void {
    this.stopAuto()
    const before = this.combat
    const combat = this.currentCombat()
    if (combat) {
      // the first step only shows where they start, so a player can choose
      // an action to suit the distance
      if (step === 'phase' && combat !== before && this.startApart) { /* no action yet */ }
      else if (step === 'phase') combat.nextAction()
      else if (step === 'round') combat.nextRound()
      else combat.nextTurn()
      combat.finished() // announces the result, if that ended it
    }
    this.afterFighting()
  }

  /** Auto mode: one action at a time, each given its animation's length at
   * the chosen speed, until someone wins. */
  auto = false
  /** Index into SPEEDS. */
  speedIndex: number = DEFAULT_SPEED
  get speed(): number {
    return SPEEDS[this.speedIndex] ?? 1
  }
  private autoTimer: ReturnType<typeof setTimeout> | null = null

  toggleAuto(): void {
    if (this.auto) this.stopAuto()
    else this.startAuto()
  }

  startAuto(): void {
    const before = this.combat
    const combat = this.currentCombat()
    if (!combat) {
      this.changed()
      return
    }
    this.auto = true
    if (combat !== before && this.startApart) {
      this.afterFighting()
      this.autoTimer = setTimeout(this.autoStep, MEETING_MS / this.speed)
    } else this.autoStep()
  }

  stopAuto(): void {
    if (this.autoTimer != null) clearTimeout(this.autoTimer)
    this.autoTimer = null
    if (this.auto) {
      this.auto = false
      this.changed()
    }
  }

  /** Sound effects on or off, remembered between visits. */
  soundOn: boolean = readSetting(SOUND_KEY)

  toggleSound(): void {
    this.soundOn = !this.soundOn
    saveSetting(SOUND_KEY, this.soundOn)
    this.changed()
  }

  setSpeedIndex(i: number): void {
    this.speedIndex = Math.max(0, Math.min(SPEEDS.length - 1, Math.round(i)))
    this.changed()
  }

  private autoStep = (): void => {
    this.autoTimer = null
    const [a, b] = this.sides
    const combat = this.combat
    if (!this.auto || !combat || !a.hero || !b.hero || !combat.includes(a.hero) || !combat.includes(b.hero)) {
      this.stopAuto()
      return
    }
    combat.nextAction()
    this.afterFighting()
    if (combat.finished()) this.stopAuto()
    else this.autoTimer = setTimeout(this.autoStep, actionMs(combat.narration.lastAction(), this.speed))
  }

  /** Which side (0 = top/left, 1 = bottom/right) a combatant name belongs to. */
  sideOf(name: string): number {
    return this.combatSides.get(name) ?? this.sides.findIndex((s) => s.hero?.name === name)
  }

  currentActions(side: number): Action[] {
    return this.sides[side].hero?.currentActionsVector ?? []
  }
}
