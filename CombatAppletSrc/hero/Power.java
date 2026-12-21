package hero;

/** Class containing a base power. Currently just contains
 * cost and text, not parsed much further... 
 * @author George Ruban gruban@geocities.com 6/3/97
 * @version 0.1 6/3/97
 * @version 0.2 6/17/97 implemented Cloneable for DeepCopy
 */
public class Power implements Cloneable
{
  /** Cost of the power in character points. */
  public int cost;

  /** Multipower slot qualifier. Can be '\0' if not a multipower
   * slot, 'u' if an ultra slot, or 'm' if a variable slot. */
  public char multipowerSlot;
  
  /** The unparsed text of the power. */
  public String text;

  /** Returns cost[TAB]text. */
  public String toString()
  {
    if(multipowerSlot != 0) 
      return cost + "" + multipowerSlot + "\t" + text;
    return cost + "\t" + text;
  }

  /** Makes a deep copy of this power. */
  public Object clone()
  {
    Power p = new Power();
    p.copy(this);
    return p;
  }

  /** Copies another power into this one. */
  public void copy(Power p)
  {
    cost = p.cost;
    multipowerSlot = p.multipowerSlot;
    text = p.text;
  }
}





