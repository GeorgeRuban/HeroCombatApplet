package hero.combat;
import hero.*;
/** Class representing a HERO System Attack. This can be an Energy Blast,
 * a STR punch, a Move-through whatever. This base class does not take
 * advantages into account - yet.
 * @author George Ruban gruban@geocities.com 
 * @version 0.1 6/9/97
 * @version 0.2 8/8/97 extended Action
 */
public class Attack extends Action
{
  /** Damage class done by the attack. This is usually the base points
   * of the power divided by 5.0. */
  public float damageClass;

  /** True if this attack does Killing, as opposed to Normal, damage. 
   * As a rule this means it works vs a resistant defense. */
  public boolean isKilling;

  /** True if this attack only does STUN, and no BODY damage. */
  public boolean isStunOnly;

    /** True if this attack power does not do any knockback. */
    public boolean noKnockback;

  /** Maximum hexes distance the attack can do damage at. 
   * Integer.MAX_VALUE for Line-Of-Sight attacks. */
  public int range;

    /** Distance the attack is being used at. Affects the OCV, unless the
     * noRangeMod boolean is true. Should be less than range. */
    public int distance;

  /** True if the attack takes no range penalty "to hit." */
  public boolean noRangeMod;
  
  /** Defense the attack works against. In a way defines the attack. 
   * One of:<OL>
   * <LI VALUE=0> PHYSICAL_DEFENSE
   * <LI> ENERGY_DEFENSE
   * <LI> MENTAL_DEFENSE
   * <LI> FLASH_DEFENSE
   * <LI> POWER_DEFENSE
   * <LI> NO_NORMAL_DEFENSE
   * <LI> RESISTANT_PHYSICAL_DEFENSE
   * <LI> RESISTANT_ENERGY_DEFENSE
   * </OL>
   * @see DefensePower#defenses
   */
  public int defense;

  /** The default toHit roll, used for most attacks. 
   * @see #target  */
  public static final int TARGET_DCV = 0;

  /** toHit roll for most mental attacks. 
   * @see #target */
  public static final int TARGET_ECV = 1;

  /** toHit roll for area effect attacks. 
   * Attack a hex, rather than the person in it.
   * <Strong>Not Yet Implemented</Strong>.  
   * @see #target */
  public static final int TARGET_HEX = 2;

  /** The defensive combat value this attack rolls against to hit.
   * One of: <UL>
   * <LI> TARGET_DCV: the usual target value
   * <LI> TARGET_ECV: mental attacks 
   * <LI> TARGET_HEX: area effect attacks
   * </UL>
   */
  public int target = TARGET_DCV;

  /** Returns attack damage dice String for a number of normal dice. */
  public static String diceString(float dice)
  {
      return diceString(dice, false);
  }

  /** Returns attack damage dice String for a number of normal or killing dice.
  */
  public static String diceString(float dice, boolean isKilling)
  {
      if(isKilling) dice /= 3f;
      
      int intDice = (int)dice;
      float remainder = dice - intDice;
      String s;

      if(intDice == 0)
      {
          if(remainder >= 0.5f)
          {
              s = "1/2d6";
          }
          else if(remainder >= 0.33f)
          {
              s = "1 pip";
          }
          else
          {
              s = "0";
          }
      }
      else
      {
          if(remainder >= 0.5f)
          {
              s = intDice + " 1/2d6";
          }
          else if(remainder >= 0.33f)
          {
              s = intDice + "d6+1";
          }
          else
          {
              s = intDice + "d6";
          }
      }
      if(isKilling) s += "K";
      return s;
  }
  
  /** Prints out parsed parts.   
   * For Martial Arts uses Sam Bell's Martial Art format.
   * E.g.<PRE>
   * Defensive Strike +1 OCV +3 DCV  Strike, 8d6
   * Martial Strike   +0     +2      Strike, 10d6
   * Killing Strike   -2 / +0 Killing Strike 4DC = 3d6+1
   * </PRE>
   */
  public String toString()
  {
    String actionString = super.toString();
    String backEnd; // holds END and/or charges part of actionString
    StringBuffer buf;
    
    if(isMartial || OCV != 0 || DCV != 0)
    {
        int slashIndex = actionString.indexOf('/');
        int endMartial = actionString.indexOf(',', slashIndex);
        buf = new StringBuffer( actionString.substring(0, endMartial) );
        backEnd = actionString.substring(endMartial);
        
        buf.append('\t').append(diceString(damageClass, isKilling));
        if(!isMartial || 
           defense != DefensePower.PHYSICAL_DEFENSE &&
           defense != DefensePower.RESISTANT_PHYSICAL_DEFENSE )
            buf.append(" v.s. ").append(DefensePower.toString(defense));
    }
    else 
    {
        int nameIndex = actionString.indexOf(name);
        buf = new StringBuffer(actionString.substring(0, nameIndex));
        backEnd = actionString.substring(nameIndex + name.length());
        buf.append(diceString(damageClass, isKilling));
        buf.append(' ').append(name).append(" v.s. ");
        buf.append(DefensePower.toString(defense));
    }
      
    if(defense <= DefensePower.ENERGY_DEFENSE && isStunOnly)
      buf.append(", STUN Only");
    if(defense > DefensePower.ENERGY_DEFENSE && !isStunOnly && !isKilling)
      buf.append(", Does BODY");
    if(range <= 0 && !isMartial && !noRangeMod && !name.startsWith("Hand"))
        buf.append(", No Range");
    else if(noRangeMod && range > 0 && target != TARGET_ECV)
        buf.append(", No Range Mod");
    if(noKnockback)
        buf.append(", No Knockback");

    buf.append(backEnd);
    return buf.toString();
  }

    /** Calculates and applies
     * the range OCV "to hit" penalty for a given distance. 
     * @exception IllegalArgumentException if the input distance is greater
     * than the attack's max range (after any half move). */
    public void setDistance(int distance)
    {
        // assume a move towards...
        if(halfMove != null) distance -= halfMove.distance;
        if(distance > range) throw new 
           IllegalArgumentException("range " + distance + 
                                    " > maximum " + range);
        if(noRangeMod) return;
        OCV += rangeMod(distance);
        OCV -= rangeMod(this.distance);
        this.distance = distance;
    }
    

    /** Returns "to hit" range penalty for a given distance in hexes. */
    public static int rangeMod(int range)
    {
        int rMod = 0;
        int doubler = 4;
        while(doubler < range)
        {
            doubler *= 2;
            rMod -= 2;
        }
        // if(doubler * 3/4 > range) rMod++;
        return rMod;
    }
    
  /** Basic constructor with no advantages. 
   * Returns a physical normal attack, such as for a STR punch. */
  public Attack(String name, float damageClass, int enduranceCost)
  {
    super(name, enduranceCost);
    this.damageClass = damageClass;
  }
  
  /** Return the damage for a successful hit with the attack. */
  public Damage damage()
  {
    Damage d = new Damage(damageClass, defense, isKilling);
    // calculate knockback
    if(isStunOnly) d.BODY = d.knockback = 0;
    else if(noKnockback) d.knockback = 0;
    else if(isMartial)
    {
        d.knockback -= Damage.dieRoll();
        if(d.knockback <0) d.knockback = 0;
    }
    return d;
  }

    /** Returns >0 if this attack is "at least as good as" the input attack,
     * <0 if this attack is "worse" than the input attack, 0 if couldn't
     * decide. Compares damage class, OCV, DCV,
     * and enduranceCost - if some are better and others worse, returns 0.
     * If any of defense, target, isKilling, and stunOnly are different,
     * also returns 0. Mainly useful to strip out the STR-based
     * punches from Martial Artists' repertoires... */
    public int compareTo(Attack a)
    {
        if(defense != a.defense) return 0;
        if(target != a.target) return 0;
        if(isKilling != a.isKilling) return 0;
        if(isStunOnly != a.isStunOnly) return 0;

        if(OCV >= a.OCV && DCV >= a.DCV && damageClass >= a.damageClass
           && enduranceCost <= a.enduranceCost) return 1;
        if(OCV <= a.OCV && DCV <= a.DCV && damageClass <= a.damageClass
           && enduranceCost >= a.enduranceCost) return -1;
        return 0;
    }

    /** Needed for comparison of actions done by Vector.indexOf(),
     *  used by CombatHero and HeroLister. */
    public boolean equals(Object o)
    {
        if(!(o instanceof Attack)) return false;
        Attack a = (Attack)o;
        boolean b = isKilling == a.isKilling
            && isStunOnly == a.isStunOnly
            && noKnockback == a.noKnockback
            && range == a.range
            && noRangeMod == a.noRangeMod
            && defense == a.defense
            && target == a.target;
        if(b) // to compare damage, endCost and ocv/dcv, 
              // need to make distances same
        {
            int temp = distance;
            setDistance(a.distance);
            b = super.equals(a) 
                && damageClass == a.damageClass;
            setDistance(temp);
        }
        return b;
    }


}

