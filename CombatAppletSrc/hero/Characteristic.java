package hero;
import java.util.StringTokenizer;

/** Class representing a HERO System Characteristic.
 * E.g. STR, SPD, etc. 
 * @author George Ruban gruban@geocities.com 6/1/97 */
public class Characteristic
{
  /** The characteristic 2-4 letter abbreviated name.
   * E.g. STR, STUN, ED. */
  public String name;

  /** The characteristic full, unabbreviated name.
   * E.g. Strength. */
  public String fullName;
  
  /** The characteristic's usual value for the character. 
   * These are only different for slash-split values,
   * as for Growth, characteristics through a focus, etc.
  * @see #boughtValue */
  public int value;

  /** The characteristic's bought value for the character.
   * These are only different for slash-split values,
   * as for Growth, characteristics through a focus, etc.
  * @see #value */
  public int boughtValue;
  
  /** The characteristic's cost in character points per 
   * characteristic point. */
  public float perPoint;

  /** The characteristic's total cost to the character. This is in
   * general ((value-10) * perPoint) rounded in favor of the
   * character. */
  public int cost;
  
  /** The characteristic's base value for 0 cost. For base
   * characteristics this is usually 10. For SPD this can be a decimal.
   */
  public float baseValue;

  /** Maximum value for a characteristic before it costs float. 
   * For superheroes without Normalthis defaults to Integer.MAX_VALUE.*/
  public int maximum;

  /** Reference to a character's STR for figured characteristics. */
  private Characteristic STR;
  /** Reference to a character's CON for figured characteristics. */
  private Characteristic CON;
  /** Reference to a character's DEX for figured characteristics. */
  private Characteristic DEX;
  /** Reference to a character's BODY for figured characteristics. */
  private Characteristic BODY;
  
  /** Private constructor. Fills in default values for base
   * characteristics. */
  private Characteristic(String name, String fullName, float perPoint)
  {
    this.name = name;
    this.fullName = fullName;
    this.perPoint = perPoint;
    value = boughtValue = 10;
    maximum = Integer.MAX_VALUE;
    cost = 0;
  }

  public void copyValues(Characteristic c)
  {
    value = c.value;
    boughtValue = c.boughtValue;
    cost = c.cost;
    maximum = c.maximum;
  }
 
  /** Calculates, does not set, the base value for figured stats. */
  public float calculateBase()
  {
    if(name.equals("PD"))
      return (float)Math.round((float)STR.boughtValue / 5F);
    if(name.equals("ED"))
      return (float)Math.round((float)CON.boughtValue / 5F);
    if(name.equals("SPD"))
      return 1.0F + (float)DEX.boughtValue / 10F;
    if(name.equals("REC"))
      return (float)Math.round((float)STR.boughtValue / 5F) + (float)Math.round((float)CON.boughtValue / 5F);
    if(name.equals("END"))
      return (float)CON.boughtValue * 2.0F;
    if(name.equals("STUN"))
      return (float)Math.round((float)STR.boughtValue / 2.0F) + (float)Math.round((float)CON.boughtValue / 2.0F) + (float)BODY.boughtValue;
    else
      return 10F;
  }

  /** Calculates, does not set, the cost of a stat. 
   * Calls calculateBase internally. Non-standard rounding - 
   * .5 exactly rounds DOWN, in hero's favor. */
  public int calculateCost()
  {
    float base = calculateBase();
    int calcCost = (int)Math.round(((double)((float)boughtValue - base) - 
				    0.01D) * (double)perPoint);
    if(boughtValue > maximum)
      calcCost += Math.round((float)(boughtValue - maximum) * perPoint);
    return calcCost;
  }

  /** Constructor for base characteristic. */
  public static Characteristic STR()
  {
    Characteristic ch = new Characteristic("STR", "Strength", 1.0f);
    return ch;
  }
  
  /** Constructor for base characteristic. */
  public static Characteristic DEX()
  {
    Characteristic ch = new Characteristic("DEX", "Dexterity", 3.0f);
    return ch;
  }
  
  /** Constructor for base characteristic. */
  public static Characteristic INT()
  {
    Characteristic ch = new Characteristic("INT", "Intelligence", 1.0f);
    return ch;
  }
  
  /** Constructor for base characteristic. */
  public static Characteristic EGO()
  {
    Characteristic ch = new Characteristic("EGO", "Ego", 2.0f);
    return ch;
  }
  
  /** Constructor for base characteristic. */
  public static Characteristic COM()
  {
    Characteristic ch = new Characteristic("COM", "Comeliness", 0.5F);
    return ch;
  }
  
  /** Constructor for base characteristic. */
  public static Characteristic BODY()
  {
    Characteristic ch = new Characteristic("BODY", "Body", 2.0F);
    return ch;
  }
  
  /** Constructor for base characteristic. */
  public static Characteristic CON()
  {
    Characteristic ch = new Characteristic("CON", "Constitution", 2.0F);
    return ch;
  }
  
  /** Constructor for base characteristic. */
  public static Characteristic PRE()
  {
    Characteristic ch = new Characteristic("PRE", "Presence", 1.0F);
    return ch;
  }
  
  /** Constructor for figured characteristic. */
  public static Characteristic PD(Characteristic STR)
  {
    if(!STR.name.equals("STR")) throw new
				  IllegalArgumentException(STR.name);
    Characteristic ch = new Characteristic("PD", "Physical Defense", 1.0f);
    ch.STR = STR;
    ch.value = ch.boughtValue = (int)ch.calculateBase();
    return ch;
  }

  /** Constructor for figured characteristic. */
  public static Characteristic ED(Characteristic CON)
  {
    if(!CON.name.equals("CON")) throw new
				  IllegalArgumentException(CON.name);
    Characteristic ch = new Characteristic("ED", "Energy Defense", 1.0f);
    ch.CON = CON;
    ch.value = ch.boughtValue = (int)ch.calculateBase();
    return ch;
  }
  
  /** Constructor for figured characteristic. */
  public static Characteristic SPD(Characteristic DEX)
  {
    if(!DEX.name.equals("DEX")) throw new
				  IllegalArgumentException(DEX.name);
    Characteristic ch = new Characteristic("SPD", "Speed", 10.0f);
    ch.DEX = DEX;
    ch.value = ch.boughtValue = (int)ch.calculateBase();
    return ch;
  }

  /** Constructor for figured characteristic. */
  public static Characteristic REC(Characteristic STR, Characteristic CON)
  {
    if(!STR.name.equals("STR")) throw new
				  IllegalArgumentException(STR.name);
    if(!CON.name.equals("CON")) throw new
				  IllegalArgumentException(CON.name);
    Characteristic ch = new Characteristic("REC", "Recovery", 2.0f);
    ch.CON = CON;
    ch.STR = STR;
    ch.value = ch.boughtValue = (int)ch.calculateBase();
    return ch;
  }

  /** Constructor for figured characteristic. */
  public static Characteristic END(Characteristic CON)
  {
    if(!CON.name.equals("CON")) throw new
				  IllegalArgumentException(CON.name);
    Characteristic ch = new Characteristic("END", "Endurance", 0.5f);
    ch.CON = CON;
    ch.value = ch.boughtValue = (int)ch.calculateBase();
    return ch;
  }

  /** Constructor for figured characteristic. */
  public static Characteristic STUN(Characteristic STR, Characteristic CON,
				    Characteristic BODY)
  {
    if(!STR.name.equals("STR")) throw new
				  IllegalArgumentException(STR.name);
    if(!CON.name.equals("CON")) throw new
				  IllegalArgumentException(CON.name);
    if(!BODY.name.equals("BODY")) throw new
				    IllegalArgumentException(BODY.name);
    Characteristic ch = new Characteristic("STUN", "Stun", 1.0f);
    ch.CON = CON;
    ch.STR = STR;
    ch.BODY = BODY;
    ch.value = ch.boughtValue = (int)ch.calculateBase();
    return ch;
  }

  /** Utility function to parse A/B separated text values. */
  public void setValue(String valueString)
  {
    StringTokenizer st = new 
      StringTokenizer(valueString, " \t\n\r,-:;/\\[]()*+<>");
    boughtValue = Integer.parseInt(st.nextToken());
    if(st.hasMoreTokens())
      value = Integer.parseInt(st.nextToken());
    else
      value = boughtValue;
  }

  /** Utility function to parse text costs. Errors to errorBuf. */
  public void setCost(String costString, StringBuffer errorBuf)
  {
    int i;
    for(i = costString.length(); 
	i > 0 && !Character.isDigit(costString.charAt(i - 1)); i--);
    if(i > 0)
      cost = Integer.parseInt(costString.substring(0, i));
    else
      cost = 0;
    int calcCost = calculateCost();
    if(cost != calcCost)
    {
      errorBuf.append(name).append(" cost ").append(costString);
      errorBuf.append(" should be ").append(calcCost).append('\n');
    }
  }
}
