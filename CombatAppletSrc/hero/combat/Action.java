package hero.combat;
import hero.*;

/** Class representing a HERO System Combat Action. This can be
 * an Attack, Dodge, or Block, so far. 
 * @author George Ruban gruban@geocities.com 
 * @version 0.1 8/8/97 */
public class Action
{
  /** Name of the action. This is not always the same as the power name,
   * for example STR -> "Punch", "Haymaker" ... */
  public String name;
 
  /** Original power made from. For "phony" BIGGEST_ATTACK, etc.,
   * actions this is null. */
  public ActionPower original;

  /** Endurance cost for a single use of the action at full power. 
   * This is often the active cost of the power divided by 10. */
  public int enduranceCost;

  /** Add to DCV when using the action. This is typically 0. */
  public int DCV;

  /** Add to OCV when using the action. This is typically 0. */
  public int OCV;

  /** True for Martial attacks and other actions. These typically
  * give bonuses to OCV and DCV. */
  public boolean isMartial;
  
    /** Half-move preceding this action, null if none. */
  public Move halfMove;
    
  /** Spends a charge of the action. */
  public void spendCharge()
  {
    if(original != null && original.charges > 0) 
      original.charges--;
  }

  /** Returns number of charges left to the action, 
    * -1 if the power does not use charges. */
  public int chargesLeft()
  {
    if(original != null)
      return original.charges;
    else return -1;
  }  

  /** Basic constructor with no advantages. Default endurance cost 1.
   * Used for Dodge. */
  public Action(String name)
  {
    this(name, 1);
  }

  /** Basic constructor with no advantages. */
  public Action(String name, int enduranceCost)
  {
    this.name = name;
    this.enduranceCost = enduranceCost;
  }

    /** Adds a preceding half move before this action. 
     * Having an non-null halfMove costs -1 OCV. */
    public void setHalfMove(Move halfMove)
    {
        if(this.halfMove != null) ++OCV;
        if(halfMove != null) OCV --;
        this.halfMove = halfMove;
    }

    public void copy(Action orig)
    {
        name = orig.name;
        original = orig.original;
        enduranceCost = orig.enduranceCost;
        DCV = orig.DCV;
        OCV = orig.OCV;
        isMartial = orig.isMartial;
        halfMove = orig.halfMove;
    }

    /** Needed for comparison of actions done by Vector.indexOf(),
     *  used by HeroLister. */
    public boolean equals(Object o)
    {
        if(!(o instanceof Action)) return false;
        Action a = (Action) o;
        return name.equals(a.name)
            && enduranceCost == a.enduranceCost
            && DCV == a.DCV
            && (OCV + (halfMove != null ? 1 : 0) 
                == a.OCV + (a.halfMove != null ? 1 : 0))
            && isMartial == a.isMartial;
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
    StringBuffer buf = new StringBuffer();
    
    if(halfMove != null) buf.append(halfMove + ", and ");

    buf.append(name);
    
    if(isMartial || OCV != 0 || DCV != 0) // Martial Attack or Martial Dodge
    {
        buf.append('\t');
        if( OCV >= 0 ) buf.append('+');
        buf.append(OCV);
        buf.append('/');
        if( DCV >= 0 ) buf.append('+');
        buf.append(DCV);
    }
    
    if(chargesLeft() >= 0) 
        buf.append(", ").append(chargesLeft()).append(" charges");

    // negative endurance costs are "special"
    if(enduranceCost > 0 || (enduranceCost == 0 && chargesLeft() < 0)) 
    {
        buf.append(", ").append(enduranceCost).append(" END");
    }
    return buf.toString();
  }
}
