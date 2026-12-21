package hero.combat;
import hero.*;
/** Class representing a Power that has been more parsed than most.
 * In other words, some power-common features, such as name, END cost,
 * and such have been determined. 
 * @author George Ruban gruban@geocities.com
 * @version 0.5 8/12/97 
 */
public class ParsedPower extends Power
{
  /** The power name. */
  public String name;
  
  /** How much END it takes to use the power for one phase. If a
   * power uses charges and not END, this is set to 0, not -1, as some
   * powers use both charges and endurance. */
  public int enduranceCost;

  /** How many charges a power has remaining. If the power does not
   * use charges, this is set to -1 (the default). */ 
  public int charges = -1;

  /** Prints out parsed parts only. */
  public String shortForm()
  {
    StringBuffer buf = new StringBuffer();
    
    buf.append(name);
    if(charges >= 0) buf.append(", " + charges + " charges");
    if(charges < 0 || enduranceCost != 0) 
      buf.append(", " + enduranceCost + " END");

    return buf.toString();
  }

  /** Prints out parsed parts plus original text on next line in braces. */
  public String toString()
  {
    StringBuffer buf = new StringBuffer();
    
    buf.append(cost);
    if(multipowerSlot != 0) buf.append(multipowerSlot);
    buf.append('\t');
    buf.append(shortForm());
    // leave the original text as a sidebar
    buf.append("\n\t{" + text + "}");
    return buf.toString();
  }

  /** Makes a deep copy of this power. */
  public Object clone()
  {
    ParsedPower p = new ParsedPower();
    p.copy(this);
    return p;
  }

  /** Copies another power into this one. */
  public void copy(ParsedPower p)
  {
    super.copy(p);
    name = p.name;
    enduranceCost = p.enduranceCost;
    charges = p.charges;
  }
}
