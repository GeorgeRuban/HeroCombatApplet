package hero.combat;
import hero.*;
/** Damage Reduction power.
 * @author George Ruban gruban@geocities.com
 * @version 0.1 16 Aug 98 from DefensePower */
public class DamageReduction extends ParsedPower
{
  /** Array of protections provided by the Damage Reduction.   
   * Respectively:<OL>
   * <LI VALUE=0> PHYSICAL_DEFENSE
   * <LI> ENERGY_DEFENSE
   * <LI> MENTAL_DEFENSE
   * <LI> FLASH_DEFENSE
   * <LI> POWER_DEFENSE
   * <LI> NO_NORMAL_DEFENSE
   * <LI> RESISTANT_PHYSICAL_DEFENSE
   * <LI> RESISTANT_ENERGY_DEFENSE
   * </OL>
   */
  public float [] reductions = new float [DefensePower.TOTAL_DEFENSES];

  /** True for the common limitation "Body Only." */
  public boolean bodyOnly;

    public DamageReduction(String name)
    {
        this.name = name;
    }

    public DamageReduction(String name, Power p)
    {
        copy(p);
        this.name = name;
    }
    
  /** Returns 10 14 pts Mental Defense, for example. */
  public String shortForm()
  {
    StringBuffer buf = new StringBuffer();
    if(name != null) buf.append(name + ": ");

    int count = 0;
    for(int i=0; i<DefensePower.TOTAL_DEFENSES; ++i)
    {
      if(i < DefensePower.TOTAL_DEFENSES - DefensePower.RESISTANT_DEFENSE && 
	 reductions[i] == reductions[i + DefensePower.RESISTANT_DEFENSE])
      {
	// don't list redundant res/nonres reductions
      }
      else if(reductions[i] != 0)
      {
	if(count++ > 0) buf.append(", ");
	buf.append((int)(reductions[i] * 100)).append("% ");
	buf.append(toString(i));
      }
    }

    if(bodyOnly) buf.append(", Only vs Body");

    return buf.toString();
  }

  /** Makes a deep copy of this power. */
  public Object clone()
  {
    DamageReduction p = new DamageReduction(name);
    p.copy(this);
    return p;
  } 

  /** Copies another DamageReduction power into this one. */
  public void copy(DamageReduction p)
  {
    super.copy(p);
    System.arraycopy(p.reductions, 0, reductions, 0, reductions.length);
    bodyOnly = p.bodyOnly;
  }   

  /** Returns word form of the various Damage Reduction indices. */
  public static final String toString(int defense)
  {
    switch(defense)
    {
    case DefensePower.PHYSICAL_DEFENSE:
      return "Physical Damage Reduction";
    case DefensePower.ENERGY_DEFENSE:
      return "Energy Damage Reduction";
    case DefensePower.MENTAL_DEFENSE:
      return "Mental Damage Reduction";
    case DefensePower.FLASH_DEFENSE:
      return "Flash Damage Reduction";
    case DefensePower.POWER_DEFENSE:
      return "Power Damage Reduction";
    case DefensePower.NO_NORMAL_DEFENSE:
      return "No Normal Defense Damage Reduction";
    case DefensePower.RESISTANT_PHYSICAL_DEFENSE:
      return "Resistant Physical Damage Reduction";
    case DefensePower.RESISTANT_ENERGY_DEFENSE:
      return "Resistant Energy Damage Reduction";
    default:
      throw new IllegalArgumentException("Unknown Damage Reduction number: " + defense);
    }
  }

  public boolean equals(DamageReduction p)
  {
    for(int i=0; i<DefensePower.TOTAL_DEFENSES; ++i)
    {
      if(p.reductions[i] != reductions[i]) return false;
    }
    return true;
  }
}





