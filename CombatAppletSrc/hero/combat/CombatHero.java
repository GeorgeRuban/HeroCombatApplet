package hero.combat;
import hero.*;
import java.io.*;
import java.util.Vector;

/** Class to simulate a HERO system character in combat. 
 * @author George Ruban gruban@geocities.com
 * @version 0.4 - added different attacks 
 * @version 0.5 7/11/97 - added separate toString() method */
public class CombatHero extends Hero
{
  /** The bought value of all characteristics and powers.
   * This tends to be modified in combat, by damage and such,
   * but it is still often important to know the starting values. */
  public Hero original;

 /** Source for Punch, Haymaker, etc. Separate power because usable as
   * action, costs END, etc., unlike other characteristics. 
   * @see #STR*/
  public AttackPower strength;

  /** Current defensive combat value. Needed when others are trying to
   * hit you. */
  public int DCV;

  /** Current ego combat value. Needed when others are trying to
   * hit you in ego combat. */
  public int ECV;

  /** Current offensive combat value. Needed when others are trying to
   * block your attack. */
  public int OCV;

  /** Array of total defenses.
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
   * @see DefensePower#defenses
   */
  public int [] defenses = new int [DefensePower.TOTAL_DEFENSES];

  /** Array of total damage reductions.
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
   * @see DamageReduction#reductions
   */
  public float [] stunReductions = new float [DefensePower.TOTAL_DEFENSES];
  public float [] bodyReductions = new float [DefensePower.TOTAL_DEFENSES];

  /** Skill levels which can only be dedicated to OCV - offense. */
  public int OCVOnlyLevels;  

  /** Skill levels which can only be dedicated to DCV - defense. */
  public int DCVOnlyLevels;  

  /** Skill levels dedicated to OCV - offense. */
  public int OCVLevels;  

  /** Skill levels dedicated to DCV - defense. */
  public int DCVLevels;  

  /** Skill levels dedicated to extra damage. */
  public int damageLevels;  

  /** Undedicated but available skill levels with the crrent action. */
  public int freeLevels;

  /** True if the character is currently stunned. 
   * One phase to recover. */
  public boolean stunned;

  /** Horizontal location of the character. 
   * (Relative to some arbitrary origin) */
  public int x;

    /** Facing of character: +1 for right, -1 for left. 0 for uninitialized.
     * When we move to 2D, this will be on a 1-6 scale for hex facing. */
    public int direction;

    /** Maximum range of any of hero's attacks. */
    public int range;

     /** True to direct knockback straight down with 0-range attacks. */
    public boolean useKnockdown;

  /** Possible actions the hero can ever make. */
  public Vector actionsVector;

  /** Possible actions the hero can ever make. */
  public Vector currentActionsVector;

  /** Last/current action character has taken/is taking this combat. */
  public Action action;

    /** Pointer to next action hero is going to take. Can be a "special"
    * action pointer - see the static final public Actions.
    * @see RANDOM_ACTION
    * @see RANDOM_ATTACK
    * @see BIGGEST_ATTACK
    * @see MOVE_TOWARDS
    * @see MOVE_AWAY
    */
    public Action actionChoice = RANDOM_ACTION;
  
  /** Choose an action at random. This is the default.
   * @see #actionChoice
   */
  public static final Action RANDOM_ACTION = new Action("Random Action", -1);

  /** Choose an attack at random.    
   * @see #actionChoice
   */
  public static final Action RANDOM_ATTACK = new Action("Random Attack", -1);

  /** Choose the attack with the highest damageClass. 
   * @see #actionChoice
   * @see Attack#damageClass */
  public static final Action BIGGEST_ATTACK = new Action("Biggest Attack", -1);

    public static final int NUMBER_SPECIAL_ACTIONS = 3;

    /** Output stream to print a runtime commentary of the combat to.
     * null for no commentary. */
  public PrintStream commentStream;

  /** The current Combat the character is involved in. */
  public Combat combat;

  /** The current enemy the character is fighting. */
  public CombatHero target;

    /** Only the parsed powers matter in a combat */
    public Vector parsedPowers;

    /** Reference to original (complete) powers vector */
    public Vector origPowers;

  /** Constructor - adds combat characteristics to a Hero. 
   */
  public CombatHero(Hero h)
  {
    original = h;
    copy(original);
    PowersParser.identifyPowers(this);
    reinitialize();
  }

  /** Prints characteristics relative to original ones. */
  public String toString()
  {    
    StringBuffer buf = new StringBuffer();
    
    buf.append(name).append('\n');
    buf.append("Location: ").append(x);
    buf.append("\tFacing: ").append(direction).append('\n');
    
    for(int i = 0; i< characteristics.length; ++i)
    {
      buf.append(characteristics[i].name).append(' ').
          append(characteristics[i].value);
      if(characteristics[i].value != original.characteristics[i].value)
          buf.append('/').append(original.characteristics[i].value);
      if(i%4 == 3) buf.append('\n');
      else         buf.append('\t');
    }
    if(buf.charAt(buf.length()-1) != '\n') buf.append('\n');

    buf.append("OCV: " + OCV + "\tDCV: " + DCV + "\tECV: " + ECV 
	       + "\t" + status() + "\n");
    
    // list parsed powers
    for(int i=0; i<parsedPowers.size(); ++i)
    {
        ParsedPower p = (ParsedPower)parsedPowers.elementAt(i);
        buf.append(p.shortForm() + "\n");
        if(p.charges >= 0)
        {
            ParsedPower origPower = ((ParsedPower)origPowers.elementAt(i));
            if(p.charges != origPower.charges)
                buf.insert(buf.toString().lastIndexOf(" charges"),
                           "/" + origPower.charges);
        }
    }
    return buf.toString();
  }
  
  /** Resets all damaged characteristics, spent charges, etc.,
    * of the CombatHero back to bought levels. */
  public void reinitialize()
  {
    copy(original);

    target = null;
    actionsVector = new Vector(powers.size());
    actionsVector.addElement(RANDOM_ATTACK);
    actionsVector.addElement(BIGGEST_ATTACK);
    actionsVector.addElement(RANDOM_ACTION);
    actionsVector.addElement(strength.getAction());
    
    for(int i=0; i<parsedPowers.size(); ++i)
    {
	Object p = parsedPowers.elementAt(i);
	if(p instanceof ActionPower &&
           !(p instanceof MovementPower))
                actionsVector.addElement(((ActionPower)p).getAction());
    }
 
    // have to insert moves here, uses parsedPowers vector
    actionsVector.insertElementAt(getMove(1), NUMBER_SPECIAL_ACTIONS);
    actionsVector.insertElementAt(getMove(-1), NUMBER_SPECIAL_ACTIONS);
    currentActionsVector = new Vector(actionsVector.size());
    
    stunned = false;
    x = 0;
    action = null;
    calculateOCV();
    calculateDCV();
    calculateECV();
    calculateDefenses();
    calculateRange();

    findActions();

  }
 
  /** Returns and sets hero.strength power from STR. */
  public AttackPower calculateStrength()
  {
    strength = new AttackPower("strike");
    strength.damageClass = STR.value/5.0f;
    strength.enduranceCost = (STR.value+4)/10;
    return strength;
  }
 
    /** Calculates, sets, and returns max range of any of hero's attacks. */
    public int calculateRange()
    {
        range = 0;
        for(int i=0; i<actionsVector.size(); ++i)
            if(actionsVector.elementAt(i) instanceof Attack
               && range < ((Attack)actionsVector.elementAt(i)).range)
                range = ((Attack)actionsVector.elementAt(i)).range;
        return range;
    }
    

  /** Calculates the hero's PD, ED, Armor, DamageReductions,
   * and special defenses, if any. 
   */
  public void calculateDefenses()
  {
    // reset powers
    defenses = new int [defenses.length];
    stunReductions = new float [stunReductions.length];
    bodyReductions = new float [bodyReductions.length];
    defenses[DefensePower.PHYSICAL_DEFENSE] = PD.value;
    defenses[DefensePower.ENERGY_DEFENSE] = ED.value;
    
    for(int i=0; i<parsedPowers.size(); ++i)
    {
      if(parsedPowers.elementAt(i) instanceof DefensePower)
      {
          DefensePower p = (DefensePower) parsedPowers.elementAt(i);
          for(int j=0; j<defenses.length; ++j)
          {
              defenses[j] += p.defenses[j];
          }
      }
      else if(parsedPowers.elementAt(i) instanceof DamageReduction)
      {
          DamageReduction p = (DamageReduction) parsedPowers.elementAt(i);
          for(int j=0; j<p.reductions.length; ++j)
          {
              if(bodyReductions[j] < p.reductions[j]) 
		bodyReductions[j] = p.reductions[j];
	      if(!p.bodyOnly && stunReductions[j] < p.reductions[j]) 
		stunReductions[j] = p.reductions[j];
	      // alternate, = 1.0f - (1.0f - reductions[j]) * (1.0f - p.reductions[j]); ?
          }
      }
    }

    // "... Damage Reduction acts against ... NND and AVLD attacks ..."
    float maxStunDR = 0f, maxBodyDR = 0f;
    for(int j=0; j<bodyReductions.length; ++j)
      {
	if(bodyReductions[j] > maxBodyDR) maxBodyDR = bodyReductions[j];
	if(stunReductions[j] > maxStunDR) maxStunDR = stunReductions[j];
      }
    bodyReductions[DefensePower.FLASH_DEFENSE] =
      bodyReductions[DefensePower.POWER_DEFENSE] =
      bodyReductions[DefensePower.NO_NORMAL_DEFENSE] = maxBodyDR;
    stunReductions[DefensePower.FLASH_DEFENSE] =
      stunReductions[DefensePower.POWER_DEFENSE] =
      stunReductions[DefensePower.NO_NORMAL_DEFENSE] = maxStunDR;
  }

  /** Returns (and sets) the CombatHero's current actions vector. 
   * @see #currentActionsVector */
  public Vector findActions()
  {
      Vector v = currentActionsVector; // save typing
      
      v.removeAllElements();
      int distance = (target == null) ? 0 : Math.abs(x - target.x) -1;
      Move halfMove = getHalfMove(direction);

      for(int i=0; i<actionsVector.size(); ++i)
      {
          Action a = (Action)actionsVector.elementAt(i);
          
          if(a == null)
          {
              System.err.println("null action, i=" + i + "/" + 
                                 actionsVector.size() );
              System.err.println("currentActionsVector=" + v);
              for(int j=0; j< actionsVector.size(); ++j)
              {
                  try
                  {
                      System.err.print(j + ": ");
                      System.err.println(actionsVector.elementAt(j));
                  }
                  catch(RuntimeException e)
                  {
                      System.err.println(e);
                  }
              }
              System.err.println("actionsVector" + actionsVector);
          }
          else if(i<NUMBER_SPECIAL_ACTIONS) // special action
              v.addElement(a);
          else if(a.chargesLeft() == 0)
              continue;  // don't add if no charges left
          else if(a instanceof Move) // move
          {
              Move m = (Move)a;
              
              if(m.direction == direction)
              {
                  // move towards the target
                  if(halfMove != null && halfMove.distance < distance) 
                      v.addElement(getMove(direction));
              }
              else
              {
                  // move away rarely changes, but never move farther away 
                  // than hero's max range attack
                  if(distance + m.distance <= range)
                     v.addElement(m); 
                  else if(distance < range)
                      v.addElement(((MovementPower)m.original)
                                   .getMove(range - distance, m.direction));
              }
          }
          else
          {
              if(!(a instanceof Attack))
              {
                  // this is likely a dodge - why not close with the halfMove?
                  a.setHalfMove(halfMove);
                  v.addElement(a);
              }
              else
              {
                  Attack at = (Attack) a;
                  if(at.range >= distance)
                  {
                      // can reach without the half move
                      at.setHalfMove(null);
                      at.setDistance(distance);
                  }
                  else if(at.range + halfMove.distance >= distance)
                  {
                      // need the half move to act
                      at.setHalfMove(halfMove);
                      at.setDistance(distance);
                  }
                  else at = null; // do not add
                  if(at != null)
                  {
                      // remove inferior attacks
                      for(int j=NUMBER_SPECIAL_ACTIONS; j<v.size()-1; ++j)
                      {
                          if(v.elementAt(j) instanceof Attack)
                          {
                              int comparison = 
                                  at.compareTo((Attack)v.elementAt(j));
                              if(comparison > 0)
                                  v.removeElementAt(j--);
                              else if(comparison < 0)
                              {
                                  at = null; 
                                  break;
                              }
                          }
                      }
                      if(at != null) v.addElement(at);
                  }
              }
          }
      }
      // System.out.println(actionsVector);
      // System.out.println(v);
      return v;
  }

    /** Returns the most effective full move towards or away from the target,
     * null if adjacent already. 
     */
    public Move getMove(int direction)
    {
	return getMove(direction, false);
    }

     /** Returns a half-Move towards or away from the target,
     * null if adjacent already. 
     */
    public Move getHalfMove(int direction)
    {
	return getMove(direction, true);
    }

    protected Move getMove(int direction, boolean halfMove)
    {
        if(direction == 0) return null;
        int distance;
        if(direction == this.direction && target != null)
        {
            // never need to get to target's hex, just 1 away
            distance = Math.abs(target.x - x) -1; 
            if(distance <= 0) return null;
        }
        else
            distance = Integer.MAX_VALUE;
        
        Move move = null;
        
        for(int i=0; i<parsedPowers.size(); ++i)
        {
            Object power = parsedPowers.elementAt(i);
          
            if(power instanceof MovementPower)
            {
                MovementPower mp = (MovementPower) power;
                if(mp.charges == 0) continue;
                Move newMove;
		if(halfMove)
			newMove = mp.getHalfMove(distance, direction);
		else
			newMove = mp.getMove(distance, direction);
               if(move == null || newMove.compareTo(move) > 0)
		    move = newMove;
            }
        }
        return move;
   }


  /** Returns (and sets) the CombatHero's DCV. */
  public int calculateDCV()
  {
    DCV = Math.round(DEX.value / 3.0f);
    // here other powers should influence, etc.
    if(action != null) DCV += action.DCV;
    DCV += DCVLevels + DCVOnlyLevels;
    if(stunned) DCV = (DCV + 1) / 2; // should this be an either/or?
    return DCV;
  }

  /** Returns (and sets) the CombatHero's OCV. */
  public int calculateOCV()
  {
    if(stunned) OCV = 0;
    else
    {
      OCV = Math.round(DEX.value / 3.0f);
      // here other powers should influence, etc.
      if(action != null) OCV += action.OCV;
      OCV += OCVLevels + OCVOnlyLevels;
    }
    return OCV;
  }

  /** Returns (and sets) the CombatHero's ECV. */
  public int calculateECV()
  {
    ECV = Math.round(EGO.value / 3.0f);
    // here other powers should influence, etc.
    if(stunned) ECV = (ECV + 1) / 2;
    return ECV;
  }

  /** Returns and sets the CombatHero's free skill levels 
   * based on the current action,
   * also sets OCVOnlyLevels, DCVOnlyLevels. */
  public int calculateSkillLevels()
  {
    DCVOnlyLevels = OCVOnlyLevels = freeLevels = 0;
    for(int i=0; i<parsedPowers.size(); ++i)
    {
        if(parsedPowers.elementAt(i) instanceof SkillLevels)
        {
            SkillLevels sl = (SkillLevels)parsedPowers.elementAt(i);
            if(sl.apply(action))
            {
                if(sl.type == SkillLevels.DCV)
                    DCVOnlyLevels += sl.value;
                else if(sl.type == SkillLevels.OCV)
                    OCVOnlyLevels += sl.value;
                else freeLevels += sl.value;
            }
        }
    }
    return freeLevels;
  }
  
  /** Checks an assignment of free levels to OCV, DCV, and Damage. 
   * Each must be non-negative, and together they may not exceed freeLevels.
   * If all is OK, assigns them. Otherwise sets them to random,
   * but legal, values.
   * @return true on successful assignment, false on incorrect input 
   */
  public boolean assignSkillLevels(int OCVLevels, int DCVLevels, 
				   int damageLevels)
  {
    if(OCVLevels < 0 ||  DCVLevels < 0 || damageLevels < 0
       || OCVLevels + DCVLevels + damageLevels > freeLevels)
    {
      assignSkillLevels(freeLevels);
      return false;
    }
    
    this.OCVLevels = OCVLevels;
    this.DCVLevels = DCVLevels;
    this.damageLevels = damageLevels;
    return true;
  }
  

  /** Randomly assigns input free skill levels between OCV, DCV, and Damage. */
  public void assignSkillLevels(int levels)
  {
    OCVLevels = DCVLevels = damageLevels = 0;
    if(action != null && action instanceof Attack)
    {
        for(int i=0; i<levels; ++i)
        {
            switch((int)(Math.random() * 3))
            {
            case 0: OCVLevels++; break;
            case 1: DCVLevels++; break;
            case 2: damageLevels++; break;
            }
        }
    }
    else
        DCVLevels = levels; // can only add to OCV and damage on attack -
    // NOTE - modify this when Block is implemented
  }


  /** Select (and set) the next action to use. 
   * Can change mind before using... Also calculates skill levels. */
    public Action selectAction(int index)
    {
        return selectAction((Action)currentActionsVector.elementAt(index));
    }
    

  /** Select (and set) the next action to use. 
   * Can change mind before using... Also calculates skill levels. */
  public Action selectAction(Action choice)
  {
      actionChoice = choice;

      if(choice instanceof Move) 
      {
          choice = getMove(((Move)choice).direction);
          if(choice == null) choice = RANDOM_ACTION;
      }
      
      // input a currently legal action?
      if(currentActionsVector.indexOf(choice) < 0) 
          choice = RANDOM_ACTION;

      // any attacks possible?
      else if(choice == RANDOM_ATTACK || choice == BIGGEST_ATTACK)
      {
          action = null;
          for(int i=0; i<currentActionsVector.size(); ++i)
              if(currentActionsVector.elementAt(i) instanceof Attack)
              {
                  action = (Action)currentActionsVector.elementAt(i);
                  break;
              }
          if(action == null) choice = RANDOM_ACTION;
      }
      
      if(choice == RANDOM_ACTION)
      {
          action = (Action)currentActionsVector
              .elementAt(NUMBER_SPECIAL_ACTIONS 
                         + (int)(Math.random() 
                                 * (currentActionsVector.size() 
                                    - NUMBER_SPECIAL_ACTIONS)));
          if(Math.random() > 0.5) useKnockdown = !useKnockdown;
          calculateSkillLevels();
          assignSkillLevels(freeLevels);
      }
      else if(choice == RANDOM_ATTACK)
      {
          do
          {
              action = (Action)currentActionsVector
                  .elementAt((int)(Math.random() * 
                                   currentActionsVector.size()));
          }
          while(!(action instanceof Attack));
          if(Math.random() > 0.5) useKnockdown = !useKnockdown;
          calculateSkillLevels();
          assignSkillLevels(freeLevels);
      }
      else if(choice == BIGGEST_ATTACK)
      {
          for(int i=0; i<currentActionsVector.size(); ++i)
              if(currentActionsVector.elementAt(i) instanceof Attack)
              {
                  Attack at = (Attack)currentActionsVector.elementAt(i);
                  if(at.damageClass > ((Attack)action).damageClass)
                      action = at;
              }
          if(Math.random() > 0.5) useKnockdown = !useKnockdown;
          calculateSkillLevels();
          assignSkillLevels(freeLevels);
      }      
      // if the player has selected an action, and it can be made
      // legal, use it
      else 
      {
          action = choice;
          // try to keep the old skill level assignment
          calculateSkillLevels();
          assignSkillLevels(OCVLevels, DCVLevels, damageLevels);
      }
      return action;
  }

    /** Holds ASCII graphic image of last action */
    public StringBuffer actionBuf = new StringBuffer(60);
    /** Offset to add to x to draw into the actionBuf. */
    public int actionBuf0 = 0;
    /** Offset of letter in name to identify self in actionBuf */
    public int idOffset = 0;

  /** Takes an action in the current Combat. This will typically
   * be an attack, but might be a recovery. */
  public void act()
  {
      // make a graphic display of the action

      // TODO: Scale? Print min, max at ends?
      int buflen = Math.abs(x - target.x) + 1; // inclusive
      if(buflen < 60) buflen = 60;
      actionBuf0 = buflen / 2;
      if(x+actionBuf0 < 0) actionBuf0 = -x;
      else if(x+actionBuf0 >= buflen) actionBuf0 = buflen -x -1;
      if(target.x+actionBuf0 < 0) actionBuf0 = -target.x;
      else if(target.x+actionBuf0 >= buflen) actionBuf0 = buflen -target.x -1;

      try 
      {
          actionBuf.setLength(0);
          for(int i=0; i < buflen; ++i)
              actionBuf.append('_');
          // mark the original midpoint.
          if(actionBuf0 >= 0 && actionBuf0 < actionBuf.length()) 
              actionBuf.setCharAt(actionBuf0, '.');
          actionBuf.setCharAt(x + actionBuf0, name.charAt(idOffset));
          actionBuf.setCharAt(target.x + actionBuf0, 
                              target.name.charAt(target.idOffset));
      }
      catch(StringIndexOutOfBoundsException e)
      {
          System.err.println("buflen:" + buflen + " actionBuf0:" + actionBuf0 +
                             " x:" + x + " target.x:" + target.x);
          throw e;
      }
      

    if(stunned)
    {
      stunned = false;
      action = null;
      calculateDCV();
      calculateECV();
      commentln(name + " unstuns.");
      commentln(actionBuf.toString());
      return;
    }
    findActions();
    selectAction(actionChoice);
    comment(name + " uses a " + action);

    if(action instanceof Move) move((Move)action);
    else commentln(".");

    if(DCVLevels != 0 || OCVLevels != 0 || damageLevels != 0 ||
       DCVOnlyLevels != 0 || OCVOnlyLevels != 0)
      commentln(name + " uses " + (DCVLevels + DCVOnlyLevels)
		+ " skill levels for DCV, " + (OCVLevels + OCVOnlyLevels)
		+ " for OCV, " + damageLevels
		+ " for Damage.");
    
    calculateDCV();
    calculateECV();
    calculateOCV();
    
    if(action.halfMove != null)
    {
        comment(name + " half-moves");
        move(action.halfMove);
        payForUse(action.halfMove);
    }
    if(action instanceof Attack)
      attack((Attack)action, target);
    
    payForUse(action);
    commentln(actionBuf.toString());
  }
  
    /** Make a move, with "to" comment and actionBuf work. */
    public void move(Move m)
    {
        move(m.distance, m.direction);
        commentln(".");
    }
    
    /** Make a move, with "to" comment and actionBuf work. */
    public void move(int distance, int direction)
    {
        int delta = distance * direction;
        while(x+delta+actionBuf0 < 0)
        {
            actionBuf.insert(0, '_');
            actionBuf0++;
        }
        while(x+delta+actionBuf0 >= actionBuf.length())
        {
            actionBuf.append('_');
        }
        if(direction == 1)
            for(int i=0; i<delta; ++i)
                actionBuf.setCharAt(x+i+actionBuf0, ')');
        else
            for(int i=0; i>delta; --i)
                actionBuf.setCharAt(x+i+actionBuf0, '(');
        x += delta;
        comment(" to hex " + x);
        actionBuf.setCharAt(x + actionBuf0, name.charAt(idOffset));
    }
    

  /** Regenerate some STUN and some END. */
  public void recover()
  {
    // allow for boosts above normal values
    if(END.value < original.END.value)
    {
      END.value += REC.value;
      if(END.value > original.END.value) 
	END.value = original.END.value;
    }
    if(STUN.value < original.STUN.value)
    {
      STUN.value += REC.value;
      if(STUN.value > original.STUN.value) 
	STUN.value = original.STUN.value;
    }
    commentln(name + " recovers to STUN " + STUN.value +
	      "/" + original.STUN.value + " END " + END.value +
	      "/" + original.END.value + " BODY " + BODY.value +
	      "/" + original.BODY.value);
  }
  

  /** Performs an attack on another CombatHero. Eventually
   * this should be replaced with a Target interface that has a
   * DCV and can take damage... */
  public void attack(Attack attack, CombatHero target)
  {
    int toHit;

    // Attack.TARGET_HEX not implemented yet
    if(attack.target == Attack.TARGET_ECV)
    {
      toHit = 11 + ECV - target.ECV;
      // commentln(name + " ECV: " + ECV + " " +
      // target.name + " ECV: " + target.ECV);
    }
    else
    {
      toHit = 11 + OCV - target.DCV;
      // commentln(name + " OCV: " + OCV + " " +
      //          target.name + " DCV: " + target.DCV);
    }
    
    comment(name + " needs " + toHit + "- to hit " + target.name + "; ");
    int roll = attackRoll();
    comment("rolls " + roll);
    if(direction == -1)
        for(int i=x-1; i>target.x; --i)
            actionBuf.setCharAt(i + actionBuf0, '-'); // zap!
    else
        for(int i=x+1; i<target.x; ++i)
            actionBuf.setCharAt(i + actionBuf0, '-'); // zap!

    // 18 is an automatic miss
    if(roll <= toHit && roll < 18)
    { 
      commentln("; hits!");
      int hitloc = target.x;
      
      attack.damageClass += damageLevels / 2.0f; // cheap hack for damage levels
      Damage damage = attack.damage();
      attack.damageClass -= damageLevels / 2.0f;

      // direct knockback straight down, instead?
      if(attack.range > 0 || !useKnockdown)
      {
          damage.direction = direction;
      }
      comment(name + " does " + damage + "; ");
         // similar cheap hack to get the target.move() to draw into actionBuf
      target.actionBuf = actionBuf;
      target.actionBuf0 = actionBuf0;
      target.takeDamage(damage);
      actionBuf0 = target.actionBuf0;

      actionBuf.setCharAt(hitloc + actionBuf0, '*'); // splat!
    }
    else
    { 
        commentln("; misses.");
        if(attack.range > 0) // non-ranged attacks missing don't do anything
        {
            int to; // show (damageClass) inches on a miss (why not?)
            if(direction == -1)
            {
                to = Math.max(0, actionBuf0+target.x-(int)attack.damageClass-1);
                for(int i=actionBuf0+target.x-1; i>=to; --i)
                    actionBuf.setCharAt(i, '-'); // zap!
            }
            else
            {
                to = Math.min(actionBuf.length(), 
                              actionBuf0+target.x+(int)attack.damageClass+1);
                for(int i=actionBuf0+target.x+1; i<to; ++i)
                    actionBuf.setCharAt(i, '-'); // zap!
            }
        }
        
    }
  }

    /** The character pays for one use of an Action, including 
     * spending endurance and charges, with appropriate comments. */
    public void payForUse(Action action)
    {
        spendEndurance(action.enduranceCost);
        if(action.chargesLeft() > 0){
            action.spendCharge();
            commentln(name + "'s " + action.name + " is down to " + 
                      action.chargesLeft() + " charges.");
            if(action.chargesLeft() == 0 && actionChoice == action){
                // ideally we would re-choose here...
                actionChoice = RANDOM_ACTION;
            }
        }
    }
    

  /** The character spends some END.
   * This can cause exhaustion and STUN. */
  public void spendEndurance(int spent)
  {
    if(spent <= 0) return;
    comment(name + " spends " + spent + " END");
    END.value -= spent;
    if(END.value <= 0)
    {
      if(END.value + spent > 0)
          comment("; " + name + " is exhausted");
      int over = - END.value;
      if(spent < over) over = spent;
      if(over > 0)
      {
          comment("; " + name + " overspends " + over + " END; ");
          Damage damage = new Damage(over/2.0f);
	  // no resistance to this damage
	  damage.STUN = (int)(damage.STUN /(1.0f - stunReductions[damage.defense]) + 0.5);
          damage.BODY = damage.knockback = 0;
          takeDamageAfterDefenses(damage);
      }
      else commentln(".");
      // Sam Bell's requested fix
      END.value = 0;
    } 
    else commentln(".");
  }

  /** The hero is hit with some damage before defenses. */
  public void takeDamage(Damage damage)
  {
    DefensePower.checkDefense(damage.defense);

    damage.BODY -= defenses[damage.defense];
    // killing attack? if you have any resistant defense vs the BODY,
    // count the whole defense vs the STUN
    if(damage.isKilling && 
       damage.defense >= DefensePower.RESISTANT_DEFENSE && 
       defenses[damage.defense] > 0)
    {
      damage.STUN -= defenses[damage.defense - DefensePower.RESISTANT_DEFENSE];
    }
    else
    {
      damage.STUN -= defenses[damage.defense];
    }
    
    if(damage.BODY < 0) damage.BODY = 0;
    // take at least as much STUN as BODY damage
    if(damage.STUN < damage.BODY) damage.STUN = damage.BODY;
    
    takeDamageAfterDefenses(damage);
  }
  
  /** The hero is hit with some damage and defenses don't count. */
  public void takeDamageAfterDefenses(Damage damage)
  {
    DefensePower.checkDefense(damage.defense);
    // System.out.println(damage.defense + " damage reduction " + reductions[damage.defense]);
    damage.BODY = (int)(damage.BODY * (1.0f - bodyReductions[damage.defense]) + 0.49f);
    damage.STUN = (int)(damage.STUN * (1.0f - stunReductions[damage.defense]) + 0.49f);

    if(damage.BODY < 0) damage.BODY = 0;
    // take at least as much STUN as BODY damage
    if(damage.STUN < damage.BODY) damage.STUN = damage.BODY;

    STUN.value -= damage.STUN;
    BODY.value -= damage.BODY;
    comment(name + " takes " + damage);

    // take care of unconsciousness and death later
    if(damage.STUN >= CON.value) 
    {
      comment("; " + name + " is stunned");
      stunned = true;
      calculateDCV();
      calculateECV();
    }
    commentln(".");
    if(damage.knockback != 0)
    {
        if(damage.direction != 0)
        {
            comment("The knockback");
            move(damage.knockback, damage.direction);
        }
        else 
            comment("The knockdown");
        Damage kbDamage = new Damage(damage.knockback / 2);
        kbDamage.knockback = 0;
        comment(" does " + kbDamage + "; ");
        takeDamage(kbDamage);
    }
  }
  
  /** Returns String describing character status. 
   * "" for fine, also one or more of 
   * "stunned", "unconscious", "dying", "dead". */
  public String status()
  {
    if(BODY.value <= - original.BODY.value)
      return "dead";
    if(BODY.value <= 0)
      return "dying";
    if(STUN.value <= 0)
      return "unconscious";
    if(stunned) 
      return "stunned";
    return "";
  }
  

  /** Returns true if the character is neither dying, unconscious, nor
   * dead. */
  public boolean isActive()
  {
    if(BODY.value <= - original.BODY.value)
    {
      commentln(name + " is dead; BODY " + BODY.value + ".");
      return false;
    }
    if(BODY.value <= 0)
    { 
      commentln(name + " is dying; BODY " + BODY.value + ".");
      return false;
    }
    if(STUN.value <= 0)
    { 
      commentln(name + " is unconscious; STUN " + STUN.value + ".");
      return false;
    }
    return true;
  }

  /** Returns true if the character acts on the given phase.
   * Based on the character's current SPD. */
  public boolean actsOnPhase(int phase)
  {
    if(phase < 1 || phase > 12) throw new 
      IllegalArgumentException("phase " + phase + 
			       " not between 1 and 12");
    for(float f=12.0f; Math.round(f) >= 1; f -= 12.0/SPD.value)
    {
      if(Math.round(f) == phase) return true;
    }
    return false;
  }
  
  /** Prints a comment on the commentStream, if it is not null. */
  protected void comment(String s)
  {
    if(commentStream != null)
      commentStream.print(s);
  }

  /** Prints a comment line on the commentStream, if it is not null. */
  protected void commentln(String s)
  {
    if(commentStream != null)
      commentStream.println(s);
  }
    
  /** Returns the roll of 1d6. */
  static public final int dieRoll()
  {
    return (int)(Math.random() * 6) + 1;
  }

  /** Returns the roll of 3d6. Used to succeed in attacks, skills, etc. */
  static public final int attackRoll()
  {
    return dieRoll() + dieRoll() + dieRoll();
  }
}
