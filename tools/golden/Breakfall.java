package hero.combat;
import hero.*;
import java.util.regex.*;

/** Breakfall, which the original didn't recognise. Patched into the golden
 * build; mirrors Breakfall and parseBreakfall in web/src/engine/combat. */
public class Breakfall extends ParsedPower
{
  public int roll;

  public String shortForm() { return "Breakfall " + roll + "-"; }

  public static Breakfall parse(Power p, Hero h)
  {
    Matcher m = Pattern.compile("brea(?:k ?)?fall(?:.*?(\\d+)-)?", Pattern.CASE_INSENSITIVE).matcher(p.text);
    if(!m.find()) return null;
    Breakfall b = new Breakfall();
    b.copy(p);
    b.name = "Breakfall";
    b.roll = m.group(1) != null ? Integer.parseInt(m.group(1)) : 9 + Math.round(h.DEX.value / 5f);
    return b;
  }
}
