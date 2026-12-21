package hero.combat;

import hero.*;
import java.io.*;   // for input stream stuff
import java.util.*; // for Vector stuff

/** Class to parse heroes from text.  This class is filled
 * with messy text parsing, but at least it should be restricted to
 * here.
 * @author George Ruban gruban@geocities.com 7/30/97
 * @version 0.1 7/30/97 broke out from SamBell class
 */
public abstract class PowersParser
{ 

  /** Looks for skill levels. This includes the Surbrook
    * CSL: +3 wi HTH
    */
  public static SkillLevels parseSkillLevels(Power p)
  {
    int l = p.text.indexOf("CSL"); // index of "levels" phrase
    
    if(l < 0) l = stristr(p.text, "level");
    if(l < 0 && 
       p.text.charAt(0) != '+' && !Character.isDigit(p.text.charAt(0)))
        return null;
    int w = p.text.indexOf("w/");
    if(w < 0) w = stristr(p.text, "with ");
    if(w < 0 && l < 0) return null;
    try
    {
      SkillLevels sl = new SkillLevels();
      StringTokenizer tok = new StringTokenizer(p.text);
      String val = tok.nextToken();
      if(val.startsWith("CSL:")) val = tok.nextToken();
      // Accept the "Overall level" case
      int type = parseSkillLevelsType(val);
      if(type >= 0)
      {
          sl.type = type;
          sl.value = 1;
      }
      else
      {
          if(val.charAt(0) == '+') val = val.substring(1);
          sl.value = Integer.parseInt(val);
          StringBuffer typeBuf = new StringBuffer();
          while(true)
          {
              String next = tok.nextToken().toLowerCase();
              if(next.startsWith("level")) break;
              if(next.startsWith("w/")) break;
              if(next.equals("with")) break;
              if(next.equals("wi")) break;
              if(!next.equals("skill"))
              {
                  if(typeBuf.length() > 0) typeBuf.append(' ');
                  typeBuf.append(next);
              }
          }
          sl.type = parseSkillLevelsType(typeBuf.toString());
          if(sl.type == SkillLevels.OCV) 
          {
              // deal with the case: 13	10 Block OCV levels, OIF
              if(typeBuf.length() > 3)
              {
                  int start = p.text.indexOf(' ') + 1;
                  int stop = stristr(p.text, "OCV");
                  sl.with = p.text.substring(start, stop).trim();
              }
          }
          else if(sl.type < 0)
          {
              // deal with the case: 25	5 multipower levels
              int start = p.text.indexOf(' ') + 1;
              sl.with = p.text.substring(start, l).trim();
              sl.type = SkillLevels.WEAPON;
          }
      }
      
      
      if(w < 0)
      {
          if(sl.with == null && 
             (sl.type == SkillLevels.WEAPON || sl.type == SkillLevels.OCV))
              return null;
      }
      else
      {
          // find the words starting after "with " or "w/"
          int i;
          for(i=w+1; Character.isLetter(p.text.charAt(i)); ++i);
          String with = p.text.substring(i + 1).trim();
          
          type = parseSkillLevelsType(with);
          if(type == SkillLevels.OCV)
          {
              sl.type = type;
              // cut out the OCV part out of the with/
              String withLc = with.toLowerCase();
              i = withLc.indexOf("ocv");
              if(i+3 == with.length())
                  sl.with = with.substring(0, i).trim();
              else
                  sl.with = with.substring(0, i) + 
                      with.substring(i+3).trim();
          }
          else if(type <0)
          {
              // if(sl.type != SkillLevels.OCV && sl.type != SkillLevels.DCV)
              //     sl.type = SkillLevels.WEAPON;
              sl.with = with;
          }
          else sl.type = type;
      }
      sl.copy(p);
      return sl;
    }
    catch(RuntimeException e)
    {
      return null;
    }
  }
  

    /** Parses a Skill Levels type specification, returns SkillLevels.CONSTANT,
     * or -1 on error. */
    public static int parseSkillLevelsType(String type)
    {
        type = type.toLowerCase();
        if(type.length() == 0) return SkillLevels.WEAPON;
        else if(type.equals("overall")) return SkillLevels.OVERALL;
        else if(type.equals("combat")) return SkillLevels.COMBAT;
        else if(type.startsWith("all combat")) return SkillLevels.COMBAT;
        else if(type.startsWith("hand to hand")) return SkillLevels.HAND_TO_HAND;
        else if(type.startsWith("hand-to-hand")) return SkillLevels.HAND_TO_HAND;
        else if(type.startsWith("hth")) return SkillLevels.HAND_TO_HAND;
        else if(type.startsWith("h-t-h")) return SkillLevels.HAND_TO_HAND;
        else if(type.endsWith("dcv")) return SkillLevels.DCV;
        else if(type.equals("csl")) return SkillLevels.WEAPON;
        else if(type.indexOf("ocv") >= 0) return SkillLevels.OCV;
        return -1;
    }
    


  /** Looks for Sam Bell's Martial Art format.
   * E.g.<PRE>
   * Defensive Strike +1 OCV +3 DCV  Strike, 8d6
   * Martial Strike   +0     +2      Strike, 10d6
   * Killing Strike   -2 / +0 Killing Strike 4DC = 3d6+1
   * </PRE> */
  public static ActionPower parseMartialArt(Power p, AttackPower strength)
  {
    if(!Character.isLetter(p.text.charAt(0))) return null;
    StringTokenizer tok = new StringTokenizer(p.text);
    AttackPower ma = new AttackPower(null);
    ma.isMartial = true;
    try
    {
      ma.name = tok.nextToken();
      if(ma.name.equalsIgnoreCase("Multipower")) return null;
      
      String ocv = tok.nextToken();
      char c = ocv.charAt(0);
      // 2-word name?
      if(c != '+' && c != '-' && !Character.isDigit(c))
      {
          ma.name += ' ' + ocv;
          ocv = tok.nextToken();
      }
      // can't parse '+' number
      if(ocv.startsWith("(")) ocv = ocv.substring(1);
      if(ocv.endsWith(",")) ocv = ocv.substring(0, ocv.length()-1);
      if(ocv.charAt(0) == '+') ocv = ocv.substring(1);
      if(ocv.equals("-")) ma.OCV = 0;
      else ma.OCV = Integer.parseInt(ocv);

      String dcv = tok.nextToken(" \t/");
      if(dcv.equalsIgnoreCase("OCV")) 
          dcv = tok.nextToken();

      if(dcv.endsWith(",") || dcv.endsWith(")"))
         dcv = dcv.substring(0, dcv.length()-1);
      if(dcv.charAt(0) == '+') dcv = dcv.substring(1);
      StringBuffer rest = new StringBuffer();
      try
      {
          if(dcv.equals("-")) ma.DCV = 0;
          else ma.DCV = Integer.parseInt(dcv);
      }
      catch(NumberFormatException e)
      {
          // OCV optional with dodge
          if(stristr(ma.name, "Dodge") >= 0)
          {
              ma.DCV = ma.OCV;
              ma.OCV = 0;
              rest.append(dcv + ' ');
          }
          else throw e;
      }
      while(tok.hasMoreTokens()) rest.append(tok.nextToken(" \t\n") + ' ');

      ma.copy(p); // copy cost, text, etc.

      try
      {
          ma.damageClass = parseDice(rest.toString());
          
          if(stristr(rest.toString(), "NND") >= 0)
          {
              ma.defense = DefensePower.NO_NORMAL_DEFENSE;
              ma.isStunOnly = true; // default
          }
          else if(stristr(rest.toString(), "Killing") >= 0 ||
                  stristr(rest.toString(), "HKA") >= 0)
          {
              int dice = (int) ma.damageClass;
              float remainder = ma.damageClass - dice;
              ma.damageClass = 3 * dice;
              if(remainder >= 0.5) ma.damageClass += 2;
              else if(remainder >= 0.3) ma.damageClass += 1;
              ma.defense = DefensePower.RESISTANT_PHYSICAL_DEFENSE;
              ma.isKilling = true;
          }
          
          // sometimes just the STR add is given, not full damage
          if(ma.damageClass <= 4 &&
             rest.toString().indexOf('+') >= 0
             && rest.toString().indexOf('+') <
             rest.toString().toLowerCase().indexOf("d6"))
          {
              ma.damageClass += strength.damageClass;
          }
          ma.enduranceCost = strength.enduranceCost;
      }
      catch(IllegalArgumentException noDice)
      {
          // parse out unimplemented maneuvers
          if(stristr(rest.toString(), "grab") >= 0 ||
             stristr(rest.toString(), "hold") >= 0 ||
             stristr(rest.toString(), "disarm") >= 0 ||
             stristr(rest.toString(), "escape") >= 0 ||
             stristr(rest.toString(), "block") >= 0  ||
             stristr(ma.name, "block") >= 0)
              return null;
          if(stristr(rest.toString(), "STR") >= 0)
          {
              ma.enduranceCost = strength.enduranceCost;
              ma.damageClass = strength.damageClass;
          }
          else
          {
              ActionPower ap = new ActionPower();
              ap.copy(ma);
              return ap;
          }
      }
      return ma;
    }
    catch(RuntimeException e) // illegal arguments and nosuchelements
    {
      return null;
    }
  }

  /** Parses a KillingAttack from a Power. Looks for
   * HKA or RKA, and there must also be some Nd6 damage specs.
   * Everything else is optional. On failure, returns null. 
   * Decides if the attack is Energy or not based on the name, since
   * Sam didn't do us the kindness of specifying Energy Killing Attacks.
   */
  public static AttackPower parseKillingAttack(Power p)
  {
      boolean HKA = false;
      int nameIndex = stristr(p.text, "HKA");
      if(nameIndex < 0) nameIndex = stristr(p.text, "RKA");
      else HKA = true;
      if(nameIndex < 0) nameIndex = p.text.indexOf("EKA");
      if(nameIndex < 0) return null;

    AttackPower ka = new AttackPower(HKA ? "Hand to Hand Killing Attack"
                                     : "Killing Attack");
    ka.isKilling = true;
    if(!HKA) ka.range = -1; // set a marker
    try
    {
      parseAttackPower(ka, p);
    }
    catch(IllegalArgumentException noDiceFound)
    {
      return null;
    }
        
    // EKA's are Energy Killing Attacks
    if(p.text.startsWith("EKA", nameIndex))
    {
      ka.defense = DefensePower.RESISTANT_ENERGY_DEFENSE;
    }
    else
    {
        // Sam didn't do us the kindness of specifying Energy Killing Attacks
        String name = parseName(ka.text);
        if(name != null)
        {
            name = name.toUpperCase();
            if(name.indexOf("ENERGY") >= 0 || name.indexOf("HEAT") >= 0 ||
               name.indexOf("LIGHT") >= 0 || name.indexOf("ASER") >= 0  ||
               name.indexOf("ELECTR") >= 0 || name.indexOf("VISION") >= 0 )
                ka.defense = DefensePower.RESISTANT_ENERGY_DEFENSE;
        } 
    }

    if(ka.range == -1)
        ka.range = (int)(ka.damageClass * 5); // otherwise it has no range    
    if(ka.defense <= DefensePower.ENERGY_DEFENSE)
      ka.defense += DefensePower.RESISTANT_DEFENSE;

    return ka;
  }
  

  /** Parses an EnergyBlast from a Power. Looks for
   * any of the words: <UL>
   * <LI>"EB"
   * <LI>"Energy Blast"
   * <LI>"NND"
   * <LI>"AVLD"
   * </UL> and there must also be some Nd6 damage specs.
   * Everything else is optional.
   * On failure, returns null. */
  public static AttackPower parseEnergyBlast(Power p)
  {
    int nameIndex = stristr(p.text, "EB");

    // pull out those 'eb's that are parts of other words
    if(nameIndex >= 0)
    {
      if(nameIndex > 0 && !Character.isSpace(p.text.charAt(nameIndex-1))
	 && p.text.charAt(nameIndex-1) != '6' ) // from 2d6EB
	nameIndex = -1;
      else if(nameIndex + 2 < p.text.length() &&
	      Character.isLetter(p.text.charAt(nameIndex+2)) &&
	      p.text.charAt(nameIndex+2) != 'v')
	nameIndex = -1;
    }
    if(nameIndex < 0) nameIndex = stristr(p.text, "Energy Blast");
    if(nameIndex < 0) nameIndex = stristr(p.text, "NND");
    if(nameIndex < 0) nameIndex = stristr(p.text, "AVLD");
    if(nameIndex < 0) return null; // no energy blast
    AttackPower eb = new AttackPower("Energy Blast");
    eb.defense = DefensePower.ENERGY_DEFENSE;
    eb.range = -1; // set up flag for later checking
    try
    {
      parseAttackPower(eb, p);
    }
    catch(IllegalArgumentException noDiceFound)
    {
      // System.out.println(p +"\n" + noDiceFound);
      return null;
    }

    if(eb.range == -1) eb.range = (int)(eb.damageClass * 5);
    return eb;
  }

  /** Parses a Telekinesis from a Power. Looks for
   * any of the words: <UL>
   * <LI>"TK"
   * <LI>"Telekinesis"
   * </UL> and there must also be a STR spec.
   * Everything else is optional.
   * On failure, returns null. */
  public static AttackPower parseTelekinesis(Power p)
  {
    int nameIndex = stristr(p.text, "TK");

    // pull out those 'tk's that are parts of other words
    if(nameIndex >= 0)
    {
      if(nameIndex > 0 && !Character.isSpace(p.text.charAt(nameIndex-1))) // from 2d6EB
	nameIndex = -1;
      else if(nameIndex + 2 < p.text.length() &&
	      Character.isLetter(p.text.charAt(nameIndex+2)))
	nameIndex = -1;
    }
    if(nameIndex < 0) nameIndex = stristr(p.text, "Telekinesis");
    if(nameIndex < 0) return null; // no Telekinesis

    int strIndex = stristr(p.text, "STR");
    if(strIndex < 0) return null;
    int str = 0;
    try
      {
	str = Integer.parseInt(p.text.substring(0, strIndex).trim());
      }
    catch(NumberFormatException e)
      {
	return null;
      }
    int ap = (int) (str * 1.5); // 15 active points / 10 strength
    AttackPower tk = new AttackPower("Telekinesis");
    tk.copy(p);
    tk.damageClass = str / 5.0f;
    tk.range = ap * 5; // doesn't parse range!
    tk.charges = parseCharges(tk.text);
    tk.enduranceCost = 
      parseEnduranceCost(p.text, (tk.charges >= 0) ? 0 : (ap+4) / 10 );
    return tk;
  }

  /** Parses a HandAtttack from a Power. Looks for
   * the words: <UL>
   * <LI>"HA"
   * <LI>"Hand Attack"
   * </UL> and there must also be some Nd6 damage specs.
   * Everything else is optional.
   * On failure, returns null. 
   * @param strength needed to add in STR for damage.
   */
  public static AttackPower parseHandAttack(Power p, AttackPower strength)
  {
    int nameIndex = p.text.indexOf("HA");
    if(nameIndex >= 0)
    {
      if(nameIndex > 0 && p.text.charAt(nameIndex-1) != '6' 
	 && !Character.isSpace(p.text.charAt(nameIndex-1)))
	nameIndex = -1;
      else if(nameIndex + 2 < p.text.length() &&
	      Character.isLetter(p.text.charAt(nameIndex+2)) &&
	      p.text.charAt(nameIndex+2) != 'v')
	nameIndex = -1;
    }
    if(nameIndex < 0) nameIndex = stristr(p.text, "Hand Attack");
    if(nameIndex < 0) return null; // no energy blast
    AttackPower ha = new AttackPower("Hand Attack");
    try
    {
      parseAttackPower(ha, p);
    }
    catch(IllegalArgumentException noDiceFound)
    {
      // System.out.println(p +"\n" + noDiceFound);
      return null;
    }
    ha.damageClass += strength.damageClass;
    ha.enduranceCost = Math.round(ha.enduranceCost*3/5.0f) + 
      strength.enduranceCost;
    
    return ha;
  }

  /** Parses a 1/2 End Str or 0 End Str type power. 
  * @param strength - the hero's original strength, can get modified
  * @return null on failure, modified strength on success. */
  public static AttackPower parseStrength(Power p, AttackPower strength)
  {
    // check for Endurance not first and before STR
    int endIndex = stristr(p.text, "END");
    if(endIndex < 1 || endIndex > 5) return null;
    int strIndex = stristr(p.text, "STR");
    if(strIndex < endIndex) return null;
    int end = parseEnduranceCost(p.text, strength.enduranceCost);
    if(end == strength.enduranceCost) return null;
    strength.enduranceCost = end;
    strength.copy(p);
    return strength;
  }

  /** Parses an Ego Blast or Mental Attack Power from a Power. 
   * On failure, returns null. */
  public static AttackPower parseEgoBlast(Power p)
  {
    int nameIndex = stristr(p.text, "Ego Blast");
    if(nameIndex < 0) nameIndex = stristr(p.text, "Ego Attack");

    // other names not used by Sam Bell
    // if(nameIndex < 0) nameIndex = stristr(p.text, "Mental Attack");
    // if(nameIndex < 0) nameIndex = stristr(p.text, "Mental Blast");

    if(nameIndex < 0) return null; // no ego blast name found
    AttackPower eb = new AttackPower("Ego Blast");
    eb.defense = DefensePower.MENTAL_DEFENSE;
    eb.target = Attack.TARGET_ECV;
    eb.isStunOnly = true; // default
    eb.range = Integer.MAX_VALUE;
    eb.noRangeMod = true;
    try
    {
      parseAttackPower(eb, p);
    }
    catch(IllegalArgumentException noDiceFound)
    {
      return null;
    }
    return eb;
  }

    /** Parses a movement power from power. Running, flight, swinging,
     * gliding, leap... Swimming not implemented.
     * On failure, returns null. */
  public static MovementPower parseMovementPower(Power p, CombatHero h)
  {
      MovementPower mp = null;
      int base = 0;
      int nameIndex;
      int power = 0; // unusual movement power? local flag
      int LEAP = 1;
      int GLIDE = 2;

      if((nameIndex = stristr(p.text, "Leap")) >= 0)
      {
          mp = new MovementPower("Superleap");
          base = (h.STR.value + 3) / 5;
          power = LEAP;
      }
      else if((nameIndex = stristr(p.text, "Run")) >= 0)
      {
          mp = new MovementPower("Run");
          base = 6; // base human run
      }
      else if((nameIndex = stristr(p.text, "Flight")) >= 0
              || (nameIndex = stristr(p.text, "Fly")) >= 0)
      {
          mp = new MovementPower("Flight");
      }
      else if((nameIndex = stristr(p.text, "Swinging")) >= 0)
      {
          mp = new MovementPower("Swinging");
      }
      else if((nameIndex = stristr(p.text, "Gliding")) >= 0)
      {
          mp = new MovementPower("Gliding");
          power = GLIDE;
      }
      else if((nameIndex = stristr(p.text, "Teleport")) >= 0
              || (nameIndex = stristr(p.text, "T-Port")) >= 0)
      {
          mp = new MovementPower("Teleport");
      }
      else return null; // no movement power name found
      mp.copy(p);
      try
      {
          mp.distance = parseInches(p.text, base);
          mp.charges = parseCharges(p.text);
          // default End (distance / 5"), rounded
          int defEnd = (mp.distance+2) / 5;
          // Superleap costs STR end cost for the STR part of the leap
          if(power == LEAP) defEnd = (mp.distance - base + 2) / 5;
          // if there are charges, or the power is gliding, default to 0 end
          if(power == GLIDE || mp.charges >= 0) defEnd = 0;
          mp.enduranceCost = parseEnduranceCost(p.text, defEnd);
          if(power == LEAP)
              mp.enduranceCost += h.strength.enduranceCost;
      }
      catch(IllegalArgumentException parsingProblem)
      {
          // throw parsingProblem;
          return null;
      }
      return mp;
  }

  /** Parse a power known to be an AttackPower into an AttackPower. 
   * @exception IllegalArgumentException if damage dice are not found. */
  public static void parseAttackPower(AttackPower ap, Power p)
    throws IllegalArgumentException
  {
    ap.copy(p);
    ap.damageClass = parseDice(p.text);

    // killing attacks are 1d6 per 3 DC's
    if(ap.isKilling)
    {
      int dice = (int) ap.damageClass;
      float remainder = ap.damageClass - dice;
      ap.damageClass = 3 * dice;
      if(remainder >= 0.5) ap.damageClass += 2;
      else if(remainder >= 0.3) ap.damageClass += 1;
    }
    
    // look for EB's versus Physical Defense
    if(stristr(p.text, "vs PD") >= 0 || stristr(p.text, "v PD") >= 0 ||
       stristr(p.text, "Phys") >= 0)
      ap.defense = DefensePower.PHYSICAL_DEFENSE;
    // look for EB's versus No Normal Defense
    else if(stristr(p.text, "NND") >= 0)
    {
      ap.defense = DefensePower.NO_NORMAL_DEFENSE;
      ap.isStunOnly = true; // default
    } 
    else if(stristr(p.text, "AVLD") >= 0)
    {
      if(stristr(p.text, "Mental Def") >= 0) 
	ap.defense = DefensePower.MENTAL_DEFENSE;
      else if(stristr(p.text, "Flash Def") >= 0) 
	ap.defense = DefensePower.FLASH_DEFENSE;
      else if(stristr(p.text, "Power Def") >= 0) 
	ap.defense = DefensePower.POWER_DEFENSE;
      ap.isStunOnly = true; // default
    }
    
    if(ap.isStunOnly)
    {
      if(stristr(p.text, "Does Body") >= 0) 
      {
          ap.isStunOnly = false;
      }
    }
    
    if((stristr(p.text, "No KB") >= 0)
       || (stristr(p.text, "No Knockback") >= 0))
        ap.noKnockback = true;

    int noRangeStart, noRangeStop = 0;
    if((noRangeStart = stristr(p.text, "No Range")) >= 0)
        noRangeStop = noRangeStart + "No Range".length();
    else if((noRangeStart = stristr(p.text, "No Rng")) >= 0)
        noRangeStop = noRangeStart + "No Rng".length();
    else if((noRangeStart = stristr(p.text, "0 Rng")) >= 0)
        noRangeStop = noRangeStart + "0 Rng".length();
    if(noRangeStop > 0)
    {
        if(noRangeStop + 3 > p.text.length())
            ap.range = 0;
        else
        {
            String mod = p.text.substring(noRangeStop).toLowerCase().trim();
            if(mod.startsWith("mod") || mod.startsWith("pen"))
                ap.noRangeMod = true;
            else
                ap.range = 0;
        }
    }

    ap.charges = parseCharges(p.text);
    // if there are charges, default to 0 end
    // otherwise to (damageClass * 5 [=active points] ) / 10
    ap.enduranceCost = 
      parseEnduranceCost(p.text, (ap.charges >= 0) ? 0 
			 : (int) ((ap.damageClass + .499) / 2.0) );
  }
  


  /** Pulls known powers, such as EnergyBlast, out of the powers
   * vector. */
  public static void identifyPowers(CombatHero hero)
  {
    hero.calculateStrength();
    hero.parsedPowers = new Vector(hero.powers.size());
    hero.origPowers = new Vector(hero.powers.size());
    // if not specified, run is 6", swim is 2".
    MovementPower run = null, swim = null;
		//System.out.println(hero.name + " " + hero.powers);
    for(int i=0; i<hero.powers.size(); ++i)
    {
      Power p = (Power) hero.powers.elementAt(i);
      try {
              //System.out.println("Parsing " + p);
      ParsedPower pp = (ParsedPower) parseMartialArt(p, hero.strength);
      if(pp == null) pp = (ParsedPower) parseMovementPower(p, hero);
      if(pp == null) pp = (ParsedPower) parseEnergyBlast(p);
      if(pp == null) pp = (ParsedPower) parseKillingAttack(p);
      if(pp == null) pp = (ParsedPower) parseEgoBlast(p);
      if(pp == null) pp = (ParsedPower) parseArmor(p);
      if(pp == null) pp = (ParsedPower) parseDamageResistance(p, hero);
      if(pp == null) pp = (ParsedPower) parseDefensePower(p);
      if(pp == null) pp = (ParsedPower) parseDamageReduction(p);
      if(pp == null) pp = (ParsedPower) parseSkillLevels(p);
      if(pp == null) pp = (ParsedPower) parseHandAttack(p, hero.strength);
      if(pp == null) pp = (ParsedPower) parseStrength(p, hero.strength);
      if(pp == null) pp = (ParsedPower) parseTelekinesis(p);

		//System.out.println("Parsed as " + pp);

      // if parsed, replace in the powers vector
      if(pp != null){
          // look for "name", from the end of the string
          String name = parseName(p.text);
          if(name != null){
              // Martial powers often have an interesting name of their own
              if(pp.name != null 
                 && pp instanceof ActionPower 
                 && (pp instanceof MovementPower 
                     ||((ActionPower)pp).isMartial))
                  pp.name += ": " + name;
              else
                  pp.name = name;
          }
          hero.parsedPowers.addElement(pp);
          hero.origPowers.addElement(pp);
  	  if(pp instanceof MovementPower)
          {
            if(pp.name.toLowerCase().indexOf("run") >= 0)
		run = (MovementPower) pp;
            else if(pp.name.toLowerCase().indexOf("swim") >= 0)
		swim = (MovementPower) pp;
         }
      }


      }
      catch(RuntimeException e)
      {
          System.err.println(p);
          throw e;
      }
    } // end for(i<hero.powers.size())
    if(run == null) {
	run = new MovementPower("run", 6);// default
   	hero.parsedPowers.addElement(run);
   	hero.origPowers.addElement(run);
    } 

    if(swim == null) {
	swim = new MovementPower("swim", 2);// default
   	hero.parsedPowers.addElement(swim);
   	hero.origPowers.addElement(swim);
    } 
  }

  /** Parses endurance cost of a power. Accepts 1/2 End Cost [5], [1 end],
   * 1/2 end (4), [total end=70], 0 End, 0end, 1/2 End 3 -> 1,
   * Costs End [4], [2].
   * If could not parse, returns defaultEnd.
   * @exception IllegalArgumentException on malformed input */
  public static int parseEnduranceCost(String str, int defaultEnd)
    throws IllegalArgumentException
  {
    StringBuffer buf = new StringBuffer(str.length());
      
    // System.out.println("parseEnduranceCost: " + str);

    // catch [N]
    int openIndex = str.lastIndexOf('[');
    if(openIndex > 0)
    {
      int closeIndex = str.indexOf(']', openIndex);
      if(closeIndex < 0) throw new 
	    IllegalArgumentException(str + ": Unbalanced []");
      for(int i=openIndex +1; i< closeIndex; ++i)
      {
          char c = str.charAt(i);
          if(Character.isDigit(c)) buf.append(c);
      }
      return Integer.parseInt(buf.toString());
    }
    
    // test for presence of word "end" - if not, just default
    // use the last END encountered
    int endIndex = str.toUpperCase().lastIndexOf("END");
    if(endIndex < 0) 
    {
      // System.out.println("No 'end'");
      return defaultEnd;
    }
    
    // catch 0 end
    for(int i=endIndex-1; i >= 0; --i)
    {
      char c = str.charAt(i);
      if(c == '0' 
         && (i <= 0 || !Character.isDigit(str.charAt(i-1))))
          return 0;
      if(!Character.isSpace(c)) break;
    }
    
    // catch 1/2 end M -> N
    int arrowIndex = stristr(str.substring(endIndex), "->");
    if(arrowIndex >0)
    {
      for(int i=arrowIndex + endIndex+2; i<str.length(); ++i)
      {
          char c = str.charAt(i);
          if(Character.isDigit(c)) buf.append(c);
          else if(!Character.isSpace(c)) break;
      }
      return Integer.parseInt(buf.toString());
    }

    // catch 1/2 end (n) and reduced end (N)
    for(openIndex = endIndex + 3; openIndex < str.length(); ++openIndex)
    {
      if(str.charAt(openIndex) == '(') 
      {
          int closeIndex = str.indexOf(')', openIndex);
          if(closeIndex < 0) throw new 
             IllegalArgumentException(str + ": Unbalanced ()");
          for(int i=openIndex +1; i< closeIndex; ++i)
	      {
              char c = str.charAt(i);
              if(Character.isDigit(c)) buf.append(c);
          }
          break;
      }
      else if(!Character.isSpace(str.charAt(openIndex))) break;
    }
    if(buf.length() > 0)
      return Integer.parseInt(buf.toString());
    
    // catch N END, xN end, and 1/2 end
    for(int i=endIndex-1; i >= 0; --i)
    {
      char c = str.charAt(i);
      if(Character.isDigit(c)) buf.insert(0, c);
      else if(c == '/')
      {
	// round cost DOWN!
          if(buf.toString().equals("2")) return (defaultEnd / 2);
          else throw new 
              IllegalArgumentException(str + ": illegal END fraction");
      }
      else if(c == 'x')
      {
          return defaultEnd * Integer.parseInt(buf.toString());
      }
      else if(!Character.isSpace(c) || buf.length() > 0) {
          break;
      }
    }
    if(buf.length() > 0)
      return Integer.parseInt(buf.toString());

    return defaultEnd;
    // throw new IllegalArgumentException(str + ": \"END\" found, 
    // but unspecified.");
  }

  /** Parse a Damage Resistance specification. Null on failure. */
  public static DefensePower parseDamageResistance(Power p, Hero hero)
  {
    int nameIndex = stristr(p.text, "Resist");
    if(nameIndex <= 0) return null; // need room for the values...

    // don't confuse with Damage Reduction, Knockback Resistance
    if(stristr(p.text, "Reduct") >= 0) return null;
    if(stristr(p.text, "Knockback") >= 0) return null;
    
    DefensePower dr = new DefensePower("Damage Resistance", p);
    try
    {
      parsePdEd(dr, dr.text.length());
    }
    catch(IllegalArgumentException e)
    {
      // catch the "Full Resistant Pd & Ed" case
      if(dr.text.toUpperCase().startsWith("FULL"))
      {
          dr.defenses[DefensePower.PHYSICAL_DEFENSE] = hero.PD.value;
          dr.defenses[DefensePower.ENERGY_DEFENSE] = hero.ED.value;
      }
      else return null;
    }

    // make everything resistant-only by default
    dr.defenses[DefensePower.RESISTANT_PHYSICAL_DEFENSE] =
      dr.defenses[DefensePower.PHYSICAL_DEFENSE];
    dr.defenses[DefensePower.RESISTANT_ENERGY_DEFENSE] =
      dr.defenses[DefensePower.ENERGY_DEFENSE];

    dr.defenses[DefensePower.PHYSICAL_DEFENSE] = 
      dr.defenses[DefensePower.ENERGY_DEFENSE] = 0;
    
    // Sam Bell has this habit of *occasionally* separately listing
    // 98 Full Resistant Pd & Ed
    // 73 Full Hardened Resistant Pd & Ed
    // when by the latter he simply means that the former is hardened...
    if(stristr(dr.text, "HARD")>= 0)
    {
      for(int i=0; i<hero.powers.size(); ++i)
      {
          if(hero.powers.elementAt(i) instanceof DefensePower)
          {
              DefensePower previous = 
                  (DefensePower)hero.powers.elementAt(i);
              if(previous.equals(dr)) return null;
          }
      }
    }

    return dr;
  }

  /** Parse a Damage Reduction specification. Null on failure. */
  public static DamageReduction parseDamageReduction(Power p)
  {
    int nameIndex = p.text.indexOf("DR");
     // pull out those 'dr's that are parts of other words
    if(nameIndex >= 0)
    {
      if(nameIndex > 0 && !Character.isSpace(p.text.charAt(nameIndex-1))) // from 50%DR
	nameIndex = -1;
      else if(nameIndex + 2 < p.text.length() &&
	      Character.isLetter(p.text.charAt(nameIndex+2)))
	nameIndex = -1;
    }
    if(nameIndex < 0) nameIndex = stristr(p.text, "Reduction");
    if(nameIndex < 0) return null; // need room for the values...
    DamageReduction dr = new DamageReduction("Damage Reduction", p);
    boolean resistant = (stristr(p.text, "Resistant") >= 0);
    // sometimes Sam Bell just forgets to specify Resistant...
    if((p.cost%15) == 0) resistant = true;

    dr.bodyOnly = (stristr(p.text, "Body") >= 0 && stristr(p.text, "only") >= 0);

    StringTokenizer st = new StringTokenizer(p.text.toUpperCase());
    float val = 0f;
    boolean foundOne = false;
    while(st.hasMoreTokens())
    {
      String tok = st.nextToken();
      if(Character.isDigit(tok.charAt(0)))
      {
	try
	{
	  // Parse the float value
	  if(tok.endsWith("%"))
	  {
	    val = Integer.parseInt(tok.substring(0, tok.length()-1)) / 100.0f;
	  }
	  else
	  {
	    int slash = tok.indexOf('/');
	    if(slash > 0)
	    {
	      int num = Integer.parseInt(tok.substring(0, slash));
	      int denom = Integer.parseInt(tok.substring(slash+1));
	      val = (float)num / (float)denom;
	    }
	  }
	}
	catch(NumberFormatException ignored) 
        {
	}
      }
      else if(val != 0f) // !Character.isDigit(tok.charAt(0))
      {
	if(tok.equals("PHYSICAL"))
	{
	  dr.reductions[DefensePower.PHYSICAL_DEFENSE ] = val;
	  if(resistant) dr.reductions[DefensePower.RESISTANT_PHYSICAL_DEFENSE ] = val;
	  foundOne = true;
	}
	else if(tok.equals("ENERGY"))
	{
	  dr.reductions[DefensePower.ENERGY_DEFENSE ] = val;
	  if(resistant) dr.reductions[DefensePower.RESISTANT_ENERGY_DEFENSE ] = val;
	  foundOne = true;
	}
	else if(tok.equals("MENTAL"))
	{
	  dr.reductions[DefensePower.MENTAL_DEFENSE ] = val;
	  foundOne = true;
	}
      }
    }
    // Sandman just marked as '60   3/4 Damage Reduction' - presumably both, resistant?
    if(val != 0 && !foundOne)
    {
      dr.reductions[DefensePower.ENERGY_DEFENSE ]
	= dr.reductions[DefensePower.PHYSICAL_DEFENSE ] 
	= dr.reductions[DefensePower.RESISTANT_ENERGY_DEFENSE ]
	= dr.reductions[DefensePower.RESISTANT_PHYSICAL_DEFENSE ] = val;
      foundOne = true;
    }
    if(foundOne) return dr;
    return null;
  }

  /** Parse an Armor specification. Null on failure. */
  public static DefensePower parseArmor(Power p)
  {
    int nameIndex = stristr(p.text, "Armor");
    if(nameIndex <= 0) return null; // need room for the values...
    DefensePower a = new DefensePower("Armor", p);
    try
    {
      parsePdEd(a, nameIndex);
    }
    catch(IllegalArgumentException e)
    {
      return null;
    }
    // make everything resistant by default
    a.defenses[DefensePower.RESISTANT_PHYSICAL_DEFENSE] =
      a.defenses[DefensePower.PHYSICAL_DEFENSE];
    a.defenses[DefensePower.RESISTANT_ENERGY_DEFENSE] =
      a.defenses[DefensePower.ENERGY_DEFENSE];
    return a;
  }    

  /** Parses the PD and ED specs in a DefensePower.
    * @param length values come before here 
    * @exception IllegalArgumentException on error */
  public static void parsePdEd(DefensePower p, int length)
    throws IllegalArgumentException
  {
    String text = p.text.substring(0, length).toUpperCase();
    
    // catch the 1/2d6 Armor Piercing case
    if(text.indexOf("D6") > 0) throw new 
      IllegalArgumentException("d6 in " + p.text);
        
    StringBuffer pd = new StringBuffer();
    StringBuffer ed = new StringBuffer();

    // the A/B should be the first thing in the text
    int slashIndex = text.indexOf('/');
    int spaceIndex = text.indexOf(' ');
    if(slashIndex >= 0 && (spaceIndex > slashIndex || spaceIndex < 0))
    {
      for(int i=0; i<slashIndex; ++i)
      {
	if(Character.isDigit(text.charAt(i)))
	  pd.append(text.charAt(i));
	else if(pd.length() > 0) break;
      }
      for(int i=slashIndex+1; i<text.length(); ++i)
      {
	if(Character.isDigit(text.charAt(i)))
	  ed.append(text.charAt(i));
	else if(ed.length() > 0) break;
      }
      p.defenses[DefensePower.PHYSICAL_DEFENSE] = 
	Integer.parseInt(pd.toString());
      p.defenses[DefensePower.ENERGY_DEFENSE] = 
	Integer.parseInt(ed.toString());
    }
    else // no slash found
    {
      int defIndex = text.indexOf("DEF");
      if(defIndex > 0)
      {
        String lead = text.substring(0, defIndex).trim();
	if(lead.endsWith("PHYSICAL") ||lead.endsWith("ENERGY") ||
	   lead.endsWith("MENTAL") || lead.endsWith("FLASH") 
	   || lead.endsWith("EGO") || lead.endsWith("POWER"))
	  defIndex = -1;
      }

      if(defIndex > 0)
      {
	for(int i=defIndex; i>= 0; --i)
	{
	  if(Character.isDigit(text.charAt(i)))
	    pd.insert(0, text.charAt(i));
	  else if(pd.length() > 0) break;
	}
	p.defenses[DefensePower.PHYSICAL_DEFENSE] = 
	  p.defenses[DefensePower.ENERGY_DEFENSE] =
	    Integer.parseInt(pd.toString());
      }
      else // no DEF found, search for PD and ED separately
      {
	int pdIndex = text.indexOf("PD");
	if(pdIndex < 0) pdIndex = text.indexOf("PHYSICAL");
	if(pdIndex >= 0)
	{      
	  for(int i=pdIndex; i>= 0; --i)
	  {
	    if(Character.isDigit(text.charAt(i)))
	      pd.insert(0, text.charAt(i));
	    else if(pd.length() > 0) break;
	  }
	  p.defenses[DefensePower.PHYSICAL_DEFENSE] = 
	    Integer.parseInt(pd.toString());
	}
	
	int edIndex = text.indexOf("ED");
	// avoid "linked", "hardened", etc.
	// but allow "rED"
	if(edIndex < 1 || text.charAt(edIndex -1) != 'R' ||
	   (text.charAt(edIndex -2) >='A' && text.charAt(edIndex -2) <= 'Z'))
	{
	  while(edIndex > 0 && text.charAt(edIndex -1) >= 'A' && 
		text.charAt(edIndex -1) <= 'Z') 
	    edIndex = text.indexOf("ED", edIndex +1);
	}
	
	if(edIndex < 0) edIndex = text.indexOf("ENERGY");
	if(edIndex >= 0)
	{      
	  for(int i=edIndex; i>= 0; --i)
	  {
	    if(Character.isDigit(text.charAt(i)))
	      ed.insert(0, text.charAt(i));
	    else if(ed.length() > 0) break;
	  }
	  p.defenses[DefensePower.ENERGY_DEFENSE] = 
	    Integer.parseInt(ed.toString());
	}
	if(pdIndex < 0 && edIndex < 0) throw new 
	  IllegalArgumentException("No PD or ED in " + p.text);
      } //end no "DEF" found
    } // end else no slash found
  } // end parsePdEd

  /** Parse a Mental or other special defense specification. 
   * Null on failure. 
   * @see #parseArmor */
  public static DefensePower parseDefensePower(Power p)
  {
    int type; // kind of defense
    int nameIndex; // where the defense name starts
    if((nameIndex=stristr(p.text, "Mental Def")) >= 0) 
      type = DefensePower.MENTAL_DEFENSE;
    else if((nameIndex=stristr(p.text, "Flash Def")) >= 0) 
      type = DefensePower.FLASH_DEFENSE;
    else if((nameIndex=stristr(p.text, "Power Def")) >= 0) 
      type = DefensePower.POWER_DEFENSE;

    // don't really know how to deal with the standard types yet
    // since they're usually limited "Only v.s. Fire..."
    // else if((nameIndex=stristr(p.text, "Energy Def")) >= 0) 
    // type = DefensePower.ENERGY_DEFENSE;
    // else if((nameIndex=stristr(p.text, "Physical Def")) >= 0) 
    // type = DefensePower.PHYSICAL_DEFENSE;
    else return null;
    
    DefensePower dp = new DefensePower(null, p);

    int i = 0, j = 0;
    int defenseColon = stristr(p.text, "Defense:");
    if(defenseColon >= 0)
    {
      // find the value of the defense, if other than the cost,
      // given after the defense colon
      for(j=defenseColon + 8; j < p.text.length() && 
	  !Character.isDigit(p.text.charAt(j)); ++j);
      for(i=j; i < p.text.length() && 
	  Character.isDigit(p.text.charAt(i)); ++i);
    }
    if(i <= j)
    {
      // find the value of the defense, if other than the cost,
      // given before the defense name
      for(i=nameIndex-1; i>=0 && !Character.isDigit(p.text.charAt(i)); --i);
      for(j=i; j>=0 && Character.isDigit(p.text.charAt(j)); --j);
      ++i;
      ++j;
    }
    
    if(j < i) 
      dp.defenses[type] = Integer.parseInt(p.text.substring(j,i));
    else
      dp.defenses[type] = dp.cost;
    return dp;
  }

  /** Parses a power's "name" in quotes, or parentheses,
   * from the end of the input string. */
  public static String parseName(String s)
  {    
    // look for "name", from the end of the string
    int quoteEnd = s.lastIndexOf('"');
    // catch the 7" movement specifications
    while(quoteEnd >0 && Character.isDigit(s.charAt(quoteEnd-1)))
        quoteEnd = s.lastIndexOf('"', quoteEnd-1);
    if(quoteEnd > 1) // no 0-character names, please!
    {
      int quoteStart = s.lastIndexOf('"', quoteEnd - 1);
      while(quoteStart >0 && Character.isDigit(s.charAt(quoteStart-1)))
          quoteStart = s.lastIndexOf('"', quoteStart-1);
      if(quoteStart >= 0)
          return s.substring(quoteStart, quoteEnd+1);
    }

    // look for (name) - as long as the string ends with it,
    // and it only contains letters and spaces
    if(s.charAt(s.length()-1) == ')')
    {
      int parenStart = s.lastIndexOf('(');
      if(parenStart > 0)
      {
          int i;
          for(i=parenStart+1; i<s.length()-1; ++i)
          {
              char c = s.charAt(i);
              if(Character.isDigit(c) || c == '*' || c == ':' || c == '/') 
                  break;
          }
          if(i >= s.length() -1) 
              return s.substring(parenStart+1, s.length()-1);
      }
    }
    return null;
  }
  

  /** Parse a N charges specification. Accepts:
   * "1 recoverable charge", "4charges", "30 charges".
   * Returns -1 if no charges were parsed. */
  public static int parseCharges(String str)
  {
    int nameIndex = stristr(str, "charge");
    if(nameIndex < 0) 
    {
      nameIndex = stristr(str, "ch");
      if(nameIndex <= 0
         || Character.isLetter(str.charAt(nameIndex-1))
         || (nameIndex +2 < str.length() 
             && Character.isLetter(str.charAt(nameIndex+2))))
          nameIndex = -1;
    }
    if(nameIndex <= 0) return -1;
    StringBuffer buf = new StringBuffer(nameIndex);

    for(int i=nameIndex-1; i >= 0; --i)
    {
      char c = str.charAt(i);
      if(Character.isDigit(c))
      {
          buf.insert(0, c);
      }
      else if(buf.length() > 0) break;
      // otherwise ignore miscellaneous characters
    }
    if(buf.length() > 0)
      return Integer.parseInt(buf.toString());
    else
      return -1;
  }
  

  /** Parse a Nd6 specification. Accepts either "1.5d6" or "1 1/2 d6" format.
   * If the string ends with "= Nd6" N is returned, otherwise if
   * +Md6 +Ld6 is encountered, L+M+N is returned. 
   * @exception IllegalArgumentException if no Nd6 specis found at all
   */
  public static float parseDice(String searchStr) 
    throws IllegalArgumentException
  {      
    String str = searchStr.toUpperCase(); // to get rid of case difficulties
    float totalDice = 0f;

    // loop over all d6 specifications
    for(int d6Index = str.indexOf("D6"); d6Index > 0; 
	d6Index = str.indexOf("D6", d6Index+1))
    {
      StringBuffer whole = new StringBuffer(d6Index);
      StringBuffer denom = new StringBuffer(d6Index);
      StringBuffer nom = new StringBuffer(d6Index);

      // where to read digits into
      StringBuffer currentBuf = denom;

      // search backwards in the string from the d6 spec
      char c = 0; // last character searched over
      for(int i=d6Index-1; i >= 0; --i)
      {
	c = str.charAt(i);
	if(Character.isDigit(c) || c == '.')
	{
	  currentBuf.insert(0, c);
	}
	else if(c == '/') 
	{
	  if(currentBuf == denom) currentBuf = nom;
	  else throw new IllegalArgumentException("bad '/': " + searchStr);
	}
	else if(Character.isSpace(c)) 
	{
	  if(currentBuf == nom) currentBuf = whole;
	  else if(currentBuf.length() > 0) 
	  {
	    // search for the "= 8d6" specification,
	    // stick the '=' in c
	    while(i >= 0 && Character.isSpace(c))
	    {
	      --i;
	      c = str.charAt(i);
	    }
	    break;
	  }
	}
	else break;
      }
    
      float dice;
      if(nom.length() > 0)
	dice = Float.valueOf(nom.toString()).floatValue() / 
	  Float.valueOf(denom.toString()).floatValue();
      else
	dice = Float.valueOf(denom.toString()).floatValue();
      
      if(whole.length() > 0)
	dice += Float.valueOf(whole.toString()).floatValue();

      // now parse any plusses
      StringBuffer plusBuf = new StringBuffer();
      boolean plusFound = false;
      for(int i=d6Index +2; i<str.length(); ++i)
      {
	char d = str.charAt(i);
	if(d == '+') plusFound = true;
	else if(Character.isDigit(d) && plusFound)
	  plusBuf.append(d);
	else if(!Character.isSpace(d) || plusBuf.length() > 0)
	  break;
      }
      if(plusBuf.length() > 0)
	dice += Integer.parseInt(plusBuf.toString()) / 3f;

      if(c == '=') return dice;
      else if(c == '+') totalDice += dice;
      else if(totalDice < dice) totalDice = dice;
    } // end loop over all d6 specs
    
    if(totalDice <= 0f) throw new 
      IllegalArgumentException("No d6: " + searchStr);
    return totalDice;
  }
  

  /** Parse a N" or +N" movement specification.
   * If the string ends with '= N"' N is returned, otherwise if
   * +N" is encountered base+N is returned.
   * @param base if +N", result is added to this base
   * @exception IllegalArgumentException if no N" spec is found at all
   */
  public static int parseInches(String searchStr, int base) 
         throws IllegalArgumentException
  {      
      int inches = base;
      int specsFound = 0;

      // loop over all N" specifications
      for(int inchesIndex = searchStr.indexOf('\"'); inchesIndex > 0; 
          inchesIndex = searchStr.indexOf('\"', inchesIndex+1))
      {
          // get rid of 100"/segment and similar
          if(specsFound > 0 && inchesIndex < searchStr.length() -1 && 
             searchStr.charAt(inchesIndex+1) == '/') continue;

          StringBuffer numBuf = new StringBuffer(); // holds numbers
          // search backwards in the string from the " spec
          char c = 0; // last character searched over
          for(int i=inchesIndex-1; i >= 0; --i)
          {
              c = searchStr.charAt(i);
              if(Character.isDigit(c))
                  numBuf.insert(0, c);
              else break;
          }
          try
          {
              int num = Integer.parseInt(numBuf.toString());
              ++specsFound;
              if(c == '+') inches += num;
              else inches = num;
          }
          catch(NumberFormatException ignored) 
          {
          }
      }
      if(specsFound <= 0) throw new 
          IllegalArgumentException("No inches (N\") specs: " + searchStr);
      return inches;
  }

    static private String last, lastUpper;
    
    /** Find a string in another string, case insensitive.
     * Somewhat like stristr in C string.h */
    static public int stristr(String searchIn, String searchFor)
    {
        if(searchIn != last)
        {
            last = searchIn;
            lastUpper = searchIn.toUpperCase();
        }
        return lastUpper.indexOf(searchFor.toUpperCase());
    }
}
