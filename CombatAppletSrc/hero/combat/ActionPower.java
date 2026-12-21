package hero.combat;
import hero.*;
/** Class representing an action power. So far this is AttackPower,
 * and Dodge.
 * @see Action
 * @see AttackPower
 * @author George Ruban gruban@geocities.com
 * @version 0.1 6/9/97 
 * @version 0.2 8/11/97 */
public class ActionPower extends ParsedPower
{
  /** Add to DCV when using the action. This is typically 0. */
  public int DCV;

  /** Add to OCV when using the action. This is typically 0. */
  public int OCV;

  /** True for Martial attacks and other actions. These typically
   * give bonuses to OCV and DCV. */
  public boolean isMartial;

  /** Returns the most obvious action implied by the power. */
  public Action getAction()
  {
    Action a = new Action(name, enduranceCost);
    a.original = this;
    a.isMartial = isMartial;
    a.OCV = OCV;
    a.DCV = DCV;
    return a;
  }
  
  /** Prints out parsed parts only. */
  public String shortForm()
  {
    return getAction().toString();
  }

  /** Makes a deep copy of this power. */
  public Object clone()
  {
    ActionPower p = new ActionPower();
    p.copy(this);
    return p;
  }

  /** Copies another power into this one. */
  public void copy(ActionPower p)
  {
    super.copy(p);
    OCV = p.OCV;
    DCV = p.DCV;
    isMartial = p.isMartial;
  } 

  /** Default endurance cost of an action is 1. */
  public ActionPower()
  {
    enduranceCost = 1;
  }
}







