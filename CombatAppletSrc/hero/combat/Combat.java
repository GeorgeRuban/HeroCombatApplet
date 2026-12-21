package hero.combat;
import hero.*;
import hero.parser.SamBell;

import java.io.*;
import java.util.Vector;

/** Class to simulate a 1-1 HERO system combat. */
public class Combat implements Runnable
{
  /** First combatant, with higher DEX. */
  public CombatHero hero1;

  /** Second combatant, with lower DEX. */
  public CombatHero hero2;

  /** Combatant who wins in the end. */
  public CombatHero victor;

  /** Combatant who loses in the end. */
  public CombatHero vanquished;
  
  /** Stream to print combat commentary on, null for none. */
  public PrintStream commentStream;

  /** Current combat phase, 1-12. Starts at 12, surprisingly enough. */
  public int phase;

  /** Current combat round. Starts at 1. */
  public int round;
  
  /** 1-1 combat constructor. */
  public Combat(Hero hero1, Hero hero2, OutputStream out)
  {
    this(new CombatHero(hero1), new CombatHero(hero2), out);
  }

  /** 1-1 combat constructor. */
  public Combat(CombatHero hero1, CombatHero hero2, OutputStream out)
  {
    if(out == null || out instanceof PrintStream)
      commentStream = (PrintStream) out;
    else commentStream = new PrintStream(out);

    // separate out identical names
    if(hero1.name.equals(hero2.name))
    {
      hero1.name += "1";
      hero2.name += "2";
    }

    // sort combatants in order of DEX
    if(hero1.DEX.value >= hero2.DEX.value)
    {
      this.hero1 = hero1;
      this.hero2 = hero2;
    }
    else // swap them
    {
      this.hero1 = hero2;
      this.hero2 = hero1;
      hero1 = this.hero1;
      hero2 = this.hero2;
    }
    phase = 12;
    round = 1;
    hero1.target = hero2;
    hero2.target = hero1;
    hero1.commentStream = hero2.commentStream = commentStream;
    hero2.x = 1;
    hero1.direction = 1;
    hero2.direction = -1;
    // distinguish heroes
    int letter;
    for(letter=0; 
        hero1.name.charAt(letter) == hero2.name.charAt(letter); ++letter);
    hero1.idOffset = hero2.idOffset = letter;
  }

  /** Returns true if the input hero is in this combat. */
  public boolean includes(CombatHero h)
  {
    return (h == hero1 || h == hero2);
  }

  /** Returns true if the battle is over. Also comments on the reason why.
   */
  public boolean finished()
  {
    if(victor != null && vanquished != null)
      return true;
    if(!hero2.isActive())
    {
      victor = hero1;
      vanquished = hero2;
      commentln(victor.name + " wins!");
    }
    if(!hero1.isActive())
    {
      victor = hero2;
      vanquished = hero1;
      commentln(victor.name + " wins!");
    }
    return (victor != null && vanquished != null);
  }
  
    /** Only null at beginning of combat */
    Vector heroesThisSegment;

  /** Run the combatant action.
   * This is the main method of the class. */
  public void nextAction()
  {
    if(finished()) return;
    
    // beginning of combat? Always phase 12, both act
    if(heroesThisSegment == null)
    {
        heroesThisSegment = new Vector(2);
        heroesThisSegment.addElement(hero1);
        heroesThisSegment.addElement(hero2);
    }
    
    // do we need time to pass?
    while(heroesThisSegment.size() == 0)
    {
        if(++phase > 12){
            hero1.recover();
            hero2.recover();
            phase = 1;
            ++round;
        }
        if(hero1.actsOnPhase(phase)) heroesThisSegment.addElement(hero1);
        if(hero2.actsOnPhase(phase)) heroesThisSegment.addElement(hero2);
    }
    
    commentln("Round " + round + ", phase " + phase + ":");
    ((CombatHero)heroesThisSegment.elementAt(0)).act();
    heroesThisSegment.removeElementAt(0);
    
    // graphic display
    // commentln(toString());
  }
  
  /** Run a round of the combat, through phase 12. */
  public void nextRound()
  {
      do 
          nextAction();
      while((phase < 12 || heroesThisSegment.size() > 0)
            && !finished());
  }

  /** Run a turn of the combat, through a round divisible by 5. */
  public void nextTurn()
  {
      do
          nextRound();
      while ( round != round/5 * 5 && !finished());
  }

  /** Run the entire combat. */
  public void run()
  {
    while(!finished()) 
      nextAction();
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

  /** Returns a line of character positions. */
  public String toString()
  {
      int letter;
      
      // distinguish heroes
      for(letter=0; 
          hero1.name.charAt(letter) == hero2.name.charAt(letter); ++letter);
      
      // Change to use flexible values depending on x's?
      // Translate and scale? Print min, max at ends?
      // Currently this WILL break if hero1 and hero2 are more than 60 apart,
      // and could break if they are more than 30 hexes apart.
      int distance = hero2.x - hero1.x + 1; // inclusive
      if(distance < 60) distance = 60;
      StringBuffer buf = new StringBuffer(distance);
      for(int i=0; i < distance; ++i)
          buf.append(".");
      int mid = distance / 2;
      if(hero1.x < -mid) mid = -hero1.x;
      else if(hero2.x >= mid) mid = distance -hero2.x -1;

      try {
          // mark the original midpoint.
          if(mid >= 0 && mid < distance) buf.setCharAt(mid, '_');
          buf.setCharAt(hero1.x + mid, hero1.name.charAt(letter));
          buf.setCharAt(hero2.x + mid, hero2.name.charAt(letter));
      }
      catch(StringIndexOutOfBoundsException e)
      {
          System.err.println("distance:" + distance + " mid:" + mid +
                             " hero1.x:" + hero1.x + " hero2.x:" + hero2.x);
          throw e;
      }
      
      return buf.toString();
  }
    

  /** Test run either with default heros, or parsed from file named on command line. */
  public static void main(String args[]) throws IOException
  {
      Hero alpha = null;
      Hero beta = null;
      if(args.length == 0)
      {
          alpha = new Hero();
          beta = new Hero();
          alpha.name = "alpha";
          beta.name = "beta";
      }
	 else if(args.length == 3)
      {
	      SamBell parser = new SamBell();
          FileInputStream in = new FileInputStream(args[0]);
          while(alpha == null || beta == null)
          {
              Hero h = parser.readHero(in);
              if(h.name.equals(args[1])) alpha = h;
              if(h.name.equals(args[2])) beta = h;
          }
      } 
      else throw new 
          IllegalArgumentException("Usage: java Combat [file hero1 hero2]");

      System.out.println(alpha);
      System.out.println(beta);

	CombatHero alpha_combat = new CombatHero(alpha), 
	beta_combat = new CombatHero(beta);
	
      System.out.println(alpha_combat);
      System.out.println(beta_combat);
      
      Combat combat = new Combat(alpha_combat, beta_combat, System.out);
      combat.run();
  }
  
}
