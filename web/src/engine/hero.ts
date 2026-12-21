/** HERO System character model. Port of hero/Hero.java, Characteristic.java,
 * Power.java and Disadvantage.java. */
import { f32, jround, int, MAX_INT, StringTokenizer, parseInt32, isDigit, substr } from './java'

export type CharacteristicName =
  | 'STR' | 'DEX' | 'CON' | 'BODY' | 'INT' | 'EGO' | 'PRE' | 'COM'
  | 'PD' | 'ED' | 'SPD' | 'REC' | 'END' | 'STUN'

/** A HERO System characteristic, e.g. STR or SPD. */
export class Characteristic {
  /** Usual value; differs from boughtValue only for "A/B" values (Growth, foci...). */
  value = 10
  boughtValue = 10
  cost = 0
  maximum = MAX_INT
  STR?: Characteristic
  CON?: Characteristic
  DEX?: Characteristic
  BODY?: Characteristic

  readonly name: CharacteristicName
  readonly fullName: string
  /** Character points per characteristic point (float). */
  readonly perPoint: number

  private constructor(name: CharacteristicName, fullName: string, perPoint: number) {
    this.name = name
    this.fullName = fullName
    this.perPoint = perPoint
  }

  copyValues(c: Characteristic): void {
    this.value = c.value
    this.boughtValue = c.boughtValue
    this.cost = c.cost
    this.maximum = c.maximum
  }

  /** Base value for 0 cost (float). Figured characteristics derive from bought primaries. */
  calculateBase(): number {
    const r5 = (c: Characteristic) => jround(f32(c.boughtValue / 5))
    const r2 = (c: Characteristic) => jround(f32(c.boughtValue / 2))
    switch (this.name) {
      case 'PD': return r5(this.STR!)
      case 'ED': return r5(this.CON!)
      case 'SPD': return f32(1 + f32(this.DEX!.boughtValue / 10))
      case 'REC': return r5(this.STR!) + r5(this.CON!)
      case 'END': return f32(this.CON!.boughtValue * 2)
      case 'STUN': return r2(this.STR!) + r2(this.CON!) + this.BODY!.boughtValue
      default: return 10
    }
  }

  /** Cost of the characteristic. Exact .5 rounds DOWN, in the hero's favour. */
  calculateCost(): number {
    const base = this.calculateBase()
    let calcCost = jround((f32(this.boughtValue - base) - 0.01) * this.perPoint)
    if (this.boughtValue > this.maximum) calcCost += jround(f32((this.boughtValue - this.maximum) * this.perPoint))
    return calcCost
  }

  /** Parses "A" or "A/B" text values. */
  setValue(valueString: string): void {
    const st = new StringTokenizer(valueString, ' \t\n\r,-:;/\\[]()*+<>')
    this.boughtValue = parseInt32(st.nextToken())
    this.value = st.hasMoreTokens() ? parseInt32(st.nextToken()) : this.boughtValue
  }

  /** Parses a text cost; appends a note to errors if it disagrees with the rules. */
  setCost(costString: string, errors: string[]): void {
    let i = costString.length
    while (i > 0 && !isDigit(costString[i - 1])) i--
    this.cost = i > 0 ? parseInt32(substr(costString, 0, i)) : 0
    const calcCost = this.calculateCost()
    if (this.cost !== calcCost) errors.push(`${this.name} cost ${costString} should be ${calcCost}\n`)
  }

  static primary(name: CharacteristicName, fullName: string, perPoint: number): Characteristic {
    return new Characteristic(name, fullName, perPoint)
  }

  static figured(name: CharacteristicName, fullName: string, perPoint: number,
    refs: Partial<Record<'STR' | 'CON' | 'DEX' | 'BODY', Characteristic>>): Characteristic {
    const ch = new Characteristic(name, fullName, perPoint)
    Object.assign(ch, refs)
    ch.value = ch.boughtValue = int(ch.calculateBase())
    return ch
  }
}

/** A power: cost plus unparsed text. Subclassed by the combat parsers. */
export class Power {
  cost = 0
  /** '' if not a multipower slot, 'u' ultra slot, 'm' variable slot. */
  multipowerSlot = ''
  /** Unparsed text. Java left this null for built-in powers (default Run/Swim),
   * which prints as "null"; kept so output matches. Always a string once parsed. */
  text: string = null as unknown as string

  toString(): string {
    return `${this.cost}${this.multipowerSlot}\t${this.text}`
  }

  clone(): Power {
    const p = new Power()
    p.copyPower(this)
    return p
  }

  /** Java Power.copy(Power): cost, slot and text only. */
  copyPower(p: Power): void {
    this.cost = p.cost
    this.multipowerSlot = p.multipowerSlot
    this.text = p.text
  }
}

export class Disadvantage {
  cost = 0
  text: string | null = null
  toString(): string {
    return `${this.cost}\t${this.text}`
  }
}

/** A HERO / Champions character. */
export class Hero {
  name = 'No Name'
  secretId: string | null = null
  player: string | null = null
  email: string | null = null
  notes: string | null = null
  errors: string | null = null
  group = 'No Group'
  copyright: string | null = null
  /** Original unparsed writeup. */
  text: string | null = null
  /** Parser index (see parser/index.ts). */
  parser = 0

  STR = Characteristic.primary('STR', 'Strength', 1)
  DEX = Characteristic.primary('DEX', 'Dexterity', 3)
  CON = Characteristic.primary('CON', 'Constitution', 2)
  BODY = Characteristic.primary('BODY', 'Body', 2)
  INT = Characteristic.primary('INT', 'Intelligence', 1)
  EGO = Characteristic.primary('EGO', 'Ego', 2)
  PRE = Characteristic.primary('PRE', 'Presence', 1)
  COM = Characteristic.primary('COM', 'Comeliness', 0.5)
  PD = Characteristic.figured('PD', 'Physical Defense', 1, { STR: this.STR })
  ED = Characteristic.figured('ED', 'Energy Defense', 1, { CON: this.CON })
  SPD = Characteristic.figured('SPD', 'Speed', 10, { DEX: this.DEX })
  REC = Characteristic.figured('REC', 'Recovery', 2, { STR: this.STR, CON: this.CON })
  END = Characteristic.figured('END', 'Endurance', 0.5, { CON: this.CON })
  STUN = Characteristic.figured('STUN', 'Stun', 1, { STR: this.STR, CON: this.CON, BODY: this.BODY })

  readonly characteristics: Characteristic[] = [
    this.STR, this.DEX, this.CON, this.BODY, this.INT, this.EGO, this.PRE, this.COM,
    this.PD, this.ED, this.SPD, this.REC, this.END, this.STUN,
  ]

  powers: Power[] = []
  disadvantages: Disadvantage[] = []

  characteristicsCost = 0
  powersCost = 0
  disadvantagesCost = 0
  cost = 0

  constructor() {
    this.calculateCost()
  }

  calculateCharacteristicsCost(): number {
    return (this.characteristicsCost = this.characteristics.reduce((s, c) => s + c.cost, 0))
  }

  calculatePowersCost(): number {
    return (this.powersCost = this.powers.reduce((s, p) => s + p.cost, 0))
  }

  calculateDisadvantagesCost(): number {
    return (this.disadvantagesCost = this.disadvantages.reduce((s, d) => s + d.cost, 0))
  }

  /** Total cost: powers + characteristics (disadvantages are tallied separately). */
  calculateCost(): number {
    this.calculateDisadvantagesCost()
    return (this.cost = this.calculatePowersCost() + this.calculateCharacteristicsCost())
  }

  toString(): string {
    let buf = ''
    buf += `Name: ${this.name}\n`
    buf += `Secret Identity: ${this.secretId}\n`
    buf += `Player: ${this.player}\n`
    buf += `Email: ${this.email}\n`
    buf += `Group: ${this.group}\n`
    buf += 'Characteristics:\n'
    for (const c of this.characteristics) {
      buf += c.value === c.boughtValue ? `${c.value}` : `${c.boughtValue}/${c.value}`
      buf += `\t${c.name}\t${c.cost}\n`
    }
    buf += `Total Characteristics Cost:\t${this.calculateCharacteristicsCost()}\n`
    buf += 'Powers:\n'
    for (const p of this.powers) buf += `${p.toString()}\n`
    buf += `Total Powers Cost:\t${this.calculatePowersCost()}\n`
    buf += 'Disadvantages:\n'
    for (const d of this.disadvantages) buf += `${d.toString()}\n`
    buf += `Total Disadvantages Cost:\t${this.calculateDisadvantagesCost()}\n`
    buf += `Total Character Cost:\t${this.calculateCost()}\n`
    if (this.notes != null) buf += `Notes:\n${this.notes}`
    if (this.errors != null) buf += `Errors:\n${this.errors}`
    if (this.copyright != null) buf += `Copyright:\n${this.copyright}`
    return buf
  }

  /** Makes this Hero a deep copy of orig. Like the original, secretId and
   * email are not copied. */
  copy(orig: Hero): void {
    this.name = orig.name
    this.player = orig.player
    this.notes = orig.notes
    this.errors = orig.errors
    this.parser = orig.parser
    this.text = orig.text
    this.copyright = orig.copyright
    this.group = orig.group
    this.characteristics.forEach((c, i) => c.copyValues(orig.characteristics[i]))
    this.powers = orig.powers.map((p) => p.clone())
    this.disadvantages = [...orig.disadvantages]
    this.characteristicsCost = orig.characteristicsCost
    this.powersCost = orig.powersCost
    this.disadvantagesCost = orig.disadvantagesCost
    this.cost = orig.cost
  }
}
