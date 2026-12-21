/** The HERO System Speed Chart (5th Edition Revised, p. 357): for each SPD,
 * the Segments of the 12-Segment Turn in which a character has a Phase.
 *
 * Replaces the original applet's arithmetic (phases spaced 12/SPD apart,
 * counting down from Segment 12), which disagreed with the chart for SPD 1,
 * 5, 7, 9, 10 and 11, and looped forever on a negative SPD. */
const SPEED_CHART: readonly (readonly number[])[] = [
  /* SPD 1 */ [7],
  /* SPD 2 */ [6, 12],
  /* SPD 3 */ [4, 8, 12],
  /* SPD 4 */ [3, 6, 9, 12],
  /* SPD 5 */ [3, 5, 8, 10, 12],
  /* SPD 6 */ [2, 4, 6, 8, 10, 12],
  /* SPD 7 */ [2, 4, 6, 7, 9, 11, 12],
  /* SPD 8 */ [2, 3, 5, 6, 8, 9, 11, 12],
  /* SPD 9 */ [2, 3, 4, 6, 7, 8, 10, 11, 12],
  /* SPD 10 */ [2, 3, 4, 5, 6, 8, 9, 10, 11, 12],
  /* SPD 11 */ [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  /* SPD 12 */ [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
]

/** The Segments (1-12) in which a character with this SPD acts. SPD is
 * clamped to the chart's 1-12, so every character acts at least once a Turn. */
export function phasesFor(spd: number): readonly number[] {
  return SPEED_CHART[Math.min(Math.max(Math.trunc(spd), 1), SPEED_CHART.length) - 1]
}
