/** Everyone on the map: the hero, those making trouble, and whoever they're making it for. */
import type { Attack, Damage } from '../engine/combat/actions'
import { PHYSICAL_DEFENSE, RESISTANT_PHYSICAL_DEFENSE } from '../engine/combat/defense'
import { Fighter } from '../engine/combat/fighter'
import { isDown } from '../engine/combat/narration'
import { AttackPower, MovementPower } from '../engine/combat/powers'
import { type CharacteristicName, Hero } from '../engine/hero'
import type { Hex } from './hex'

export type Side = 'hero' | 'thug' | 'victim'

/** Ways of moving that go over whatever is in the way. */
const HIGH = /fl[iy]|glid|swing|leap|teleport/i

export const goesHigh = (p: MovementPower): boolean => HIGH.test(p.name!)

export class Figure extends Fighter implements Hex {
  readonly id: number
  readonly side: Side
  x = 0
  y = 0
  /** What a mugger carries. */
  weapon: { name: string; attack: Attack } | null = null
  /** Out of the fight: unconscious or dying. They stay down. */
  out = false
  surrendered = false
  /** Left the map. */
  gone = false
  /** What they're making off with. */
  carries: string | null = null
  /** The way out they're making for. */
  heading: Hex | null = null
  /** Given up fighting, and looking for a way out. */
  fleeing = false
  /** Attacks of theirs that the hero shrugged off. */
  shruggedOff = 0
  /** Taking a Recovery until their next phase, at half DCV: their STUN and BODY when they began, and whether it's still to come. */
  recovering: { STUN: number; BODY: number; due: boolean } | null = null
  /** Moved at non-combat speed: half DCV until their next phase. */
  hurrying = false
  /** Moves them when they're knocked back, and returns the dice of damage that does. */
  onKnockBack: (damage: Damage) => number = () => 0

  constructor(id: number, side: Side, h: Hero) {
    super(h)
    this.id = id
    this.side = side
    this.restore()
  }

  /** Still in play: able to act, and here. */
  get up(): boolean {
    return !this.out && !this.surrendered && !this.gone
  }

  /** In the way of others. */
  get standing(): boolean {
    return !this.out && !this.gone
  }

  get down(): boolean {
    return isDown(this.status())
  }

  get dying(): boolean {
    return this.BODY.value <= 0
  }

  get hurt(): number {
    return this.original.BODY.value - this.BODY.value
  }

  protected override knockBack(damage: Damage): number {
    return this.onKnockBack(damage)
  }

  /** Ready for a new phase. Returns how many halves of it are left after getting up. */
  begin(): number {
    this.recovering = null
    this.hurrying = false
    this.stance = { OCV: 0, DCV: 0 }
    this.gotUp = false
    this.keepForceFieldUp()
    if (this.prone) this.getUp()
    return this.gotUp ? 1 : 2
  }

  /** Someone recovering can't keep up a Force Field. It comes back in their next phase. */
  letFieldDrop(): void {
    this.setForceField(false)
  }

  /** Ways of getting about a street. */
  get ways(): MovementPower[] {
    return this.parsedPowers.filter((p): p is MovementPower => p instanceof MovementPower && !/swim|tunnel/i.test(p.name!) && p.charges !== 0)
  }

  /** DCV against an attack, halved (once) if they're lying down, taking a Recovery, at non-combat speed, or surprised. */
  defending(surprised: boolean): number {
    return this.DCVIf(this.prone, surprised || this.hurrying || this.recovering !== null)
  }
}

/** Someone ordinary, but for these characteristics. */
function person(name: string, values: Partial<Record<CharacteristicName, number>>): Hero {
  const h = new Hero()
  h.name = name
  for (const c of h.characteristics) c.value = c.boughtValue = values[c.name] ?? c.value
  return h
}

const TOUGH = { DEX: 11, CON: 13, PD: 4, ED: 3, SPD: 2, REC: 5, END: 26, STUN: 22 }
const TOUGHER = { ...TOUGH, STR: 13, PD: 5, SPD: 3, STUN: 24 }

const LETHAL = { damageClass: 3, isKilling: true, defense: RESISTANT_PHYSICAL_DEFENSE, OCV: 1 }
const BLUNT = { defense: PHYSICAL_DEFENSE, enduranceCost: 1 }
const WEAPONS = {
  knife: { ...LETHAL, enduranceCost: 1 },
  pistol: { ...LETHAL, range: 75, enduranceCost: 0, charges: 6, fullCharges: 6 },
  bat: { ...BLUNT, damageClass: 4 },
  chain: { ...BLUNT, damageClass: 3, OCV: 1 },
}
export type Weapon = keyof typeof WEAPONS

export function makeThug(id: number, name: string, boss: boolean, armed: Weapon): Figure {
  const thug = new Figure(id, 'thug', person(name, boss ? TOUGHER : TOUGH))
  const weapon = Object.assign(new AttackPower(armed), WEAPONS[armed])
  thug.parsedPowers.push(weapon)
  thug.weapon = { name: armed, attack: weapon.getAction() as Attack }
  return thug
}

export function makeVictim(id: number, name: string): Figure {
  return new Figure(id, 'victim', person(name, { PD: 2, ED: 2, SPD: 2, REC: 4, END: 20, STUN: 20 }))
}
