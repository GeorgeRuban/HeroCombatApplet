package hero.combat;
import hero.*;
import java.util.regex.*;

/** Force Field, which the original didn't recognise. Patched into the golden
 * build; mirrors ForceField and parseForceField in web/src/engine/combat. */
public class ForceField extends DefensePower
{
  public boolean up = true;

  public ForceField(Power p) { super("Force Field", p); }

  public String shortForm()
  {
    return super.shortForm() + (enduranceCost > 0 ? ", " + enduranceCost + " END" : "");
  }

  public static ForceField parse(Power p)
  {
    Matcher m = Pattern.compile("^(\\d+)/(\\d+) +force ?field", Pattern.CASE_INSENSITIVE).matcher(p.text);
    if(!m.find()) return null;
    int pd = Integer.parseInt(m.group(1)), ed = Integer.parseInt(m.group(2));
    ForceField f = new ForceField(p);
    try { f.enduranceCost = PowersParser.parseEnduranceCost(p.text.split(", \\+")[0], (pd + ed + 4) / 10); }
    catch(IllegalArgumentException e) { return null; }
    if(Pattern.compile("only vs", Pattern.CASE_INSENSITIVE).matcher(p.text).find())
    {
      Matcher both = Pattern.compile("(\\d+)/(\\d+) only vs", Pattern.CASE_INSENSITIVE).matcher(p.text);
      Matcher one = Pattern.compile("(\\d+) ?pts of the (pd|ed) is only vs", Pattern.CASE_INSENSITIVE).matcher(p.text);
      if(both.find())
      {
        pd -= Integer.parseInt(both.group(1));
        ed -= Integer.parseInt(both.group(2));
      }
      else if(one.find())
      {
        if(one.group(2).equalsIgnoreCase("pd")) pd -= Integer.parseInt(one.group(1));
        else ed -= Integer.parseInt(one.group(1));
      }
      else return null;
    }
    f.defenses[PHYSICAL_DEFENSE] = f.defenses[RESISTANT_PHYSICAL_DEFENSE] = pd;
    f.defenses[ENERGY_DEFENSE] = f.defenses[RESISTANT_ENERGY_DEFENSE] = ed;
    return f;
  }
}
