package hero.combat;
import hero.*;
/** Since HERO system damage contains both STUN and BODY... 
 * This base class is for Normal Damage. 
 * @author George Ruban gruban@geocities.com 5/30/97
 * @version 0.3 6/16/97 added No Normal Defense. 
 * @version 0.4 6/19/97 added Mental Defense. 
 * @version 0.5 6/25/97 added isKilling. 
 * @version 0.6 12/1/97 added knockback. */
public class Damage
{
  /** STUN damage done. */
  public int STUN;

  /** Useful for more than just the BODY done - this is also the
   * number of Penetrating pips that goes through. If you need
   * STUN-only damage, this can be set to 0. */
  public int BODY;

  /** In this case of Normal Damage, this is also the number of
    * dice rolled. */
  public float damageClass;

  /** The defense that defends agains this damage.
   * @see Attack#defense */
  public int defense;
  
  /** True if the attack does killing damage. I.e. Resistant
   * defense is needed to resist the BODY of this damage. */
  public boolean isKilling;

  /** Inches (hexes) the target is knocked back by the damage. */
  public int knockback;

    /** Direction of attack, used to orient knockback.
     * +1 for right, -1 for left. 0 for straight down (default).
     * When we move to 2D, this will be on a 1-6 scale for hex facing. */
    public int direction;

  /** Constructor for normal damage against non-physical defense 
   * from a damage class. */
  public Damage(float damageClass, int defense)
  {
    this(damageClass, defense, false);
  }
  
  /** Constructor for killing damage against any defense 
   * from a damage class. */
  public Damage(float damageClass, int defense, boolean isKilling)
  {
    DefensePower.checkDefense(defense);
    this.defense = defense;
    this.damageClass = damageClass;
    this.isKilling = isKilling;
    STUN=0;
    BODY=0;
    
    int dice;
    float remainder;
    if(isKilling)
    {
      dice = (int)(damageClass/3f);
      remainder = (damageClass/3f) - dice;
    }
    else
    {
      dice = (int)damageClass;
      remainder = damageClass - dice;
    }
    
    // roll normal damage, figure killing damage later
    for(int i=0; i<dice; ++i)
    {
      int die = dieRoll();
      STUN += die;
      if(die == 6) BODY += 2;
      else if(die > 1) BODY += 1;
    }
    if(remainder >= 0.5)
    {
      int die = dieRoll();
      STUN += (die + 1)/ 2; // round up
      if(die == 6) BODY += 1;
    }
    else if(remainder > 0.33)
      STUN += 1;

    // later use hit locations? Allow different STUNx?
    if(isKilling)
    {
      BODY=STUN;
      int STUNx = dieRoll()-1;
      if(STUNx == 0) STUNx = 1;
      STUN = BODY * STUNx;
    }

    // calculate knockback - no KB and isMartial effects done later
    knockback = BODY -dieRoll() -dieRoll();
    if(isKilling) knockback -= dieRoll();
    if(knockback < 0) knockback = 0;
  }

  /** Constructor for normal physical damage from a damage class. */
  public Damage(float damageClass)
  {
    this(damageClass, DefensePower.PHYSICAL_DEFENSE);
  }  

  /** Returns the roll of 1d6. */
  static public final int dieRoll()
  {
      int i = (int)(Math.random() * 6) + 1;
      // System.out.print(i);
      return i;
  }

  /** Returns the non-0 damage parts. */
  public String toString()
  {
    if(STUN == 0 && BODY == 0 && knockback == 0) return "no damage";
    StringBuffer s = new StringBuffer();
    if(STUN > 0) s.append(STUN).append(" STUN");
    if(BODY > 0)
    {
        if(s.length() > 0) s.append(", ");
        s.append(BODY).append(" BODY");
    }

    if(knockback > 0)
    {
        if(s.length() > 0) s.append(", ");
        s.append(knockback).append("\" ");
        if(direction == 0) s.append("knockdown");
        else s.append("knockback");
    }
    return s.toString();
  }
}
