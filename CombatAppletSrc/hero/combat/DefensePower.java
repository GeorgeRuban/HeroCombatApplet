package hero.combat;
import hero.*;
/** Defense power.
 * @author George Ruban gruban@geocities.com
 * @version 0.1 6/20/97 */
public class DefensePower extends ParsedPower
{
  /** Array of protections provided by the defense power.   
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
  public int [] defenses = new int [TOTAL_DEFENSES];

  /** Matching array of hardened levels of each defense.
   * Tends to 0's of course ... */
  public int [] hardened = new int [TOTAL_DEFENSES];
   
  /** The standard defense, against kinetic force. */
  public static final int PHYSICAL_DEFENSE = 0;

  /** Defense against energy attacks. */
  public static final int ENERGY_DEFENSE = 1;

  /** Defense against ego and mental attacks. */
  public static final int MENTAL_DEFENSE = 2;

  /** Defense against sensory overload attacks. */
  public static final int FLASH_DEFENSE = 3;

  /** Defense against everything else, especially transformation
   * and power drain attacks. */
  public static final int POWER_DEFENSE = 4;

  /** No other listed defense effective. Some reasonably common and/or
   * obvious method must be defined to negate the attack completely.
   */
  public static final int NO_NORMAL_DEFENSE = 5;

  /** Add this to a defense to get the resistant defense. */
  public static final int RESISTANT_DEFENSE = 6;
  
  /** Defense against Physical Killing attacks. */
  public static final int RESISTANT_PHYSICAL_DEFENSE = 
    PHYSICAL_DEFENSE + RESISTANT_DEFENSE;
  
  /** Defense against Energy Killing attacks. */
  public static final int RESISTANT_ENERGY_DEFENSE = 
    ENERGY_DEFENSE + RESISTANT_DEFENSE;

  /** Total number of implemented defenses. */
  public static final int TOTAL_DEFENSES = 8;

  /** Checks a potential defense for validity. 
   * @exception IllegalArgumentException on invalid or unimplemented defense.
   */
  public static final void checkDefense(int defense)
  {
    if(defense > TOTAL_DEFENSES || defense < 0)
      throw new IllegalArgumentException("Unknown defense number: " 
					 + defense);
  }
   
    public DefensePower(String name)
    {
        this.name = name;
    }

    public DefensePower(String name, Power p)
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
    for(int i=0; i<TOTAL_DEFENSES; ++i)
    {
      if(i < TOTAL_DEFENSES - RESISTANT_DEFENSE && 
	 defenses[i] == defenses[i + RESISTANT_DEFENSE])
      {
	// don't list redundant res/nonres defenses
      }
      else if(defenses[i] != 0)
      {
	if(count++ > 0) buf.append(", ");
	buf.append(defenses[i] + " pts ");
	buf.append(toString(i));
	if(hardened[i] != 0) buf.append(hardened[i] + "x hardened"); 
      }
    }
    return buf.toString();
  }

  /** Makes a deep copy of this power. */
  public Object clone()
  {
    DefensePower p = new DefensePower(name);
    p.copy(this);
    return p;
  } 

  /** Copies another Defense power into this one. */
  public void copy(DefensePower p)
  {
    super.copy(p);
    System.arraycopy(p.defenses, 0, defenses, 0, defenses.length);
    System.arraycopy(p.hardened, 0, hardened, 0, hardened.length);
  }   

  /** Returns word form of the various defense indices. */
  public static final String toString(int defense)
  {
    switch(defense)
    {
    case PHYSICAL_DEFENSE:
      return "Physical Defense";
    case ENERGY_DEFENSE:
      return "Energy Defense";
    case MENTAL_DEFENSE:
      return "Mental Defense";
    case FLASH_DEFENSE:
      return "Flash Defense";
    case POWER_DEFENSE:
      return "Power Defense";
    case NO_NORMAL_DEFENSE:
      return "No Normal Defense";
    case RESISTANT_PHYSICAL_DEFENSE:
      return "Resistant Physical Defense";
    case RESISTANT_ENERGY_DEFENSE:
      return "Resistant Energy Defense";
    default:
      throw new IllegalArgumentException("Unknown defense number: " + defense);
    }
  }

  public boolean equals(DefensePower p)
  {
    for(int i=0; i<TOTAL_DEFENSES; ++i)
    {
      if(p.defenses[i] != defenses[i]) return false;
      if(p.hardened[i] != hardened[i]) return false;
    }
    return true;
  }
  

}





