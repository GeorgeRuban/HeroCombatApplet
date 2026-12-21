package hero;
import java.util.Vector;

/** Class representing a HERO / Champions system character. */
public class Hero
{
  /** Usually the superhero name. */
  public String name;

  /** Hero Secret identity, if any. */
  public String secretId;

  /** Person playing hero, or author who wrote up hero. */
  public String player;

  /** Author's email, if any. */
  public String email;

  /** Description, etc. */
  public String notes;

  /** Any perceived mathematical errors during parsing. */
  public String errors;
  
  /** Group affiliation - or just file gotten out of. */
  public String group;

  /** Author's disclaimer and copyright if any. */
  public String copyright;

  /** Original unparsed text writeup of the character. */
  public String text;

  /** How to parse the text, from hero.parser.AllParsers. */
  public int parser;

  public Characteristic STR;
  public Characteristic DEX;
  public Characteristic CON;
  public Characteristic BODY;
  public Characteristic INT;
  public Characteristic EGO;
  public Characteristic PRE;
  public Characteristic COM;

  public Characteristic PD;
  public Characteristic ED;
  public Characteristic SPD;
  public Characteristic REC;
  public Characteristic END;
  public Characteristic STUN;

  /** For easy treatment of all at once */
  public Characteristic characteristics[];

  public Vector powers;
  public Vector disadvantages;

  /** Total cost of characteristics. */
  public int characteristicsCost;
  /** Total cost of powers. */
  public int powersCost;
  /** Total cost of disadvantages. */
  public int disadvantagesCost;

  /** Total cost of character in character points. */
  public int cost;

  /** Creates a 0 point character. */
  public Hero()
  {
    characteristics = new Characteristic[14];

    characteristics[0] = STR = Characteristic.STR();
    characteristics[1] = DEX = Characteristic.DEX();
    characteristics[2] = CON = Characteristic.CON();
    characteristics[3] = BODY = Characteristic.BODY();
    characteristics[4] = INT = Characteristic.INT();
    characteristics[5] = EGO = Characteristic.EGO();
    characteristics[6] = PRE = Characteristic.PRE();
    characteristics[7] = COM = Characteristic.COM();

    characteristics[8] = PD = Characteristic.PD(STR);
    characteristics[9] = ED = Characteristic.ED(CON);
    characteristics[10] = SPD = Characteristic.SPD(DEX);
    characteristics[11] = REC = Characteristic.REC(STR, CON);
    characteristics[12] = END = Characteristic.END(CON);
    characteristics[13] = STUN = Characteristic.STUN(STR, CON, BODY);

    powers = new Vector();
    disadvantages = new Vector();
    calculateCost(); // should be 0
    name = "No Name";
    group = "No Group";
  }

  /** Returns and sets total characteristics cost. */
  public int calculateCharacteristicsCost()
  {
    characteristicsCost = 0;
    for(int i=0; i<characteristics.length; ++i)
    {
      characteristicsCost += characteristics[i].cost;
    }
    return characteristicsCost;
  }

  /** Returns and sets total powers cost. */
  public int calculatePowersCost()
  {
    powersCost = 0;
    for(int i=0; i<powers.size(); ++i)
    {
      powersCost += ((Power)powers.elementAt(i)).cost;
    }
    return powersCost;
  }

  /** Returns and sets total cost of the character. */
  public int calculateCost()
  {
    calculateDisadvantagesCost();
    cost = calculatePowersCost() + calculateCharacteristicsCost();
    return cost;
  }

  /** Returns and sets total disadvantages cost. */
  public int calculateDisadvantagesCost()
  {
    disadvantagesCost = 0;
    for(int i=0; i<disadvantages.size(); ++i)
    {
      disadvantagesCost += ((Disadvantage)disadvantages.elementAt(i)).cost;
    }
    return disadvantagesCost;
  }
  
  /** Prints in line-separated format. */
  public String toString()
  {
    StringBuffer buf = new StringBuffer();
    
    buf.append("Name: " + name + "\n");
    buf.append("Secret Identity: " + secretId + "\n");
    buf.append("Player: " + player + "\n");
    buf.append("Email: " + email + "\n");
    buf.append("Group: " + group + "\n");
    buf.append("Characteristics:\n");
    for(int i = 0; i< characteristics.length; ++i)
    {
      Characteristic c = characteristics[i];
      if(c.value == c.boughtValue) 
	buf.append(c.value);
      else 
	buf.append(c.boughtValue).append("/").append(c.value);
      buf.append("\t").append(c.name).append("\t").append(c.cost).append("\n");
    }
    buf.append("Total Characteristics Cost:\t").append(
	       calculateCharacteristicsCost()).append("\n");

    buf.append("Powers:\n");
    for(int i=0; i<powers.size(); ++i)
    {
      buf.append(powers.elementAt(i)).append("\n");
    }
    buf.append("Total Powers Cost:\t").append(calculatePowersCost()).append("\n");
    
    buf.append("Disadvantages:\n");
    for(int i=0; i<disadvantages.size(); ++i)
    {
      buf.append(disadvantages.elementAt(i)).append("\n");
    }
    buf.append("Total Disadvantages Cost:\t").append(
	       calculateDisadvantagesCost()).append("\n");

    buf.append("Total Character Cost:\t").append(calculateCost()).append("\n");

    if(notes != null) buf.append("Notes:\n").append(notes);
    if(errors != null) buf.append("Errors:\n").append(errors);
    if(copyright != null) buf.append("Copyright:\n").append(copyright);
    return buf.toString();
  }
  
  /** Makes this Hero into a deep copy of the input one. */
  public void copy(Hero orig)
  {
    name = orig.name;
    player = orig.player;
    notes = orig.notes;
    errors = orig.errors;
    parser = orig.parser;
    text = orig.text;
    copyright = orig.copyright;
    group = orig.group;

    for(int i = 0; i< characteristics.length; ++i)
    {
      characteristics[i].copyValues(orig.characteristics[i]);
    }
    
    powers = new Vector(orig.powers.size());
    for(int i=0; i<orig.powers.size(); ++i)
      powers.addElement(((Power)orig.powers.elementAt(i)).clone());

    disadvantages = new Vector(orig.disadvantages.size());
    for(int i=0; i<orig.disadvantages.size(); ++i)
      disadvantages.addElement(orig.disadvantages.elementAt(i));
    
    characteristicsCost = orig.characteristicsCost;
    powersCost = orig.powersCost;
    disadvantagesCost = orig.disadvantagesCost;
    cost = orig.cost;
  }
}



