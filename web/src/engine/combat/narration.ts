/** Collects combat commentary. `text` is byte-for-byte what the original
 * applet printed; `entries` carries the same content in structured form
 * for the UI (headers, prose, and "comic frame" hex strips). */

export interface FrameMarker {
  /** Letter used for the hero in the ASCII frame. */
  letter: string
  name: string
}

export type NarrationEntry =
  | { kind: 'header'; round: number; phase: number }
  | { kind: 'text'; text: string }
  | { kind: 'frame'; frame: string; markers: FrameMarker[] }

export class Narration {
  text = ''
  entries: NarrationEntry[] = []

  print(s: string): void {
    this.text += s
    const last = this.entries[this.entries.length - 1]
    if (last && last.kind === 'text') last.text += s
    else this.entries.push({ kind: 'text', text: s })
  }

  println(s: string): void {
    this.print(s + '\n')
  }

  header(round: number, phase: number): void {
    this.text += `Round ${round}, phase ${phase}:\n`
    this.entries.push({ kind: 'header', round, phase })
  }

  frame(frame: string, markers: FrameMarker[]): void {
    this.text += frame + '\n'
    this.entries.push({ kind: 'frame', frame, markers })
  }
}
