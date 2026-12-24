/** Recognises powers in free text. Port of hero/combat/PowersParser.java.
 * Messy by nature: every heuristic is kept as in the original so parses
 * match it exactly (see the golden tests). */
import type { Hero, Power } from '../hero'
import {
  IllegalArgumentError, NumberFormatError, StringTokenizer, charAt, f32, idiv, int, isDigit,
  isLetter, isRuntime, isSpace, jround, parseFloat32, parseInt32, stristr, substr, trim,
} from '../java'
import { TARGET_ECV } from './actions'
import { applyGrownStrength, parseGrowth } from './growth'
import {
  ENERGY_DEFENSE, FLASH_DEFENSE, MENTAL_DEFENSE, NO_NORMAL_DEFENSE, PHYSICAL_DEFENSE, POWER_DEFENSE,
  type Defense, RESISTANT_ENERGY_DEFENSE, RESISTANT_PHYSICAL_DEFENSE, resistant,
} from './defense'
import {
  ActionPower, AttackPower, Breakfall, DamageReduction, DefensePower, ForceField, MovementPower, type ParsedPower, SkillLevels,
  COMBAT, DCV, HAND_TO_HAND, OCV, OVERALL, type SkillLevelType, WEAPON,
} from './powers'

/** The parts of CombatHero the parsers need (avoids an import cycle). */
export interface PowerHost extends Hero {
  strength: AttackPower
  calculateStrength(): AttackPower
  parsedPowers: ParsedPower[]
  /** As written, and at full size (the same, unless they have Growth). */
  written: Hero
  original: Hero
}

function catchIAE<T>(fn: () => T, onError: () => T): T {
  try {
    return fn()
  } catch (e) {
    if (e instanceof IllegalArgumentError) return onError()
    throw e
  }
}

/** Skill levels, including the Surbrook "CSL: +3 wi HTH" form. */
export function parseSkillLevels(p: Power): SkillLevels | null {
  let l = p.text.indexOf('CSL')
  if (l < 0) l = stristr(p.text, 'level')
  if (l < 0 && charAt(p.text, 0) !== '+' && !isDigit(charAt(p.text, 0))) return null
  let w = p.text.indexOf('w/')
  if (w < 0) w = stristr(p.text, 'with ')
  if (w < 0 && l < 0) return null
  try {
    const sl = new SkillLevels()
    const tok = new StringTokenizer(p.text)
    let val = tok.nextToken()
    if (val.startsWith('CSL:')) val = tok.nextToken()
    let type = parseSkillLevelsType(val)
    if (type != null) {
      sl.type = type
      sl.value = 1
    } else {
      if (charAt(val, 0) === '+') val = val.substring(1)
      sl.value = parseInt32(val)
      let typeBuf = ''
      for (;;) {
        const next = tok.nextToken().toLowerCase()
        if (next.startsWith('level') || next.startsWith('w/') || next === 'with' || next === 'wi') break
        if (next !== 'skill') {
          if (typeBuf.length > 0) typeBuf += ' '
          typeBuf += next
        }
      }
      const bufType = parseSkillLevelsType(typeBuf)
      if (bufType === OCV) {
        sl.type = OCV
        // "10 Block OCV levels, OIF"
        if (typeBuf.length > 3) {
          const start = p.text.indexOf(' ') + 1
          const stop = stristr(p.text, 'OCV')
          sl.with = trim(substr(p.text, start, stop))
        }
      } else if (bufType == null) {
        // "5 multipower levels"
        const start = p.text.indexOf(' ') + 1
        sl.with = trim(substr(p.text, start, l))
        sl.type = WEAPON
      } else sl.type = bufType
    }

    if (w < 0) {
      if (sl.with == null && (sl.type === WEAPON || sl.type === OCV)) return null
    } else {
      let i: number
      for (i = w + 1; isLetter(charAt(p.text, i)); ++i);
      const withText = trim(substr(p.text, i + 1))
      type = parseSkillLevelsType(withText)
      if (type === OCV) {
        sl.type = type
        const lc = withText.toLowerCase()
        i = lc.indexOf('ocv')
        if (i + 3 === withText.length) sl.with = trim(substr(withText, 0, i))
        else sl.with = substr(withText, 0, i) + trim(substr(withText, i + 3))
      } else if (type == null) {
        sl.with = withText
      } else sl.type = type
    }
    sl.copyPower(p)
    return sl
  } catch (e) {
    if (isRuntime(e)) return null
    throw e
  }
}

/** Skill level type from its text, or null if it isn't one. */
export function parseSkillLevelsType(type: string): SkillLevelType | null {
  type = type.toLowerCase()
  if (type.length === 0) return WEAPON
  if (type === 'overall') return OVERALL
  if (type === 'combat') return COMBAT
  if (type.startsWith('all combat')) return COMBAT
  if (type.startsWith('hand to hand')) return HAND_TO_HAND
  if (type.startsWith('hand-to-hand')) return HAND_TO_HAND
  if (type.startsWith('hth')) return HAND_TO_HAND
  if (type.startsWith('h-t-h')) return HAND_TO_HAND
  if (type.endsWith('dcv')) return DCV
  if (type === 'csl') return WEAPON
  if (type.indexOf('ocv') >= 0) return OCV
  return null
}

/** Sam Bell's martial art table rows, e.g.
 *  "Defensive Strike +1 OCV +3 DCV  Strike, 8d6" or
 *  "Killing Strike   -2 / +0 Killing Strike 4DC = 3d6+1". */
export function parseMartialArt(p: Power, strength: AttackPower): ActionPower | null {
  if (!isLetter(charAt(p.text, 0))) return null
  const tok = new StringTokenizer(p.text)
  const ma = new AttackPower(null)
  ma.isMartial = true
  try {
    ma.name = tok.nextToken()
    if (ma.name.toLowerCase() === 'multipower') return null

    let ocv = tok.nextToken()
    const c = charAt(ocv, 0)
    if (c !== '+' && c !== '-' && !isDigit(c)) {
      ma.name += ' ' + ocv
      ocv = tok.nextToken()
    }
    if (ocv.startsWith('(')) ocv = ocv.substring(1)
    if (ocv.endsWith(',')) ocv = ocv.substring(0, ocv.length - 1)
    if (charAt(ocv, 0) === '+') ocv = ocv.substring(1)
    ma.OCV = ocv === '-' ? 0 : parseInt32(ocv)

    let dcv = tok.nextToken(' \t/')
    if (dcv.toLowerCase() === 'ocv') dcv = tok.nextToken()
    if (dcv.endsWith(',') || dcv.endsWith(')')) dcv = dcv.substring(0, dcv.length - 1)
    if (charAt(dcv, 0) === '+') dcv = dcv.substring(1)
    let rest = ''
    try {
      ma.DCV = dcv === '-' ? 0 : parseInt32(dcv)
    } catch (e) {
      if (!(e instanceof NumberFormatError)) throw e
      // OCV is optional with Dodge
      if (stristr(ma.name, 'Dodge') >= 0) {
        ma.DCV = ma.OCV
        ma.OCV = 0
        rest += dcv + ' '
      } else throw e
    }
    while (tok.hasMoreTokens()) rest += tok.nextToken(' \t\n') + ' '
    ma.targetFalls = /target falls|both fall|throw/i.test(p.text)
    ma.selfFalls = /you fall|both fall/i.test(p.text)

    ma.copyPower(p)
    const parsed = catchIAE<ActionPower | null | undefined>(() => {
      ma.damageClass = parseDice(rest)
      if (stristr(rest, 'NND') >= 0) {
        ma.defense = NO_NORMAL_DEFENSE
        ma.isStunOnly = true
      } else if (stristr(rest, 'Killing') >= 0 || stristr(rest, 'HKA') >= 0) {
        ma.damageClass = killingClasses(ma.damageClass)
        ma.defense = RESISTANT_PHYSICAL_DEFENSE
        ma.isKilling = true
      }
      // sometimes only the STR add is given, not the full damage
      if (ma.damageClass <= 4 && rest.indexOf('+') >= 0 && rest.indexOf('+') < rest.toLowerCase().indexOf('d6')) {
        ma.damageClass = f32(ma.damageClass + strength.damageClass)
      }
      ma.enduranceCost = strength.enduranceCost
      return undefined
    }, () => {
      // maneuvers not implemented yet
      if (stristr(rest, 'grab') >= 0 || stristr(rest, 'hold') >= 0 || stristr(rest, 'disarm') >= 0
        || stristr(rest, 'escape') >= 0 || stristr(rest, 'block') >= 0 || stristr(ma.name!, 'block') >= 0) return null
      if (stristr(rest, 'STR') >= 0) {
        ma.enduranceCost = strength.enduranceCost
        ma.damageClass = strength.damageClass
        return undefined
      }
      const ap = new ActionPower()
      ap.copyPower(p)
      ap.name = ma.name
      ap.OCV = ma.OCV
      ap.DCV = ma.DCV
      ap.isMartial = true
      return ap
    })
    return parsed === undefined ? ma : parsed
  } catch (e) {
    if (isRuntime(e)) return null
    throw e
  }
}

/** Converts killing dice to damage classes: 1d6K = 3 DC, +1 pip = 1, +1/2d6 = 2. */
function killingClasses(damageClass: number): number {
  const dice = int(damageClass)
  const remainder = f32(damageClass - dice)
  let dc = 3 * dice
  if (remainder >= 0.5) dc += 2
  else if (remainder >= 0.3) dc += 1
  return dc
}

/** HKA / RKA / EKA with Nd6. Energy vs physical is guessed from the name. */
export function parseKillingAttack(p: Power): AttackPower | null {
  let HKA = false
  let nameIndex = stristr(p.text, 'HKA')
  if (nameIndex < 0) nameIndex = stristr(p.text, 'RKA')
  else HKA = true
  if (nameIndex < 0) nameIndex = p.text.indexOf('EKA')
  if (nameIndex < 0) return null

  const ka = new AttackPower(HKA ? 'Hand to Hand Killing Attack' : 'Killing Attack')
  ka.isKilling = true
  if (!HKA) ka.range = -1
  if (!catchIAE(() => (parseAttackPower(ka, p), true), () => false)) return null

  if (p.text.startsWith('EKA', nameIndex)) {
    ka.defense = RESISTANT_ENERGY_DEFENSE
  } else {
    let name = parseName(ka.text)
    if (name != null) {
      name = name.toUpperCase()
      if (['ENERGY', 'HEAT', 'LIGHT', 'ASER', 'ELECTR', 'VISION'].some((w) => name!.indexOf(w) >= 0)) {
        ka.defense = RESISTANT_ENERGY_DEFENSE
      }
    }
  }
  if (ka.range === -1) ka.range = int(f32(ka.damageClass * 5))
  ka.defense = resistant(ka.defense)
  return ka
}

/** "EB", "Energy Blast", "NND" or "AVLD" with Nd6. */
export function parseEnergyBlast(p: Power): AttackPower | null {
  let nameIndex = stristr(p.text, 'EB')
  if (nameIndex >= 0) {
    if (nameIndex > 0 && !isSpace(charAt(p.text, nameIndex - 1)) && charAt(p.text, nameIndex - 1) !== '6') {
      nameIndex = -1 // part of another word (but allow "2d6EB")
    } else if (nameIndex + 2 < p.text.length && isLetter(charAt(p.text, nameIndex + 2))
      && charAt(p.text, nameIndex + 2) !== 'v') {
      nameIndex = -1
    }
  }
  if (nameIndex < 0) nameIndex = stristr(p.text, 'Energy Blast')
  if (nameIndex < 0) nameIndex = stristr(p.text, 'NND')
  if (nameIndex < 0) nameIndex = stristr(p.text, 'AVLD')
  if (nameIndex < 0) return null
  const eb = new AttackPower('Energy Blast')
  eb.defense = ENERGY_DEFENSE
  eb.range = -1
  if (!catchIAE(() => (parseAttackPower(eb, p), true), () => false)) return null
  if (eb.range === -1) eb.range = int(f32(eb.damageClass * 5))
  return eb
}

/** "TK" or "Telekinesis" with "N STR". */
export function parseTelekinesis(p: Power): AttackPower | null {
  let nameIndex = stristr(p.text, 'TK')
  if (nameIndex >= 0) {
    if (nameIndex > 0 && !isSpace(charAt(p.text, nameIndex - 1))) nameIndex = -1
    else if (nameIndex + 2 < p.text.length && isLetter(charAt(p.text, nameIndex + 2))) nameIndex = -1
  }
  if (nameIndex < 0) nameIndex = stristr(p.text, 'Telekinesis')
  if (nameIndex < 0) return null

  const strIndex = stristr(p.text, 'STR')
  if (strIndex < 0) return null
  let str: number
  try {
    str = parseInt32(trim(p.text.substring(0, strIndex)))
  } catch (e) {
    if (e instanceof NumberFormatError) return null
    throw e
  }
  const ap = int(str * 1.5) // 15 active points per 10 STR
  const tk = new AttackPower('Telekinesis')
  tk.copyPower(p)
  tk.damageClass = f32(str / 5)
  tk.range = ap * 5 // range isn't parsed
  tk.charges = parseCharges(tk.text)
  tk.enduranceCost = parseEnduranceCost(p.text, tk.charges >= 0 ? 0 : idiv(ap + 4, 10))
  return tk
}

/** "HA" or "Hand Attack" with Nd6; adds STR damage. */
export function parseHandAttack(p: Power, strength: AttackPower): AttackPower | null {
  let nameIndex = p.text.indexOf('HA')
  if (nameIndex >= 0) {
    if (nameIndex > 0 && charAt(p.text, nameIndex - 1) !== '6' && !isSpace(charAt(p.text, nameIndex - 1))) {
      nameIndex = -1
    } else if (nameIndex + 2 < p.text.length && isLetter(charAt(p.text, nameIndex + 2))
      && charAt(p.text, nameIndex + 2) !== 'v') {
      nameIndex = -1
    }
  }
  if (nameIndex < 0) nameIndex = stristr(p.text, 'Hand Attack')
  if (nameIndex < 0) return null
  const ha = new AttackPower('Hand Attack')
  if (!catchIAE(() => (parseAttackPower(ha, p), true), () => false)) return null
  ha.damageClass = f32(ha.damageClass + strength.damageClass)
  ha.enduranceCost = jround(f32((ha.enduranceCost * 3) / 5)) + strength.enduranceCost
  return ha
}

/** "1/2 End Str" style powers: modify (and return) the hero's strength. */
export function parseStrength(p: Power, strength: AttackPower): AttackPower | null {
  const endIndex = stristr(p.text, 'END')
  if (endIndex < 1 || endIndex > 5) return null
  const strIndex = stristr(p.text, 'STR')
  if (strIndex < endIndex) return null
  const end = parseEnduranceCost(p.text, strength.enduranceCost)
  if (end === strength.enduranceCost) return null
  strength.enduranceCost = end
  strength.copyPower(p)
  return strength
}

/** "Ego Blast" / "Ego Attack" with Nd6. */
export function parseEgoBlast(p: Power): AttackPower | null {
  let nameIndex = stristr(p.text, 'Ego Blast')
  if (nameIndex < 0) nameIndex = stristr(p.text, 'Ego Attack')
  if (nameIndex < 0) return null
  const eb = new AttackPower('Ego Blast')
  eb.defense = MENTAL_DEFENSE
  eb.target = TARGET_ECV
  eb.isStunOnly = true
  eb.range = 2147483647
  eb.noRangeMod = true
  if (!catchIAE(() => (parseAttackPower(eb, p), true), () => false)) return null
  return eb
}

/** Running, flight, swinging, gliding, leaping, teleport. */
export function parseMovementPower(p: Power, h: PowerHost): MovementPower | null {
  const LEAP = 1
  const GLIDE = 2
  let kind = 0
  let base = 0
  let mp: MovementPower
  if (stristr(p.text, 'Leap') >= 0) {
    mp = new MovementPower('Superleap')
    base = idiv(h.STR.value + 3, 5)
    kind = LEAP
  } else if (stristr(p.text, 'Run') >= 0) {
    mp = new MovementPower('Run')
    base = 6
  } else if (stristr(p.text, 'Flight') >= 0 || stristr(p.text, 'Fly') >= 0) {
    mp = new MovementPower('Flight')
  } else if (stristr(p.text, 'Swinging') >= 0) {
    mp = new MovementPower('Swinging')
  } else if (stristr(p.text, 'Gliding') >= 0) {
    mp = new MovementPower('Gliding')
    kind = GLIDE
  } else if (stristr(p.text, 'Teleport') >= 0 || stristr(p.text, 'T-Port') >= 0) {
    mp = new MovementPower('Teleport')
  } else return null
  mp.copyPower(p)
  return catchIAE<MovementPower | null>(() => {
    mp.distance = parseInches(p.text, base)
    mp.charges = parseCharges(p.text)
    let defEnd = idiv(mp.distance + 2, 5)
    // Superleap's STR part costs STR END
    if (kind === LEAP) defEnd = idiv(mp.distance - base + 2, 5)
    if (kind === GLIDE || mp.charges >= 0) defEnd = 0
    mp.enduranceCost = parseEnduranceCost(p.text, defEnd)
    if (kind === LEAP) mp.enduranceCost += h.strength.enduranceCost
    return mp
  }, () => null)
}

/** Fills in an attack power from text. Throws IllegalArgumentError if no dice. */
export function parseAttackPower(ap: AttackPower, p: Power): void {
  ap.copyPower(p)
  ap.damageClass = parseDice(p.text)
  if (ap.isKilling) ap.damageClass = killingClasses(ap.damageClass)

  if (stristr(p.text, 'vs PD') >= 0 || stristr(p.text, 'v PD') >= 0 || stristr(p.text, 'Phys') >= 0) {
    ap.defense = PHYSICAL_DEFENSE
  } else if (stristr(p.text, 'NND') >= 0) {
    ap.defense = NO_NORMAL_DEFENSE
    ap.isStunOnly = true
  } else if (stristr(p.text, 'AVLD') >= 0) {
    if (stristr(p.text, 'Mental Def') >= 0) ap.defense = MENTAL_DEFENSE
    else if (stristr(p.text, 'Flash Def') >= 0) ap.defense = FLASH_DEFENSE
    else if (stristr(p.text, 'Power Def') >= 0) ap.defense = POWER_DEFENSE
    ap.isStunOnly = true
  }
  if (ap.isStunOnly && stristr(p.text, 'Does Body') >= 0) ap.isStunOnly = false
  if (stristr(p.text, 'No KB') >= 0 || stristr(p.text, 'No Knockback') >= 0) ap.noKnockback = true

  let noRangeStop = 0
  let noRangeStart: number
  if ((noRangeStart = stristr(p.text, 'No Range')) >= 0) noRangeStop = noRangeStart + 'No Range'.length
  else if ((noRangeStart = stristr(p.text, 'No Rng')) >= 0) noRangeStop = noRangeStart + 'No Rng'.length
  else if ((noRangeStart = stristr(p.text, '0 Rng')) >= 0) noRangeStop = noRangeStart + '0 Rng'.length
  if (noRangeStop > 0) {
    if (noRangeStop + 3 > p.text.length) ap.range = 0
    else {
      const mod = trim(p.text.substring(noRangeStop).toLowerCase())
      if (mod.startsWith('mod') || mod.startsWith('pen')) ap.noRangeMod = true
      else ap.range = 0
    }
  }
  ap.charges = parseCharges(p.text)
  // charges default to 0 END, otherwise active points / 10
  ap.enduranceCost = parseEnduranceCost(p.text, ap.charges >= 0 ? 0 : int((ap.damageClass + 0.499) / 2.0))
}

/** "Acrobatics, Breakfall, Stealth 14-". The roll is 9 + DEX/5 if not given. */
export function parseBreakfall(p: Power, hero: Hero): Breakfall | null {
  const m = /brea(?:k ?)?fall(?:.*?(\d+)-)?/i.exec(p.text) // one is spelled "Breafall"
  return m && new Breakfall(p, m[1] ? parseInt32(m[1]) : 9 + jround(f32(hero.DEX.value / 5)))
}

/** Pulls the powers the combat engine understands out of hero.powers into
 * hero.parsedPowers, adding default Run 6" and Swim 2" if absent. */
export function identifyPowers(hero: PowerHost): void {
  hero.calculateStrength()
  hero.parsedPowers = []
  let run: MovementPower | null = null
  let swim: MovementPower | null = null
  for (const p of hero.powers) {
    const pp: ParsedPower | null = parseGrowth(p, hero.written)
      ?? parseMartialArt(p, hero.strength)
      ?? parseMovementPower(p, hero)
      ?? parseEnergyBlast(p)
      ?? parseKillingAttack(p)
      ?? parseEgoBlast(p)
      ?? parseArmor(p)
      ?? parseForceField(p)
      ?? parseDamageResistance(p, hero)
      ?? parseDefensePower(p)
      ?? parseDamageReduction(p)
      ?? parseSkillLevels(p)
      ?? parseHandAttack(p, hero.strength)
      ?? parseStrength(p, hero.strength)
      ?? parseTelekinesis(p)
      ?? parseBreakfall(p, hero)
    if (pp == null) continue
    if (hero.original !== hero.written) applyGrownStrength(pp, hero.strength, hero.STR.value)

    const name = parseName(p.text)
    if (name != null) {
      // martial maneuvers and movement keep their type in front of the name
      if (pp.name != null && pp instanceof ActionPower && (pp instanceof MovementPower || pp.isMartial)) {
        pp.name += ': ' + name
      } else pp.name = name
    }
    hero.parsedPowers.push(pp)
    pp.fullCharges = pp.charges
    if (pp instanceof MovementPower) {
      const lc = pp.name!.toLowerCase()
      if (lc.indexOf('run') >= 0) run = pp
      else if (lc.indexOf('swim') >= 0) swim = pp
    }
  }
  if (run == null) {
    run = new MovementPower('run', 6)
    hero.parsedPowers.push(run)
  }
  if (swim == null) {
    swim = new MovementPower('swim', 2)
    hero.parsedPowers.push(swim)
  }
}

/** END cost of a power. Accepts "1/2 End Cost [5]", "[1 end]", "1/2 end (4)",
 * "0 End", "1/2 End 3 -> 1", "Costs End [4]"... Returns defaultEnd if absent.
 * Throws IllegalArgumentError on malformed input. */
export function parseEnduranceCost(str: string, defaultEnd: number): number {
  let buf = ''
  let openIndex = str.lastIndexOf('[')
  if (openIndex > 0) {
    const closeIndex = str.indexOf(']', openIndex)
    if (closeIndex < 0) throw new IllegalArgumentError(`${str}: Unbalanced []`)
    for (let i = openIndex + 1; i < closeIndex; ++i) if (isDigit(str[i])) buf += str[i]
    return parseInt32(buf)
  }

  const endIndex = str.toUpperCase().lastIndexOf('END')
  if (endIndex < 0) return defaultEnd

  // 0 END
  for (let i = endIndex - 1; i >= 0; --i) {
    const c = str[i]
    if (c === '0' && (i <= 0 || !isDigit(str[i - 1]))) return 0
    if (!isSpace(c)) break
  }

  // 1/2 END M -> N
  const arrowIndex = stristr(str.substring(endIndex), '->')
  if (arrowIndex > 0) {
    for (let i = arrowIndex + endIndex + 2; i < str.length; ++i) {
      const c = str[i]
      if (isDigit(c)) buf += c
      else if (!isSpace(c)) break
    }
    return parseInt32(buf)
  }

  // 1/2 END (N), reduced END (N)
  for (openIndex = endIndex + 3; openIndex < str.length; ++openIndex) {
    if (str[openIndex] === '(') {
      const closeIndex = str.indexOf(')', openIndex)
      if (closeIndex < 0) throw new IllegalArgumentError(`${str}: Unbalanced ()`)
      for (let i = openIndex + 1; i < closeIndex; ++i) if (isDigit(str[i])) buf += str[i]
      break
    } else if (!isSpace(str[openIndex])) break
  }
  if (buf.length > 0) return parseInt32(buf)

  // N END, xN END, 1/2 END
  for (let i = endIndex - 1; i >= 0; --i) {
    const c = str[i]
    if (isDigit(c)) buf = c + buf
    else if (c === '/') {
      if (buf === '2') return idiv(defaultEnd, 2) // round DOWN
      throw new IllegalArgumentError(`${str}: illegal END fraction`)
    } else if (c === 'x') {
      return defaultEnd * parseInt32(buf)
    } else if (!isSpace(c) || buf.length > 0) break
  }
  if (buf.length > 0) return parseInt32(buf)
  return defaultEnd
}

/** Damage Resistance (resistant PD/ED). */
export function parseDamageResistance(p: Power, hero: Hero): DefensePower | null {
  const nameIndex = stristr(p.text, 'Resist')
  if (nameIndex <= 0) return null
  if (stristr(p.text, 'Reduct') >= 0) return null
  if (stristr(p.text, 'Knockback') >= 0) return null

  const dr = new DefensePower('Damage Resistance', p)
  const ok = catchIAE(() => (parsePdEd(dr, dr.text.length), true), () => {
    // "Full Resistant Pd & Ed"
    if (dr.text.toUpperCase().startsWith('FULL')) {
      dr.defenses[PHYSICAL_DEFENSE] = hero.PD.value
      dr.defenses[ENERGY_DEFENSE] = hero.ED.value
      return true
    }
    return false
  })
  if (!ok) return null

  dr.defenses[RESISTANT_PHYSICAL_DEFENSE] = dr.defenses[PHYSICAL_DEFENSE]
  dr.defenses[RESISTANT_ENERGY_DEFENSE] = dr.defenses[ENERGY_DEFENSE]
  dr.defenses[PHYSICAL_DEFENSE] = dr.defenses[ENERGY_DEFENSE] = 0

  // "Full Hardened Resistant Pd & Ed" re-listing an earlier power.
  // (hero.powers never holds DefensePowers here, so this never fires — as originally.)
  if (stristr(dr.text, 'HARD') >= 0) {
    for (const prev of hero.powers) if (prev instanceof DefensePower && prev.equals(dr)) return null
  }
  return dr
}

/** Damage Reduction: "50% Physical DR", "3/4 Damage Reduction". */
export function parseDamageReduction(p: Power): DamageReduction | null {
  let nameIndex = p.text.indexOf('DR')
  if (nameIndex >= 0) {
    if (nameIndex > 0 && !isSpace(charAt(p.text, nameIndex - 1))) nameIndex = -1
    else if (nameIndex + 2 < p.text.length && isLetter(charAt(p.text, nameIndex + 2))) nameIndex = -1
  }
  if (nameIndex < 0) nameIndex = stristr(p.text, 'Reduction')
  if (nameIndex < 0) return null
  const dr = new DamageReduction('Damage Reduction', p)
  let resistant = stristr(p.text, 'Resistant') >= 0
  // Sam Bell sometimes forgets to say Resistant
  if (p.cost % 15 === 0) resistant = true
  dr.bodyOnly = stristr(p.text, 'Body') >= 0 && stristr(p.text, 'only') >= 0

  const st = new StringTokenizer(p.text.toUpperCase())
  let val = 0
  let foundOne = false
  while (st.hasMoreTokens()) {
    const tok = st.nextToken()
    if (isDigit(tok[0])) {
      try {
        if (tok.endsWith('%')) val = f32(parseInt32(tok.substring(0, tok.length - 1)) / 100)
        else {
          const slash = tok.indexOf('/')
          if (slash > 0) val = f32(parseInt32(tok.substring(0, slash)) / parseInt32(tok.substring(slash + 1)))
        }
      } catch (e) {
        if (!(e instanceof NumberFormatError)) throw e
      }
    } else if (val !== 0) {
      if (tok === 'PHYSICAL') {
        dr.reductions[PHYSICAL_DEFENSE] = val
        if (resistant) dr.reductions[RESISTANT_PHYSICAL_DEFENSE] = val
        foundOne = true
      } else if (tok === 'ENERGY') {
        dr.reductions[ENERGY_DEFENSE] = val
        if (resistant) dr.reductions[RESISTANT_ENERGY_DEFENSE] = val
        foundOne = true
      } else if (tok === 'MENTAL') {
        dr.reductions[MENTAL_DEFENSE] = val
        foundOne = true
      }
    }
  }
  // "60 3/4 Damage Reduction": presumably both, resistant
  if (val !== 0 && !foundOne) {
    dr.reductions[ENERGY_DEFENSE] = dr.reductions[PHYSICAL_DEFENSE]
      = dr.reductions[RESISTANT_ENERGY_DEFENSE] = dr.reductions[RESISTANT_PHYSICAL_DEFENSE] = val
    foundOne = true
  }
  return foundOne ? dr : null
}

/** Armor: resistant PD/ED. */
export function parseArmor(p: Power): DefensePower | null {
  const nameIndex = stristr(p.text, 'Armor')
  if (nameIndex <= 0) return null
  const a = new DefensePower('Armor', p)
  if (!catchIAE(() => (parsePdEd(a, nameIndex), true), () => false)) return null
  a.defenses[RESISTANT_PHYSICAL_DEFENSE] = a.defenses[PHYSICAL_DEFENSE]
  a.defenses[RESISTANT_ENERGY_DEFENSE] = a.defenses[ENERGY_DEFENSE]
  return a
}

/** Force Field: "30/30 Forcefield, 0 End". Protection that is "Only vs" some
 * attacks isn't counted. Nor is a "+35/35 Forcefield": it adds to another one
 * by sharing a multipower with the hero's attacks. */
export function parseForceField(p: Power): ForceField | null {
  const m = /^(\d+)\/(\d+) +force ?field/i.exec(p.text)
  if (!m) return null
  let [pd, ed] = [Number(m[1]), Number(m[2])]
  const f = new ForceField('Force Field', p)
  if (!catchIAE(() => {
    // leaving out optional extras: "30/30 Force Field 0 End, +15/15 [3]"
    f.enduranceCost = parseEnduranceCost(p.text.split(', +')[0], idiv(pd + ed + 4, 10))
    return true
  }, () => false)) return null

  if (/only vs/i.test(p.text)) {
    const both = /(\d+)\/(\d+) only vs/i.exec(p.text) // "60/60 Force Field, 30/30 Only vs Metallic"
    const one = /(\d+) ?pts of the (pd|ed) is only vs/i.exec(p.text)
    if (both) {
      pd -= Number(both[1])
      ed -= Number(both[2])
    } else if (one) {
      if (one[2].toLowerCase() === 'pd') pd -= Number(one[1])
      else ed -= Number(one[1])
    } else return null
  }
  f.defenses[PHYSICAL_DEFENSE] = f.defenses[RESISTANT_PHYSICAL_DEFENSE] = pd
  f.defenses[ENERGY_DEFENSE] = f.defenses[RESISTANT_ENERGY_DEFENSE] = ed
  return f
}

/** Reads PD/ED values from the text before `length`. Throws IllegalArgumentError. */
export function parsePdEd(p: DefensePower, length: number): void {
  const text = substr(p.text, 0, length).toUpperCase()
  if (text.indexOf('D6') > 0) throw new IllegalArgumentError(`d6 in ${p.text}`) // "1/2d6 Armor Piercing"

  let pd = ''
  let ed = ''
  const slashIndex = text.indexOf('/')
  const spaceIndex = text.indexOf(' ')
  if (slashIndex >= 0 && (spaceIndex > slashIndex || spaceIndex < 0)) {
    for (let i = 0; i < slashIndex; ++i) {
      if (isDigit(text[i])) pd += text[i]
      else if (pd.length > 0) break
    }
    for (let i = slashIndex + 1; i < text.length; ++i) {
      if (isDigit(text[i])) ed += text[i]
      else if (ed.length > 0) break
    }
    p.defenses[PHYSICAL_DEFENSE] = parseInt32(pd)
    p.defenses[ENERGY_DEFENSE] = parseInt32(ed)
    return
  }

  let defIndex = text.indexOf('DEF')
  if (defIndex > 0) {
    const lead = trim(text.substring(0, defIndex))
    if (['PHYSICAL', 'ENERGY', 'MENTAL', 'FLASH', 'EGO', 'POWER'].some((w) => lead.endsWith(w))) defIndex = -1
  }
  if (defIndex > 0) {
    for (let i = defIndex; i >= 0; --i) {
      if (isDigit(text[i])) pd = text[i] + pd
      else if (pd.length > 0) break
    }
    p.defenses[PHYSICAL_DEFENSE] = p.defenses[ENERGY_DEFENSE] = parseInt32(pd)
    return
  }

  // no DEF: look for PD and ED separately
  let pdIndex = text.indexOf('PD')
  if (pdIndex < 0) pdIndex = text.indexOf('PHYSICAL')
  if (pdIndex >= 0) {
    for (let i = pdIndex; i >= 0; --i) {
      if (isDigit(text[i])) pd = text[i] + pd
      else if (pd.length > 0) break
    }
    p.defenses[PHYSICAL_DEFENSE] = parseInt32(pd)
  }

  let edIndex = text.indexOf('ED')
  const upper = (c: string) => c >= 'A' && c <= 'Z'
  // skip "linkED", "hardenED"... but allow "rED"
  if (edIndex < 1 || charAt(text, edIndex - 1) !== 'R' || upper(charAt(text, edIndex - 2))) {
    while (edIndex > 0 && upper(charAt(text, edIndex - 1))) edIndex = text.indexOf('ED', edIndex + 1)
  }
  if (edIndex < 0) edIndex = text.indexOf('ENERGY')
  if (edIndex >= 0) {
    for (let i = edIndex; i >= 0; --i) {
      if (isDigit(text[i])) ed = text[i] + ed
      else if (ed.length > 0) break
    }
    p.defenses[ENERGY_DEFENSE] = parseInt32(ed)
  }
  if (pdIndex < 0 && edIndex < 0) throw new IllegalArgumentError(`No PD or ED in ${p.text}`)
}

/** Mental, Flash or Power Defense. */
export function parseDefensePower(p: Power): DefensePower | null {
  let type: Defense
  let nameIndex: number
  if ((nameIndex = stristr(p.text, 'Mental Def')) >= 0) type = MENTAL_DEFENSE
  else if ((nameIndex = stristr(p.text, 'Flash Def')) >= 0) type = FLASH_DEFENSE
  else if ((nameIndex = stristr(p.text, 'Power Def')) >= 0) type = POWER_DEFENSE
  else return null

  const dp = new DefensePower(null, p)
  let i = 0
  let j = 0
  const defenseColon = stristr(p.text, 'Defense:')
  if (defenseColon >= 0) {
    // value given after "Defense:"
    for (j = defenseColon + 8; j < p.text.length && !isDigit(p.text[j]); ++j);
    for (i = j; i < p.text.length && isDigit(p.text[i]); ++i);
  }
  if (i <= j) {
    // value given before the name
    for (i = nameIndex - 1; i >= 0 && !isDigit(p.text[i]); --i);
    for (j = i; j >= 0 && isDigit(p.text[j]); --j);
    ++i
    ++j
  }
  dp.defenses[type] = j < i ? parseInt32(p.text.substring(j, i)) : dp.cost
  return dp
}

/** A power's name in "quotes" or (parentheses) at the end of its text. */
export function parseName(s: string): string | null {
  let quoteEnd = s.lastIndexOf('"')
  // skip 7" movement specs
  while (quoteEnd > 0 && isDigit(s[quoteEnd - 1])) quoteEnd = s.lastIndexOf('"', quoteEnd - 1)
  if (quoteEnd > 1) {
    let quoteStart = s.lastIndexOf('"', quoteEnd - 1)
    while (quoteStart > 0 && isDigit(s[quoteStart - 1])) quoteStart = s.lastIndexOf('"', quoteStart - 1)
    if (quoteStart >= 0) return s.substring(quoteStart, quoteEnd + 1)
  }
  if (charAt(s, s.length - 1) === ')') {
    const parenStart = s.lastIndexOf('(')
    if (parenStart > 0) {
      let i: number
      for (i = parenStart + 1; i < s.length - 1; ++i) {
        const c = s[i]
        if (isDigit(c) || c === '*' || c === ':' || c === '/') break
      }
      if (i >= s.length - 1) return s.substring(parenStart + 1, s.length - 1)
    }
  }
  return null
}

/** "30 charges", "4charges", "1 recoverable charge", "8 ch". -1 if none. */
export function parseCharges(str: string): number {
  let nameIndex = stristr(str, 'charge')
  if (nameIndex < 0) {
    nameIndex = stristr(str, 'ch')
    if (nameIndex <= 0 || isLetter(charAt(str, nameIndex - 1))
      || (nameIndex + 2 < str.length && isLetter(charAt(str, nameIndex + 2)))) nameIndex = -1
  }
  if (nameIndex <= 0) return -1
  let buf = ''
  for (let i = nameIndex - 1; i >= 0; --i) {
    const c = str[i]
    if (isDigit(c)) buf = c + buf
    else if (buf.length > 0) break
  }
  return buf.length > 0 ? parseInt32(buf) : -1
}

/** Damage dice. Accepts "1.5d6" and "1 1/2 d6". "= Nd6" wins outright;
 * "+Md6" terms are summed; otherwise the largest. Throws IllegalArgumentError
 * if there are none. */
export function parseDice(searchStr: string): number {
  const str = searchStr.toUpperCase()
  let totalDice = 0
  for (let d6Index = str.indexOf('D6'); d6Index > 0; d6Index = str.indexOf('D6', d6Index + 1)) {
    let whole = ''
    let denom = ''
    let nom = ''
    let current: 'whole' | 'denom' | 'nom' = 'denom'
    const append = (c: string) => {
      if (current === 'denom') denom = c + denom
      else if (current === 'nom') nom = c + nom
      else whole = c + whole
    }
    const currentLength = () => (current === 'denom' ? denom : current === 'nom' ? nom : whole).length

    let c = '' // last character examined
    for (let i = d6Index - 1; i >= 0; --i) {
      c = charAt(str, i)
      if (isDigit(c) || c === '.') append(c)
      else if (c === '/') {
        if (current === 'denom') current = 'nom'
        else throw new IllegalArgumentError(`bad '/': ${searchStr}`)
      } else if (isSpace(c)) {
        if (current === 'nom') current = 'whole'
        else if (currentLength() > 0) {
          // look for "= 8d6": leave the '=' in c
          while (i >= 0 && isSpace(c)) {
            --i
            c = charAt(str, i)
          }
          break
        }
      } else break
    }

    let dice = nom.length > 0 ? f32(parseFloat32(nom) / parseFloat32(denom)) : parseFloat32(denom)
    if (whole.length > 0) dice = f32(dice + parseFloat32(whole))

    let plus = ''
    let plusFound = false
    for (let i = d6Index + 2; i < str.length; ++i) {
      const d = str[i]
      if (d === '+') plusFound = true
      else if (isDigit(d) && plusFound) plus += d
      else if (!isSpace(d) || plus.length > 0) break
    }
    if (plus.length > 0) dice = f32(dice + f32(parseInt32(plus) / 3))

    if (c === '=') return dice
    else if (c === '+') totalDice = f32(totalDice + dice)
    else if (totalDice < dice) totalDice = dice
  }
  if (totalDice <= 0) throw new IllegalArgumentError(`No d6: ${searchStr}`)
  return totalDice
}

/** Movement distance: 'N"' or '+N"' (added to base). Throws if none found. */
export function parseInches(searchStr: string, base: number): number {
  let inches = base
  let specsFound = 0
  for (let idx = searchStr.indexOf('"'); idx > 0; idx = searchStr.indexOf('"', idx + 1)) {
    // skip 100"/segment and the like
    if (specsFound > 0 && idx < searchStr.length - 1 && searchStr[idx + 1] === '/') continue
    let num = ''
    let c = ''
    for (let i = idx - 1; i >= 0; --i) {
      c = searchStr[i]
      if (isDigit(c)) num = c + num
      else break
    }
    let n: number
    try {
      n = parseInt32(num)
    } catch (e) {
      if (e instanceof NumberFormatError) continue
      throw e
    }
    ++specsFound
    if (c === '+') inches += n
    else inches = n
  }
  if (specsFound <= 0) throw new IllegalArgumentError(`No inches (N") specs: ${searchStr}`)
  return inches
}
