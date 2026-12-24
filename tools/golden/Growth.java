package hero.combat;
import hero.*;
import java.util.regex.*;

/** Growth, which the original didn't recognise. Patched into the golden
 * build; mirrors web/src/engine/combat/growth.ts. */
public class Growth extends ParsedPower
{
  public int levels;
  /** Whether the written STR, BODY and STUN already count these levels. */
  public boolean included;

  public String shortForm()
  {
    return levels + " level" + (levels == 1 ? "" : "s") + " Growth: "
      + (included ? "" : "+" + levels*5 + " STR, +" + levels + " BODY, +" + levels + " STUN, ")
      + "-" + levels + "\" knockback"
      + (levels >= 3 ? ", -" + sizePenalty(levels) + " DCV, " + reach(levels) + "\" reach" : "");
  }

  public static int sizePenalty(int levels) { return 2 * (levels / 3); }

  public static int reach(int levels) { return levels < 3 ? 0 : 1 << (levels/3 - 1); }

  private static Matcher match(String regex, String text)
  {
    Matcher m = Pattern.compile(regex, Pattern.CASE_INSENSITIVE).matcher(text);
    return m.find() ? m : null;
  }

  private static Growth parseLevels(Power p, Hero h)
  {
    Matcher m = match("^(\\d+) levels? (?:of )?growth", p.text);
    if(m == null) return null;
    Growth g = new Growth();
    g.copy(p);
    g.levels = Integer.parseInt(m.group(1));
    g.included = match("always on|persist", p.text) != null && h.STR.cost < h.STR.boughtValue - 10;
    return g;
  }

  public static ParsedPower parse(Power p, Hero h)
  {
    Matcher m = match("^\\+(\\d+)(?: pd)? ?/ ?\\+?(\\d+) (?:pd/)?ed\\b.*growth", p.text);
    if(m != null)
    {
      DefensePower d = new DefensePower("Growth", p);
      d.defenses[DefensePower.PHYSICAL_DEFENSE] = Integer.parseInt(m.group(1));
      d.defenses[DefensePower.ENERGY_DEFENSE] = Integer.parseInt(m.group(2));
      return d;
    }
    m = match("^\\+(\\d+) (w/HTH )?OCV.*growth", p.text);
    if(m != null)
    {
      SkillLevels sl = new SkillLevels();
      sl.copy(p);
      sl.type = SkillLevels.OCV;
      sl.value = Integer.parseInt(m.group(1));
      if(m.group(2) != null) sl.with = "HTH";
      return sl;
    }
    return parseLevels(p, h);
  }

  /** All a hero's levels, or only those not yet counted in the STR. */
  public static int levels(Hero h, boolean onlyNew)
  {
    int sum = 0;
    for(int i=0; i<h.powers.size(); ++i)
    {
      Growth g = parseLevels((Power)h.powers.elementAt(i), h);
      if(g != null && !(onlyNew && g.included)) sum += g.levels;
    }
    return sum;
  }

  public static Hero grown(Hero h)
  {
    int added = levels(h, true);
    if(added == 0) return h;
    Hero big = new Hero();
    big.copy(h);
    big.STR.value += added * 5;
    big.BODY.value += added;
    big.STUN.value += added;
    return big;
  }

  public static void applyStrength(ParsedPower pp, AttackPower strength, int STR)
  {
    if(pp == strength)
    {
      Matcher m = match("(\\d+) str", pp.text);
      if(m != null) strength.enduranceCost += (Math.max(0, STR - Integer.parseInt(m.group(1))) + 4) / 10;
    }
    else if(pp instanceof AttackPower)
    {
      AttackPower a = (AttackPower)pp;
      if(!a.isMartial || a.isKilling || a.isStunOnly) return;
      Matcher plus = match("\\+(\\d+)d6", pp.text);
      a.damageClass = plus != null ? strength.damageClass + Integer.parseInt(plus.group(1))
        : Math.max(a.damageClass, strength.damageClass);
    }
  }

  public static void giveReach(CombatHero h)
  {
    int reach = reach(h.growth);
    for(int i=0; reach > 0 && i<h.actionsVector.size(); ++i)
    {
      if(!(h.actionsVector.elementAt(i) instanceof Attack)) continue;
      Attack a = (Attack)h.actionsVector.elementAt(i);
      if(a.range == 0) { a.range = reach; a.isReach = true; }
    }
  }
}
