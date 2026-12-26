/** Parser for the text sheets of the Great Net Book of Real HEROs,
 * http://www.sysabend.org/champions/gnborh/. Nearly all share one layout,
 * whether typed in or converted from Heromaker or Creation Workshop. A few are
 * straight from Heromaker, with plain headings like "Characteristics". */
import { type Characteristic, Disadvantage, Hero, Power } from '../hero'
import { IllegalArgumentError, isRuntime } from '../java'
import { parseEmail } from './samBell'

export const NETBOOK = 6 // the original applet's parsers were 0-5

const HEADER = /^\s*val(?:ue)?\s+(?:char|stat)\w*\s+cost/i
const HEROMAKER_HEADER = /^\s*characteristics\s*$/i
const POWERS = /^\s*(?:cost\s+powers?\b|(?:powers|skills|powers and skills|powers, skills and equipment)\s*$)/i
const POWERS_END = /^\s*powers cost:/i
const SKILLS = /^\s*cost\s+skills?\b/i
const DISADVANTAGES = /^\s*(?:(?:\d+\s*\+|cost)\s*disad|disadvantages\s*$)/i
const SUMMARY = /^\s*(?:OCV|PD\/rPD|Costs|Disadvantages total|Experience spent|Total points):/i
const NOTES = /^\s*(?:background|source|quote|personality|powers\/tactics|appearance|notes?)\s*:/i
const CREDIT = /^\s*(?:={5,}|-{5,}|.*(?:(?:write-?up|conversion|page (?:setup|layout))\b.{0,40}\bby\b|write-?up copyright|permission granted))/i

/** Who wrote it: "Write-up copyright © 1996 by Tim Larson (...)", but not
 * "Character created by Marvel Comics". */
const AUTHOR = /(?:[Ww]rite-?[Uu]p|[Cc]onversion|[Pp]age (?:setup|layout))\b[^.]*?\bby:?\s+(?:by )?((?:[A-Z]\.|[A-Z][\w'-]+)(?: (?:[A-Z]\.|[A-Z][\w'-]+))*)/

export const isNetBook = (text: string): boolean => headers(text.split(/\r\n?|\n/)).length > 0

/** The lines that start tables of characteristics. */
function headers(lines: string[]): number[] {
  const matching = (header: RegExp) => lines.flatMap((line, i) => (header.test(line) ? [i] : []))
  const usual = matching(HEADER)
  return usual.length > 0 ? usual : matching(HEROMAKER_HEADER).slice(0, 1) // any more are other identities
}

/** The line before each sheet where many are combined (see netbook/build.mjs). */
export const sheetMarker = (file: string, creator: string, source: string) => `#### ${file} | ${creator} | ${source}`
const MARKER = /^#### .+? \| (.+?) \| .*$/m

/** Every hero in a text: one sheet, or many combined, grouped by creator. */
export function readNetBook(text: string, group = 'Net Book'): { heroes: Hero[]; error: Error | null } {
  const [first, ...rest] = text.split(MARKER) // creator, sheet, creator, sheet...
  if (rest.length === 0) return readSheets(first, group)
  const heroes: Hero[] = []
  let error: Error | null = null
  for (let i = 0; i < rest.length; i += 2) {
    const sheet = readSheets(rest[i + 1].trim(), rest[i])
    for (const h of sheet.heroes) h.player = rest[i]
    heroes.push(...sheet.heroes)
    error ??= sheet.error
  }
  return { heroes, error }
}

function readSheets(text: string, group: string): { heroes: Hero[]; error: Error | null } {
  const lines = text.split(/\r\n?|\n/)
  const tables = headers(lines)
  const starts = tables.map((table) => nameLine(lines, table))
  const heroes: Hero[] = []
  let error: Error | null = null
  starts.forEach((start, i) => {
    try {
      heroes.push(readSheet(lines.slice(start, starts[i + 1]), tables[i] - start, group))
    } catch (e) {
      if (!isRuntime(e)) throw e
      // after a hero, a table with characteristics missing is their gadget or base
      if (heroes.length === 0) error ??= e as Error
    }
  })
  return { heroes, error: heroes.length > 0 ? null : error }
}

/** The line with the name of the hero whose characteristics start at `header`. */
function nameLine(lines: string[], header: number): number {
  // Heromaker puts a description between the two
  if (!HEADER.test(lines[header])) return Math.max(0, lines.findIndex((line) => line.trim()))
  let last = header
  for (let i = header - 1; i >= Math.max(0, header - 8); --i) {
    if (/^\s*name:/i.test(lines[i])) return i
    if (last === header && lines[i].trim()) last = i
  }
  return last
}

function readSheet(lines: string[], table: number, group: string): Hero {
  const hero = new Hero()
  hero.parser = NETBOOK
  hero.group = group
  hero.text = lines.join('\n')
  const name = lines[0].replace(/^\s*name:/i, '').replace(/\bfor champions\s*$/i, '').trim()
  const secret = /^(.+?)\s*\((.+)\)$/.exec(name)
  hero.name = secret ? secret[1] : name
  if (secret) hero.secretId = secret[2]

  const about = HEADER.test(lines[table]) ? '' : lines.slice(1, table).join('\n').trim()
  const realName = /^\s*real name: *(\S.*)$/im.exec(about)
  if (realName) hero.secretId ??= realName[1].trim()
  let i = readCharacteristics(hero, lines, table + 1)

  const items: { powers: Item[]; disadvantages: Item[] } = { powers: [], disadvantages: [] }
  let section: Item[] | null = null
  for (; i < lines.length; ++i) {
    const line = lines[i]
    if (POWERS.test(line) || SKILLS.test(line)) section = items.powers
    else if (DISADVANTAGES.test(line)) section = items.disadvantages
    else if (POWERS_END.test(line)) section = null
    else if (SUMMARY.test(line) || (section && (NOTES.test(line) || CREDIT.test(line)))) break
    else if (section) addLine(section, line)
  }
  hero.powers = items.powers.map(toPower)
  hero.disadvantages = items.disadvantages.map((item) => {
    const d = new Disadvantage()
    d.cost = item.cost
    d.text = plain(item.text)
    return d
  })

  // the summary of combat values and costs only repeats what came before
  while (i < lines.length && (SUMMARY.test(lines[i]) || /^\s*(?:powers|exp\.|total):|^\s*$/i.test(lines[i]))) ++i
  let credit = lines.findIndex((line, j) => j >= i && CREDIT.test(line))
  if (credit < 0) credit = lines.length
  const notes = [about, lines.slice(i, credit).join('\n').trim()].filter(Boolean).join('\n\n')
  if (notes) hero.notes = notes
  const copyright = lines.slice(credit).join('\n').trim()
  if (copyright) {
    hero.copyright = copyright
    parseEmail(hero)
    const by = AUTHOR.exec(copyright)
    if (by) hero.player = by[1]
  }
  hero.calculateCost()
  return hero
}

/** Reads the characteristics, in whatever order. Returns the line after them. */
function readCharacteristics(hero: Hero, lines: string[], start: number): number {
  const missing = new Set(hero.characteristics)
  const errors: string[] = []
  const costs: (() => void)[] = []
  const unknown: RegExpExecArray[] = []
  const read = (stat: Characteristic, m: RegExpExecArray) => {
    try {
      stat.setValue(m[1])
    } catch (e) {
      if (!isRuntime(e)) throw e
      throw new IllegalArgumentError(`${hero.name}: could not read ${stat.name} from "${m[0].trim()}"`)
    }
    costs.push(() => stat.setCost(m[3], errors))
  }
  let i = start
  for (; i < lines.length && missing.size > 0; ++i) {
    if (POWERS.test(lines[i]) || /^\s*characteristic rolls/i.test(lines[i])) break
    const m = /^\s*([^a-z\s]+(?:\s+[^a-z\s]+)*)\s+([a-z]+)\s*(\S*)/i.exec(lines[i]) // "6/ 8 REC 0"
    if (!m) continue
    const label = m[2].slice(0, 3).toUpperCase().replace('STN', 'STU')
    const stat = hero.characteristics.find((c) => c.name.slice(0, 3) === label)
    if (!stat) unknown.push(m)
    else if (missing.delete(stat)) read(stat, m)
  }
  // a misspelled one, like "BOYD"
  if (missing.size === 1 && unknown.length === 1) {
    read([...missing][0], unknown[0])
    missing.clear()
  }
  // one that combat doesn't use needn't stop them fighting
  if (missing.size === 1 && missing.delete(hero.COM)) errors.push('COM is missing: taken as 10\n')
  if (missing.size > 0) {
    throw new IllegalArgumentError(`${hero.name}: no ${[...missing].map((c) => c.name).join(', ')}`)
  }
  costs.forEach((set) => set()) // checked against the rules, so only once all the values are in
  if (errors.length > 0) hero.errors = errors.join('')
  return i
}

/** A power, skill or disadvantage, as written. */
interface Item {
  cost: number
  slot: string
  /** Its cost, if that is already counted in the item it is part of. */
  part: string
  text: string
  END: string
}

/** Costs: 10, u-4, 4u, 12-m, 10a), and !7 for a power that is always on. Letters
 * other than u and m number the slots of an elemental control. */
const COST = /^(\s*)(?:!?(?:([a-z])-?)?(-?\d+)\+?-?([a-z])?\)?|!?\((\d+)\))(?=\s)/i

function addLine(items: Item[], line: string): void {
  if (!line.trim()) return
  const m = COST.exec(line)
  const indent = m ? m[1].replace(/\t/g, '        ').length : 0
  // an indented number is just where the text of the last item was wrapped
  const starts = m && (m[5] || indent <= 4)
  let text = starts ? line.slice(m[0].length) : line
  let END = ''
  const column = /(?:\t| {3,})\s*(\d+)\s*$/.exec(text)
  if (column && column.index > 0) {
    END = column[1]
    text = text.slice(0, column.index)
  }
  text = text.trim()
  if (starts) {
    const slot = (m[2] ?? m[4] ?? '').toLowerCase()
    items.push({ cost: Number(m[3] ?? 0), slot: /[um]/.test(slot) ? slot : '', part: m[5] ?? '', text, END })
  } else if (items.length > 0) {
    const last = items[items.length - 1]
    last.text += ' ' + text
    if (END) last.END = END
  }
}

function toPower(item: Item): Power {
  const p = new Power()
  p.cost = item.cost
  p.multipowerSlot = item.slot
  p.text = samBellWording(item.text)
  if (item.part) p.text += ` (${item.part} pts)`
  if (item.END && !p.text.includes('[')) p.text += ` [${item.END}]`
  return p
}

/** Spells out the typographic characters Creation Workshop uses. */
function plain(text: string): string {
  return text
    .replace(/(\d)?([¼½¾])/g, (_, whole: string | undefined, f: string) =>
      (whole ? whole + ' ' : '') + { '¼': '1/4', '½': '1/2', '¾': '3/4' }[f])
    .replace(/×/g, 'x')
    .replace(/\s+/g, ' ')
    .trim()
}

const DEFENSE = String.raw`(\d+) ?(?:r?PD)? ?[/,] ?(\d+) ?(?:r?ED)?`

/** Puts powers the way Sam Bell did, which powersParser understands: Creation
 * Workshop's "Armor (10 PD/10 ED); Reduced END: Half" is "10/10 Armor; 1/2 END". */
export function samBellWording(text: string): string {
  return maneuver(plain(text))
    // names: "Energy Blast: Sonic Boom; Range: 50" and "Killing Attack (RKA) (Laser); ..."
    .replace(/^([^;:"]*(?:Energy Blast|Ego Attack|Hand-to-Hand Attack)): ([^;("]+?)\.?(?= ?[;(]|$)/i, '$1 "$2"')
    .replace(/(Energy Blast|Killing Attack \(\w+\)) \((?!Total)([a-z][^)\d"]*)\)/i, '$1 "$2"')
    // attacks. The engine adds STR to hand attacks, but takes the largest dice of killing ones.
    .replace(/^Hand-to-Hand Attack(.*?) ?\(([^,()]*d6)(?:, Total [^)]*)?\)/i, '$2 Hand Attack$1')
    .replace(/Killing Attack \(HTH\)/i, 'HKA')
    .replace(/Killing Attack \(RKA\)/i, 'RKA')
    .replace(/(HKA.*?)\(Total ([^)]*d6[^)]*)\)/i, '$1($2 w/STR)')
    .replace(/^Telekinesis \(STR (\d+)\)/i, '$1 STR Telekinesis')
    .replace(/Versus: /gi, 'vs ')
    .replace(/No Normal Defense/gi, 'NND')
    .replace(/(?<![\w-])Range: 0(?=;|$)/gi, 'No Range')
    // defenses
    .replace(new RegExp(String.raw`^(Armor|Force ?Field|Damage Resistance)\b([^;\d]*?),? ?\(?${DEFENSE}\)?`, 'i'), '$3/$4 $1$2')
    .replace(new RegExp(String.raw`^${DEFENSE} (?=(?:Armor|Force ?Field)\b)`, 'i'), '$1/$2 ')
    .replace(/^(\d+) ?PD\/ED (?=Force ?Field)/i, '$1/$1 ')
    .replace(/^(Mental|Flash|Power) Def(?:ense)? \((?:([^,)]*), )?(\d+) pts\)/i,
      (_, type: string, sense: string | undefined, n: string) => `${n} pts ${type} Defense${sense ? ` (${sense})` : ''}`)
    .replace(/^(Mental|Flash|Power) Def(?:ense)? (\d+)$/i, '$2 pts $1 Defense')
    .replace(/^Damage Reduction \((Physical|Energy|Mental), (\d+%)( Resistant)?\)/i, '$2$3 $1 Damage Reduction')
    // levels, of skill and of Growth
    .replace(/^\+?(\d+) levels? w\/Overall Level/i, '+$1 Overall levels')
    .replace(/^Growth-(\d+)/i, '$1 levels Growth')
    // movement: only the combat distance may be in inches
    .replace(/((?:NC|Range):? [\d,]+)"/gi, '$1')
    // END and charges
    .replace(/Reduced END: (Half|Zero)/gi, (_, n: string) => (/half/i.test(n) ? '1/2 END' : '0 END'))
    .replace(/Increased END: (x\d+)/gi, '$1 END')
    .replace(/Continuing Charges: /gi, 'Lasting ')
    .replace(/Charges: (?=\d+ \w)/gi, 'Lasting ')
    .replace(/Charges: \+?(\d+)/gi, '$1 Charges')
}

/** Martial maneuvers: "Kick (OCV -2, DCV +1, 9d6)", or "Kick (Offensive
 * Strike), -2 OCV, +1 DCV, STR+4d6", become "Kick -2 / +1 9d6". */
function maneuver(text: string): string {
  const workshop = /^([^(]+?) \(OCV ([+-]?\d+|--), DCV ([+-]?\d+|--)(?:, ([^)]*))?\)?/i.exec(text)
  const typed = workshop ? null : /^([^(,]+?) \(([^)]+)\), ([+-]\d+) OCV, ([+-]\d+) DCV,? ?(.*)$/i.exec(text)
  if (!workshop && !typed) return text
  let [name, label] = workshop ? workshop[1].split(/: ?/) : [typed![2], typed![1]]
  const [ocv, dcv, effect] = workshop ? workshop.slice(2) : typed!.slice(3)
  const words = name.split(' ')
  if (words.length > 2) name = words.slice(0, -1).join('-') + ' ' + words[words.length - 1]

  let does = effect ?? ''
  if (workshop) {
    if (/^STR \d+$/i.test(does)) does = `Hold, ${does}`
    else if (!does && !/dodge/i.test(name)) does = /block|disarm/i.test(name) ? name : 'Escape'
    if (/throw|slam|take ?down|sweep|trip/i.test(name)) does += ', Target Falls'
    if (/sacrifice|take ?down/i.test(name)) does += ', You Fall'
  }
  const sign = (cv: string) => (cv === '--' ? '-' : cv)
  return `${name} ${sign(ocv)} / ${sign(dcv)} ${does}${label ? ` "${label}"` : ''}`.trim()
}
