package hero.combat;

/** The HERO System Speed Chart (5th Edition Revised, p. 357), patched into
 * the golden build's CombatHero.actsOnPhase in place of the original 12/SPD
 * arithmetic. Mirrors web/src/engine/combat/speedChart.ts. */
public class SpeedChart
{
  private static final int[][] CHART = {
    {7},
    {6, 12},
    {4, 8, 12},
    {3, 6, 9, 12},
    {3, 5, 8, 10, 12},
    {2, 4, 6, 8, 10, 12},
    {2, 4, 6, 7, 9, 11, 12},
    {2, 3, 5, 6, 8, 9, 11, 12},
    {2, 3, 4, 6, 7, 8, 10, 11, 12},
    {2, 3, 4, 5, 6, 8, 9, 10, 11, 12},
    {2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12},
    {1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12},
  };

  /** True if a character with this SPD (clamped to 1-12) acts in the segment. */
  public static boolean acts(int spd, int phase)
  {
    int[] phases = CHART[Math.min(Math.max(spd, 1), CHART.length) - 1];
    for (int i = 0; i < phases.length; i++)
      if (phases[i] == phase) return true;
    return false;
  }
}
