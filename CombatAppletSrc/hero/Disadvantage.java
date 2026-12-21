package hero;
/** Class containing a base disadvantage. Currently just contains
 * cost and text, not parsed much further... 
 * @author George Ruban gruban@geocities.com 6/3/97
 * @version 0.1 6/3/97
 */
public class Disadvantage
{
  /** Cost of the disadvantage in character points. */
  public int cost;
  
  /** The unparsed text of the disadvantage. */
  public String text;

  /** Returns cost[TAB]text. */
  public String toString()
  {
    return cost + "\t" + text;
  }
}
