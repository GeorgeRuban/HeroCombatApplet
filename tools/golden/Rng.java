package hero;

/** Deterministic replacement for Math.random() used only by the golden
 * harness. mulberry32, bit-for-bit identical to web/src/engine/rng.ts. */
public final class Rng
{
  private static int state = 1;

  public static void seed(int s) { state = s; }

  public static double next()
  {
    state += 0x6D2B79F5;
    int t = state;
    t = (t ^ (t >>> 15)) * (t | 1);
    t ^= t + (t ^ (t >>> 7)) * (t | 61);
    return ((t ^ (t >>> 14)) & 0xFFFFFFFFL) / 4294967296.0;
  }
}
