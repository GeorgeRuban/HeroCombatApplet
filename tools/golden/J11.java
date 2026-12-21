package hero;

/** Java 1.1 semantics the applet was written against, where they differ
 * from modern Java. Used only by the golden harness. */
public final class J11
{
  /** Java 1.1 Integer.parseInt rejected a leading '+'; Java 7+ accepts it.
   * The parsers rely on the old behaviour (e.g. "+5 PD" lines are treated
   * as continuations, not as a cost of 5). */
  public static int parseInt(String s)
  {
    if(s != null && s.length() > 0 && s.charAt(0) == '+')
      throw new NumberFormatException("For input string: \"" + s + "\"");
    return Integer.parseInt(s);
  }
}
