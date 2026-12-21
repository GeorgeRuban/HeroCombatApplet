package hero.gui;

import hero.*;
import hero.combat.*;
import hero.parser.HeroReader;

import java.applet.*;
import java.awt.*;
import java.io.*;
import java.net.URL;
import java.util.Vector;

/** A simple applet to display Combat action.  A demo version is set
 * up at
 * http://www.GeoCities.com/SiliconValley/Vista/2013/CombatApplet.html
 * Please wait a small eternity for the applet to load and read in its
 * characters data file. You will then see two scrolling lists of HERO
 * System characters, three text windows, and a "Fight" button. Select
 * a hero from each list (their statistics will appear in the smaller
 * text windows next to each list) and push the fight button. After
 * another interminable pause, details of their combat will appear in
 * the larger text window at the bottom.  That is all the applet does
 * for now - repeat until satisfied.  
 *
 * @author George Ruban gruban@geocities.com 6/1/97 
 * @version 0.2 6/5/97 - catch and display file reading errors. 
 * @version 0.3 6/16/97 - choice of attack strategies. 
 * @version 0.4 8/1/97 - HeroReader, debugMode
 */

public class CombatApplet extends Applet
{
  /** Displays current round and phase. */
  public Label turnLabel;

  /** Push to start fight between selected heroes. */
  public Button actionButton;

  /** Push to start fight between selected heroes. */
  public Button roundButton;

  /** Push to start fight between selected heroes. */
  public Button turnButton;

  /** Push to separate applet from page. */
  public Button frameButton;

  /** The original page the applet was on. */
  public Container firstParent;

  /** The size of the applet on the page. */
  public Dimension firstSize;

  /** The launched frame. */
  public Frame frame;

  /** Panel for the 3 buttons. */
  public Panel buttonPanel;
  
  /** Panel for the combat */
  public Panel combatPanel;

  /** Displays results of combat. */
  public TextArea combatArea;

  /** Data on first combatant */
  public HeroLister hero1;
  /** Data on second combatant */
  public HeroLister hero2;

  // non-GUI stuff
  
  /** That which is going on. */
  Combat combat;

  /** Catches combat comments. */
  ByteArrayOutputStream commentStream;

  /** True for a run-time trace to System.err. 
   * Yup, it's never set here - so what good is it?
   * Well, there is a child class which sets it to true, but is otherwise
   * identical.
   * @see DebugCombatApplet */
  public boolean debug=false;

  /** Prints a line to System.err - if debug is true */
  public void trace(String s)
  {
    if(debug) System.err.println(s);
  }
  
  /** Places parts - no debugging. */
  public CombatApplet()
  {
    this(false);
  }
  
  /** Constructor with debugging boolean. Places parts only. */
  public CombatApplet(boolean debug)
  {
    this.debug = debug;
    trace("CombatApplet: creating parts...");
    combatArea = new TextArea(15, 65);
    
    turnLabel = new Label("Select 2 Characters");
    actionButton = new Button("Fight Action");
    roundButton = new Button("Fight Round");
    turnButton = new Button("Fight Turn");
    frameButton = new Button("Separate from Page");
    buttonPanel = new Panel();
    combatPanel = new Panel();
    
    trace("CombatApplet: creating HeroListers...");
    hero1 = new HeroLister();
    hero2 = new HeroLister();
    
    trace("CombatApplet: modifying parts...");
    combatArea.setEditable(false);
    combatPanel.setLayout(new BorderLayout());
    combatPanel.add("North", buttonPanel);
    combatPanel.add("Center", combatArea);
    
    buttonPanel.add(turnLabel);
    buttonPanel.add(actionButton);
    buttonPanel.add(roundButton);
    buttonPanel.add(turnButton);
    buttonPanel.add(frameButton);
    
    trace("CombatApplet: placing parts...");
    setLayout(new GridLayout(0, 1));
    add(hero1);
    add(hero2);
    add(combatPanel);

    trace("CombatApplet: parts placed.");
  }
  
  /** Read in file of Sam Bell characters specified as applet
   * parameter "CharactersFile". Display in lists. */
  public void init()
  {
    try
    {
      trace("init: getting code base...");
      URL url = getCodeBase();	 
      Vector[] heroVectors = { hero1.heroVector, hero2.heroVector };
      List[] groupLists = { hero1.groupList, hero2.groupList };

      trace("init: reading Deejay file params...");
      Vector v = new Vector(500);
      String filename = null;
      try
      {
	while(true)
	{
	  filename = getParameter("Deejay" + v.size());
	  if(filename == null) break;
	  v.addElement(filename);
	}
      }
      catch(RuntimeException gpf)
      {
	trace("init: getParameter() failed.");
      }

      trace("init: read " + v.size() + " Deejay file params");

      if(v.size() > 0)
      {
          trace("init: starting Deejay reader...");
          String[] filenames = new String[v.size()];
          v.copyInto(filenames);
          HeroReader deejayReader = 
              new HeroReader(url, filenames, heroVectors, groupLists);
          deejayReader.listGroups = true;
          deejayReader.debug = debug;
          // deejayReader.parser = Hero.DEEJAY;
          new Thread(deejayReader).start();
      }
      
      try
      {
          trace("init: getting CharactersFile...");
          String charactersFile = getParameter("CharactersFile");
          if(charactersFile != null)
          {
              trace("init: starting SamBell reader");
              String[] fileArray = { charactersFile };
              HeroReader samBellReader = 
                  new HeroReader(url, fileArray, heroVectors, groupLists);
              samBellReader.debug = debug;
              // samBellReader.parser = Hero.SAMBELL;
              samBellReader.listGroups = true;
              new Thread(samBellReader).start();
          }
      }
      catch(RuntimeException gpf)
      {
          trace("init: getParameter() failed.");
      }
    }
    catch(Exception e)
    {
      trace("init: Caught an exception.");
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      PrintStream s = new PrintStream(out);
      e.printStackTrace(s);
      combatArea.setText(out.toString());
    }
    trace("init: done.");
  }
  

  /** Catches hero selections and "fight" button pushes. */
  public boolean handleEvent(Event event)
  {
    if(event.target instanceof Button
       && event.id == Event.ACTION_EVENT) // button push
    {	
      trace("handleEvent: button pushed...");

      if(event.target == frameButton)
      {
	trace("handleEvent: frameButton pushed...");
	if(firstParent == null) firstParent = getParent();
	if(firstSize == null) firstSize = size();
	if(frame == null)
	{
	  trace("handleEvent: launching applet from page...");
	  frameButton.setLabel("Return to Page");
	  frame = new Frame("HERO Combat Applet");
	  frame.resize(size().width, size().height);
	  frame.add("Center", this);
	  frame.show();
	  trace("handleEvent: frame launched.");
	}
	else
	{
	  trace("handleEvent: returning applet to page...");
	  frameButton.setLabel("Separate from Page");
	  frame.hide();
	  frame.resize(firstSize.width, firstSize.height);
	  frame = null;
	  firstParent.add(this);
	  trace("handleEvent: applet returned.");
	}
      }
      
      if(event.target == actionButton || 
	 event.target == roundButton || 
	 event.target == turnButton )
      {
	trace("handleEvent: fight button selected...");

	if(hero1.hero == null || hero2.hero == null)
	{
	  trace("handleEvent: no heroes selected.");
	  combatArea.setText("Select a hero from each list!");
	  return true;
	}
	
	if(combat == null || combat.finished() || 
	   !combat.includes(hero1.hero) || !combat.includes(hero2.hero) )
	{	  
	  trace("handleEvent: (re)starting combat...");

      // display combat areas on both hero listers
      hero1.pushButton(hero1.combatButton);
      hero2.pushButton(hero2.combatButton);

	  // combat done, clean up
	  commentStream = new ByteArrayOutputStream();
	  hero1.hero.reinitialize();
	  hero2.hero.reinitialize();
	  combat = new Combat(hero1.hero, hero2.hero, commentStream);
	  trace("handleEvent: new combat created...");
	  combatArea.setText(combat.hero1.name + " versus " + combat.hero2.name);
	  trace("handleEvent: " + combat.hero1.name + 
            " v.s. " + combat.hero2.name);
	}
	
	if(event.target == actionButton) combat.nextAction();
	else if(event.target == roundButton) combat.nextRound();
	else if(event.target == turnButton) combat.nextTurn();
	
	trace("handleEvent: displaying fight results...");
	hero1.setCombatStats();
	hero2.setCombatStats();
	combatArea.setText(commentStream.toString());
	turnLabel.setText("Round " + combat.round + " Phase " + combat.phase);

	trace("handleEvent: displayed fight results.");
	return true;
      }
    } 
    return super.handleEvent(event);
  }
}



