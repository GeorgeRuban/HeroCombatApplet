package hero.combat;
import hero.*;
import java.util.StringTokenizer;

/** HERO System skill levels as a character power. 
 * @author George Ruban gruban@geocities.com
 * @version 0.1 8/12/97 */
public class SkillLevels extends ParsedPower
{
  /** How many of these skill levels there are. */
  public int value;
  
  /** What actions these skill levels apply to.
   * Variants are:
   * <TABLE BORDER>
   * <TR><TH>Cost <TH>Type            <TH>Description
   * <TR><TD>10   <TD>Overall         <TD>All combat and skills
   * <TR><TD>8    <TD>Combat          <TD>All combat
   * <TR><TD>5    <TD>Hand-to-Hand    <TD>All unarmed combat
   * <TR><TD>5    <TD>Melee           <TD>All no-range weapon combat
   * <TR><TD>5    <TD>Ranged          <TD>All ranged combat
   * <TR><TD>5    <TD>DCV             <TD>DCV only, but against all combat
   * <TR><TD>3    <TD>Weapon          <TD>A specific tight weapon group
   * <TR><TD>2    <TD>OCV             <TD>OCV only with a specific weapon
   * </TABLE>
   */
  public int type;

  /** Levels with all combat and skills */
  public static final int OVERALL = 0;
  
  /** Levels with all combat */
  public static final int COMBAT = 1;
  
  /** Levels with all unarmed combat */
  public static final int HAND_TO_HAND = 2;
  
  /** Levels with all non-ranged weapon combat */
  public static final int MELEE = 3;

  /** Levels with all ranged weapon combat */
  public static final int RANGED = 4;

  /** Defense only levels in all combat */
  public static final int DCV = 5;

  /** Levels with a tight weapon group */
  public static final int WEAPON = 6;

  /** Offense-only levels with a specific weapon */
  public static final int OCV = 7;
  
  /** Text description of what these skill levels are with. */
  public String with;

  /** First word of the skill level type, for comparison. */
  private String firstWord;
  
  /** Returns true if these skill levels can be used with the input power.
   * Currently based on a brute type and string comparison. */
  public boolean apply(ActionPower a)
  {
    if(a == null) return false;
    if(with != null)
    {
      if(with.equalsIgnoreCase("Multipower"))
          return (a.multipowerSlot != 0); 
      if(firstWord == null)
          firstWord = new StringTokenizer(with).nextToken();
      return(a.toString().indexOf(firstWord) >= 0);
    }
    
    switch(type)
    {
    case OVERALL:
    case DCV:
    case COMBAT:
      return true;
    case HAND_TO_HAND: // needs to check for weapon or no weapon
    case MELEE:
        if(a instanceof AttackPower)
        {
            return (((AttackPower)a).range == 0);
        }
        else return true; // fix this? Dodge should be true...
    case RANGED:
        if(a instanceof AttackPower)
            return (((AttackPower)a).range > 0);
        return false;
    case WEAPON:
    case OCV:
      throw new InternalError("No w/ specified with type: " + type);
    default:
      throw new InternalError("Unknown type: " + type);
    }
  }

  /** Returns true if these skill levels can be used with the input action.
   * Currently based on a brute type and string comparison. */
  public boolean apply(Action a)
  {
    return apply(a.original);
  }

  /** Turns the enumerated levels type into the string. */
  public static String toString(int type)
  {
    switch(type)
    {
    case OVERALL: return "Overall";
    case COMBAT: return "Combat";
    case DCV: return "DCV";
    case HAND_TO_HAND: return "Hand to Hand";
    case MELEE: return "Melee";
    case RANGED: return "Ranged";
    case WEAPON: return ""; // maybe tight group?
    case OCV: return "OCV";
    default:
      throw new InternalError("Unknown type: " + type);
    }
  }
  
  /** Prints out parsed parts only. */
  public String shortForm()
  {
    StringBuffer buf = new StringBuffer();
    buf.append(value + " " + toString(type));
    if(!Character.isSpace(buf.charAt(buf.length()-1))) buf.append(' ');
    buf.append("levels");
    if(with != null) buf.append(" w/" + with);
    return buf.toString();
  }

  /** Makes a deep copy of this power. */
  public Object clone()
  {
    SkillLevels sl = new SkillLevels();
    sl.copy(this);
    return sl;
  }

  /** Copies another power into this one. */
  public void copy(SkillLevels sl)
  {
    super.copy(sl);
    value = sl.value;
    type = sl.type;
    with = sl.with;
    firstWord = sl.firstWord;
  }
}


