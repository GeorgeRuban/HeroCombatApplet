/** Parser for Sam Bell's plain-text character writeups.
 * Port of hero/parser/SamBell.java and the shared bits of HeroParser.java. */
import { Disadvantage, Hero, Power } from '../hero'
import {
  EOFError, IllegalArgumentError, NoSuchElementError, NumberFormatError,
  StringTokenizer, charAt, isDigit, isJavaLetterOrDigit, parseInt32, substr, trim,
} from '../java'

export const SAMBELL = 0

/** Reads lines like java.io.DataInputStream.readLine over a whole file,
 * so consecutive readHero() calls continue where the last one stopped. */
export class LineReader {
  private pos = 0
  private readonly text: string
  constructor(text: string) {
    this.text = text
  }

  get atEnd(): boolean {
    return this.pos >= this.text.length
  }

  readLine(): string | null {
    if (this.pos >= this.text.length) return null
    const start = this.pos
    while (this.pos < this.text.length) {
      const c = this.text[this.pos]
      if (c === '\n') {
        this.pos++
        return this.text.substring(start, this.pos - 1)
      }
      if (c === '\r') {
        const line = this.text.substring(start, this.pos)
        this.pos++
        if (this.text[this.pos] === '\n') this.pos++
        return line
      }
      this.pos++
    }
    return this.text.substring(start)
  }
}

/** Finds an email address in a string (usually the copyright). */
export function parseEmail(hero: Hero, s: string | null = hero.copyright): boolean {
  if (s == null) return false
  const i = s.indexOf('@')
  if (i < 0) return false
  let start = i - 1
  for (; start >= 0; --start) {
    const c = s[start]
    if (!isJavaLetterOrDigit(c) && c !== '.' && c !== '-') break
  }
  let stop = i + 1
  for (; stop < s.length; ++stop) {
    const c = s[stop]
    if (!isJavaLetterOrDigit(c) && c !== '.' && c !== '-') break
  }
  hero.email = s.substring(start + 1, stop)
  return true
}

export class SamBellParser {
  /** Group for heroes that follow a "Group:" header line. Persists across heroes. */
  defaultGroup: string | null = null

  private textBuf = ''
  private reader!: LineReader

  private readLine(): string {
    const line = this.reader.readLine()
    if (line == null) {
      throw new EOFError('The text ended before the writeup was complete: it needs a name line, 14 characteristic '
        + 'lines (e.g. "25 Str 15"), powers, and a closing "====" copyright line.')
    }
    this.textBuf += line + '\n'
    return line
  }

  private trimmedLine(): string {
    let line: string
    do {
      line = trim(this.readLine())
    } while (line.length === 0)
    return line
  }

  /** Parses one hero from the reader. Throws EOFError at end of input,
   * RuntimeError subclasses on malformed text. */
  readHero(reader: LineReader): Hero {
    this.reader = reader
    this.textBuf = ''
    const hero = new Hero()
    hero.parser = SAMBELL
    const errors: string[] = []
    const rawPowers: string[] = []
    const rawDisads: string[] = []

    let line = this.trimmedLine()
    if (line.endsWith(':')) {
      this.defaultGroup = line.substring(0, line.length - 1)
      line = this.trimmedLine()
    }
    // Java assigns null here if no group header was ever seen.
    hero.group = this.defaultGroup as string
    const secretIdIndex = line.indexOf('(')
    if (secretIdIndex < 0) hero.name = line
    else {
      hero.name = trim(line.substring(0, secretIdIndex))
      hero.secretId = trim(line.substring(secretIdIndex))
      if (hero.secretId.startsWith('(') && hero.secretId.endsWith(')')) {
        hero.secretId = trim(substr(hero.secretId, 1, hero.secretId.length - 1))
      }
    }
    hero.player = 'Sam Bell'

    const nChars = hero.characteristics.length
    let nameLines = 1
    for (let i = 0; ; ++i) {
      line = this.readLine()

      // blank lines may break up the characteristics block
      if (trim(line).length === 0 && i < nChars) {
        --i
        continue
      }

      // two-line name: second line doesn't start with a number
      if (i === 0 && !isDigit(charAt(trim(line), 0)) && nameLines < 2) {
        hero.name += ' ' + line
        --i
        ++nameLines
        continue
      }

      let power: string
      if (i < nChars) {
        const stat = hero.characteristics[i]
        const st = new StringTokenizer(line)
        stat.setValue(st.nextToken())
        const label = st.nextToken()
        if ((stat.name.length < 4 && stat.name.toLowerCase() !== label.toLowerCase())
          || (stat.name.length >= 4 && substr(stat.name, 0, 2).toLowerCase() !== substr(label, 0, 2).toLowerCase())) {
          throw new IllegalArgumentError(`${hero.name}: could not parse ${stat.name}`)
        }
        stat.setCost(st.nextToken(), errors)
        const rest: string[] = []
        while (st.hasMoreTokens()) rest.push(st.nextToken())
        power = rest.join(' ')
      } else {
        power = trim(line)
        if (i < nChars + 2) {
          // drop the "----" and characteristics total
          const j = power.indexOf(' ')
          power = j > 0 ? trim(power.substring(j)) : ''
        }
        if (power.endsWith('--')) break

        // no end of powers, just copyright
        if (line.startsWith('====')) {
          hero.copyright = line
          do {
            line = this.readLine()
            hero.copyright += '\n' + line
          } while (!line.startsWith('===='))
          break
        }
      }
      // keep empty lines: they end untagged multipowers
      rawPowers.push(power)
    }

    if (hero.copyright == null) {
      this.readLine() // powers cost
      line = this.trimmedLine()

      if (line.startsWith('100') && line.length <= 5) {
        for (;;) {
          line = trim(this.readLine())
          if (line.length === 0 || line.startsWith('====')) break
          else if (line.endsWith('--')) {
            this.readLine() // disad total
            line = this.trimmedLine() // start of notes, if any
            break
          }
          rawDisads.push(line)
        }
      }

      let notes = ''
      while (!line.startsWith('====')) {
        if (line.startsWith('Note:')) line = trim(line.substring('Note:'.length))
        else if (line.startsWith('Notes:')) line = trim(line.substring('Notes:'.length))
        notes += line + '\n'
        line = this.readLine()
      }
      if (trim(notes).length > 0) hero.notes = notes

      hero.copyright = line
      do {
        line = this.readLine()
        hero.copyright += '\n' + line
      } while (!line.startsWith('===='))
    }

    if (errors.length > 0) hero.errors = errors.join('')
    hero.text = this.textBuf
    parseEmail(hero)
    hero.powers = parsePowers(rawPowers)
    hero.disadvantages = parseDisadvantages(rawDisads)
    hero.calculateCost()
    return hero
  }

  /** Parses every hero in a text. Stops at the first malformed hero,
   * as the applet did; the error is returned alongside. */
  readAll(text: string): { heroes: Hero[]; error: Error | null } {
    const reader = new LineReader(text)
    const heroes: Hero[] = []
    try {
      for (;;) heroes.push(this.readHero(reader))
    } catch (e) {
      if (e instanceof EOFError) return { heroes, error: null }
      return { heroes, error: e as Error }
    }
  }
}

/** Turns power lines into Powers, joining continuation lines and tagging
 * untagged multipower slots. */
function parsePowers(lines: string[]): Power[] {
  let inMultipower = false
  const out: Power[] = []
  for (const line of lines) {
    if (line.length === 0) {
      inMultipower = false
      continue
    }
    const power = new Power()
    const tok = new StringTokenizer(line)
    try {
      const first = tok.nextToken()
      const c = charAt(first, first.length - 1)
      if (c === 'm' || c === 'u') {
        power.multipowerSlot = c
        power.cost = parseInt32(first.substring(0, first.length - 1))
        power.text = trim(substr(line, first.length + 1))
      } else {
        power.cost = parseInt32(first)
        power.text = trim(line.substring(first.length))
        // the "3 u +20pd Armor" case
        if (power.text.startsWith('u ') || power.text.startsWith('m ')) {
          power.multipowerSlot = power.text[0]
          power.text = trim(power.text.substring(1))
        }
      }
      if (inMultipower) {
        if (power.multipowerSlot !== '' || power.text.indexOf('End Reserve') >= 0) inMultipower = false
        else power.multipowerSlot = 'u'
      } else if (power.text.startsWith('Multipower') || power.text.indexOf(' Multipower') > 0) {
        inMultipower = true
      }
      if (power.text.length > 0) out.push(power)
    } catch (e) {
      if (!(e instanceof NumberFormatError)) throw e
      const upper = line.toUpperCase()
      if (!upper.startsWith('MARTIAL ART') && !upper.startsWith('NOTE') && out.length > 0) {
        out[out.length - 1].text += ' ' + line
      } else {
        power.text = line
        out.push(power)
      }
    }
  }
  return out
}

function parseDisadvantages(lines: string[]): Disadvantage[] {
  const out: Disadvantage[] = []
  lines.forEach((line, i) => {
    const d = new Disadvantage()
    const tok = new StringTokenizer(line)
    try {
      const first = tok.nextToken()
      d.cost = parseInt32(first)
      d.text = trim(line.substring(first.length))
      out.push(d)
    } catch (e) {
      if (e instanceof NumberFormatError) {
        // Like the original, a leading non-numbered line is dropped.
        if (out.length > 0) out[out.length - 1].text += ' ' + line
      } else if (e instanceof NoSuchElementError) {
        throw new NoSuchElementError(`${i}: "${line}"`)
      } else throw e
    }
  })
  return out
}

/** Writes a Hero back out in (roughly) Sam Bell format. */
export function toSamBell(h: Hero): string {
  let buf = ''
  if (h.group != null) buf += `${h.group}:\n`
  buf += `\t${h.name}`
  if (h.secretId != null) buf += ` (${h.secretId})`
  buf += '\n\n'
  let i: number
  for (i = 0; i < h.characteristics.length; ++i) {
    const c = h.characteristics[i]
    buf += c.value === c.boughtValue ? `${c.value}` : `${c.boughtValue}/${c.value}`
    buf += `\t${c.name}\t${c.cost}`
    if (i < h.powers.length) buf += `\t${h.powers[i].toString()}`
    buf += '\n'
  }
  buf += '\t\t----\t'
  if (++i < h.powers.length) buf += `\t${h.powers[i].toString()}`
  buf += '\n'
  buf += `\t\t${h.calculateCharacteristicsCost()}`
  if (++i < h.powers.length) buf += `\t${h.powers[i].toString()}`
  buf += '\n'
  while (++i < h.powers.length) buf += `\t\t\t${h.powers[i].toString()}\n`
  buf += '\t\t\t----\n'
  buf += `\t\t\t+ ${h.calculatePowersCost()} = ${h.calculateCost()}\n`
  buf += '\n\n100+\n'
  for (const d of h.disadvantages) buf += `${d.toString()}\n`
  buf += '----\n'
  buf += `${h.calculateDisadvantagesCost()}\n`
  if (h.notes != null) buf += `Notes:\t${h.notes}\n`
  if (h.errors != null) buf += `Errors:\t${h.errors}\n`
  if (h.copyright != null) buf += `${h.copyright}\n`
  else {
    const rule = '='.repeat(79)
    buf += `${rule}\nNo copyright.\n${rule}\n`
  }
  return buf
}
