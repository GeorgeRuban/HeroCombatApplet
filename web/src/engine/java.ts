/**
 * Small helpers reproducing the Java 1.1 semantics the original applet
 * relied on: exceptions thrown by charAt/substring/parseInt, 32-bit float
 * arithmetic, StringTokenizer, Character.isXxx. Keeping these exact is what
 * lets the port match the original's output character for character.
 */

export class RuntimeError extends Error {
  constructor(message?: string) {
    super(message)
    this.name = new.target.name
  }
}
export class IllegalArgumentError extends RuntimeError {}
export class NumberFormatError extends IllegalArgumentError {}
export class NoSuchElementError extends RuntimeError {}
export class IndexOutOfBoundsError extends RuntimeError {}
/** Not a RuntimeException in Java: end of input while reading a hero. */
export class EOFError extends Error {
  constructor(message = 'Unexpected end of text') {
    super(message)
    this.name = 'EOFError'
  }
}

/** Java's catch(RuntimeException) also catches NullPointerException,
 * which surfaces in JS as a TypeError. */
export function isRuntime(e: unknown): boolean {
  return e instanceof RuntimeError || e instanceof TypeError
}

export const MAX_INT = 2147483647

/** Round to 32-bit float, as Java does for every float operation. */
export const f32 = Math.fround

/** Java (int) cast: truncate toward zero; NaN -> 0; clamps to int range. */
export function int(x: number): number {
  if (Number.isNaN(x)) return 0
  if (x >= MAX_INT) return MAX_INT
  if (x <= -MAX_INT - 1) return -MAX_INT - 1
  return Math.trunc(x)
}

/** Java integer division. */
export function idiv(a: number, b: number): number {
  return Math.trunc(a / b)
}

/** Java Math.round: floor(x + 0.5); NaN -> 0; clamps to int range. */
export function jround(x: number): number {
  return int(Math.floor(x + 0.5))
}

/** String.charAt with Java's bounds check. */
export function charAt(s: string, i: number): string {
  if (i < 0 || i >= s.length) throw new IndexOutOfBoundsError(`String index out of range: ${i}`)
  return s[i]
}

/** String.substring with Java's bounds checks. */
export function substr(s: string, begin: number, end: number = s.length): string {
  if (begin < 0 || end > s.length || begin > end) {
    throw new IndexOutOfBoundsError(`begin ${begin}, end ${end}, length ${s.length}`)
  }
  return s.substring(begin, end)
}

/** String.trim: strips chars <= ' ' only. */
export function trim(s: string): string {
  let a = 0
  let b = s.length
  while (a < b && s.charCodeAt(a) <= 32) a++
  while (b > a && s.charCodeAt(b - 1) <= 32) b--
  return s.substring(a, b)
}

export function isDigit(c: string): boolean {
  return c >= '0' && c <= '9'
}

export function isLetter(c: string): boolean {
  return /^\p{L}$/u.test(c)
}

/** Character.isSpace (deprecated): space, \t, \n, \f, \r. */
export function isSpace(c: string): boolean {
  return c === ' ' || c === '\t' || c === '\n' || c === '\f' || c === '\r'
}

export function isJavaLetterOrDigit(c: string): boolean {
  return /^[\p{L}\p{Nd}$_]$/u.test(c)
}

/** Integer.parseInt as in Java 1.1 (no leading '+'). */
export function parseInt32(s: string): number {
  if (!/^-?\d+$/.test(s)) throw new NumberFormatError(`For input string: "${s}"`)
  const n = Number(s)
  if (n > MAX_INT || n < -MAX_INT - 1) throw new NumberFormatError(`For input string: "${s}"`)
  return n
}

/** Float.valueOf(s).floatValue(). */
export function parseFloat32(s: string): number {
  const t = trim(s)
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?[fFdD]?$/.test(t)) {
    throw new NumberFormatError(`For input string: "${s}"`)
  }
  return f32(parseFloat(t))
}

/** Case-insensitive indexOf, like C's stristr. */
export function stristr(searchIn: string, searchFor: string): number {
  return searchIn.toUpperCase().indexOf(searchFor.toUpperCase())
}

/** java.util.StringTokenizer, including nextToken(newDelims). */
export class StringTokenizer {
  private pos = 0
  private readonly str: string
  private delims: string

  constructor(str: string, delims = ' \t\n\r\f') {
    this.str = str
    this.delims = delims
  }

  private skip(): void {
    while (this.pos < this.str.length && this.delims.includes(this.str[this.pos])) this.pos++
  }

  hasMoreTokens(): boolean {
    let p = this.pos
    while (p < this.str.length && this.delims.includes(this.str[p])) p++
    return p < this.str.length
  }

  nextToken(delims?: string): string {
    if (delims !== undefined) this.delims = delims
    this.skip()
    if (this.pos >= this.str.length) throw new NoSuchElementError()
    const start = this.pos
    while (this.pos < this.str.length && !this.delims.includes(this.str[this.pos])) this.pos++
    return this.str.substring(start, this.pos)
  }
}

/** Vector.indexOf: calls o.equals(element) for each element. */
export function indexOfEquals<T extends { equals(o: unknown): boolean }>(list: readonly unknown[], o: T): number {
  for (let i = 0; i < list.length; i++) if (o.equals(list[i])) return i
  return -1
}
