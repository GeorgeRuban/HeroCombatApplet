/**
 * The app's controller: the roster, the two combatant panels and the fight.
 * Mirrors the event handling in hero/gui/CombatApplet.java and HeroLister.java
 * (when a new fight starts, what happens after each Fight button, how edits
 * are applied). Engine objects are mutable, so the store bumps a version
 * number on every change and React re-renders from it.
 */
import { Combat } from '../engine/combat/combat'
import { CombatHero, RANDOM_ACTION, SPECIAL_ACTIONS } from '../engine/combat/combatHero'
import type { Action } from '../engine/combat/actions'
import { Hero } from '../engine/hero'
import { actionMs, DEFAULT_SPEED, SPEEDS } from './pacing'

const SOUND_KEY = 'hero-combat-sound'

function readSoundSetting(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== 'off'
  } catch {
    return true
  }
}
import { LineReader, SamBellParser, toSamBell } from '../engine/parser/samBell'

export type Tab = 'select' | 'combat' | 'edit'
export type FightStep = 'phase' | 'round' | 'turn'

export interface Side {
  hero: CombatHero | null
  /** Roster entry the hero was made from. */
  source: Hero | null
  tab: Tab
  group: string | null
  /** Index of the selected strategy in hero.currentActionsVector. */
  strategyIndex: number
  editText: string
  editError: string | null
}

function newSide(): Side {
  return { hero: null, source: null, tab: 'select', group: null, strategyIndex: -1, editText: '', editError: null }
}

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

  heroesIn(group: string | null): Hero[] {
    return this.roster.filter((h) => h.group === group)
  }

  /** Replaces the roster with heroes parsed from Sam Bell text. */
  loadRoster(text: string): void {
    const { heroes, error } = new SamBellParser().readAll(text)
    this.roster = heroes
    this.loadError = error ? `Stopped reading after ${heroes.length} heroes: ${error.message}` : null
    this.stopAuto()
    this.combat = null
    this.combatSides.clear()
    this.message = null
    this.sides = [newSide(), newSide()]
    const first = this.groups()[0] ?? null
    this.sides.forEach((s) => (s.group = first))
    this.changed()
  }

  /** Adds heroes from more Sam Bell text (e.g. a user's own file). */
  appendRoster(text: string): number {
    const { heroes, error } = new SamBellParser().readAll(text)
    this.roster.push(...heroes)
    this.loadError = error ? `Read ${heroes.length} heroes, then: ${error.message}` : null
    this.changed()
    return heroes.length
  }

  setGroup(side: number, group: string): void {
    this.sides[side].group = group
    this.changed()
  }

  setTab(side: number, tab: Tab): void {
    const s = this.sides[side]
    if (tab === 'edit' && s.tab !== 'edit') {
      s.editText = s.hero?.text ?? ''
      s.editError = null
    }
    s.tab = tab
    this.changed()
  }

  /** HeroLister.setHero: a fresh CombatHero, which also ends any fight it was in. */
  selectHero(side: number, h: Hero): void {
    const s = this.sides[side]
    s.source = h
    s.group = h.group
    s.hero = new CombatHero(h)
    s.editText = h.text ?? ''
    s.editError = null
    this.refreshCombatOptions(s)
    this.changed()
  }

  /** HeroLister.setCombatOptions. Note selectAction re-rolls random choices. */
  private refreshCombatOptions(s: Side): void {
    const hero = s.hero
    if (!hero) return
    const actions = hero.findActions()
    let i = actions.findIndex((a) => hero.actionChoice.equals(a))
    if (i < 0) i = actions.findIndex((a) => RANDOM_ACTION.equals(a))
    s.strategyIndex = i
    hero.selectAction(hero.actionChoice)
  }

  chooseStrategy(side: number, index: number): void {
    const s = this.sides[side]
    if (!s.hero) return
    s.strategyIndex = index
    s.hero.selectActionAt(index)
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
      this.changed()
      return true
    }
    let h: Hero
    try {
      const parser = new SamBellParser()
      parser.defaultGroup = s.source?.group ?? null
      h = parser.readHero(new LineReader(text))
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
    this.setTab(side, 'edit')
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
      a.tab = b.tab = 'combat'
      a.hero.reinitialize()
      b.hero.reinitialize()
      this.combat = new Combat(a.hero, b.hero)
      this.combatSides = new Map([[a.hero.name, 0], [b.hero.name, 1]])
    }
    return this.combat
  }

  private afterFighting(): void {
    this.refreshCombatOptions(this.sides[0])
    this.refreshCombatOptions(this.sides[1])
    this.changed()
  }

  /** CombatApplet's Fight buttons (these stop auto mode). */
  fight(step: FightStep): void {
    this.stopAuto()
    const combat = this.currentCombat()
    if (combat) {
      if (step === 'phase') combat.nextAction()
      else if (step === 'round') combat.nextRound()
      else combat.nextTurn()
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
    if (!this.currentCombat()) {
      this.changed()
      return
    }
    this.auto = true
    this.autoStep()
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
  soundOn: boolean = readSoundSetting()

  toggleSound(): void {
    this.soundOn = !this.soundOn
    try {
      localStorage.setItem(SOUND_KEY, this.soundOn ? 'on' : 'off')
    } catch {
      // storage unavailable (private mode): just don't remember it
    }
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
