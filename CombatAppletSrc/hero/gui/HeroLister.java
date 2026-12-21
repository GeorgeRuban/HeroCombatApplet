package hero.gui;

import hero.*;
import hero.parser.*;
import hero.combat.CombatHero;

import java.applet.*;
import java.awt.*;
import java.io.*;
import java.net.URL;
import java.util.*; // for Vector, StringTokenizer

/** A simple applet to display a list of parsed HERO system characters.
 * Used as a component by CombatApplet. A demo version is set
 * up at
 * http://www.GeoCities.com/SiliconValley/Vista/2013/HeroLister.html
 * Please wait a small eternity for the applet to load and read in its
 * characters data file. You will then see two scrolling lists of HERO
 * System characters, three text windows, and a "Fight" button. Select
 * a hero from each list (their statistics will appear in the smaller
 * text windows next to each list) and push the fight button. After
 * another interminable pause, details of their combat will appear in
 * the larger text window at the bottom.  That is all the applet does
 * for now - repeat until satisfied.  
 *
 * @author George Ruban gruban@geocities.com 7/10/97 
 * @version 0.1 7/10/97 - HeroReader, debugMode
 * @version 0.2 8/13/97 - Skill Levels
*/
public class HeroLister extends Applet
{
  /** Scrolling list of hero names, matching heroVector. */
  public java.awt.List heroList;

  /** Scrolling list of group names, matching heroVector. */
  public java.awt.List groupList;

  /** Scrolling list of ways to parse the editArea. */
  public java.awt.List parserList;

  /** Displays parsed + original text of selected hero, for listing. */
  public TextArea parsedArea;

  /** Displays original text of selected hero, for editing. */
  public TextArea editArea;

  /** Displays combat stats of hero selected in list. */
  public TextArea combatStatsArea;

  /** Displays original text of selected hero, for editing. */
  public Panel editPanel;

  /** Displays parsed + original text of selected hero. */
  public Panel parsedPanel;

  /** Displays heroList and groupList. */
  public Panel listPanel;

  /** Displays combat stats and action choices of selected hero. */
  public Panel combatPanel;

  /** Choices of assigning skill levels. */
  public Panel levelsPanel;

  /** Displays tab selectors for panels. */
  public Panel buttonPanel;

  /** Panel which flips based on button pushes. */
  public Panel cardPanel;

  /** Displays combat panel. */
  public Button combatButton;

  /** Displays edit panel. */
  public Button editButton;

  /** Displays parsed panel. */
  public Button parsedButton;

  /** Adds a new (unitialized) hero to the list. */
  public Button addButton;

  /** Flips between panels */
  public CardLayout layout;

  /** Combat options list for hero */
  public java.awt.List heroStrategy;

  /** True to use Knockdown, when possible instead of knockback. */
  public Checkbox useKnockdown;

  /** Unassigned skill levels */
  public Label freeLevels;
  /** OCV-only skill levels */
  public Label OCVOnlyLevels;
  /** DCV-only skill levels */
  public Label DCVOnlyLevels;
  /** OCV skill levels */
  public TextField OCVLevels;
  /** DCV skill levels */
  public TextField DCVLevels;
  /** Damage skill levels */
  public TextField damageLevels;
  
  // non-GUI stuff
  
  /** Selected hero */
  public CombatHero hero = new CombatHero(new Hero());
  
  /** Vector of heroes, matching heroList. */
  public Vector heroVector = new Vector();

  /** Direct filenames read. */
  public String[] filenames;

  /** Set up to read a file directly. */
  public HeroLister(String[] filenames)
  {
    this();
    this.filenames = filenames;
  }

  /** Set up the GUI elements only. */
  public HeroLister()
  {
    combatStatsArea = new TextArea(6, 50);
    combatStatsArea.setEditable(false);
    parsedArea = new TextArea(6, 50);
    parsedArea.setEditable(false);
    editArea = new TextArea(6, 70);
    editArea.setEditable(true);

    // use monospace fonts for editable area
    // makes space formatting look better.
    editArea.setFont(new Font("Courier", Font.PLAIN, 12));

    combatButton = new Button("Combat Stats");
    editButton = new Button("Edit Hero");
    parsedButton = new Button("Select Hero");
    addButton = new Button("Add New Hero");

    parsedPanel = new Panel();
    listPanel = new Panel();
    editPanel = new Panel();
    combatPanel = new Panel();
    levelsPanel = new Panel();

    useKnockdown = new Checkbox("Knockdown");

    freeLevels = new Label("  ");
    OCVOnlyLevels = new Label("  ");
    DCVOnlyLevels = new Label("  ");
    OCVLevels = new TextField("  ");
    DCVLevels = new TextField("  ");
    damageLevels = new TextField("  ");

    OCVLevels.setEditable(false);
    DCVLevels.setEditable(false);
    damageLevels.setEditable(false);

    levelsPanel.setLayout(new FlowLayout(FlowLayout.CENTER, 0, 0));
    levelsPanel.add(useKnockdown);
    levelsPanel.add(new Label("Free Levels:"));
    levelsPanel.add(freeLevels);
    levelsPanel.add(new Label("OCV:"));
    levelsPanel.add(OCVLevels);
    levelsPanel.add(OCVOnlyLevels);
    levelsPanel.add(new Label("DCV:"));
    levelsPanel.add(DCVLevels);
    levelsPanel.add(DCVOnlyLevels);
    levelsPanel.add(new Label("Damage:"));
    levelsPanel.add(damageLevels);

    buttonPanel = new Panel();
    buttonPanel.setLayout(new FlowLayout(FlowLayout.CENTER, 5, 0));
    buttonPanel.add(parsedButton);
    buttonPanel.add(combatButton);
    buttonPanel.add(editButton);
    buttonPanel.add(addButton);

    heroList = new java.awt.List(8, false);
    groupList = new java.awt.List(8, false);
    heroStrategy = new java.awt.List(8, false);

    listPanel.setLayout(new BorderLayout());
    listPanel.add("West", groupList);
    listPanel.add("East", heroList);

    parsedPanel.setLayout(new BorderLayout());
    parsedPanel.add("Center", parsedArea);
    parsedPanel.add("West", listPanel);

    parserList = new java.awt.List(3, false);
    for(int i=0; i<AllParsers.NPARSERS;++i)
    	parserList.addItem(AllParsers.toString(i) + " format");
 
    editPanel.setLayout(new BorderLayout());
    editPanel.add("Center", editArea);
    editPanel.add("West", parserList);
    
    combatPanel.setLayout(new BorderLayout());
    combatPanel.add("West", heroStrategy);
    combatPanel.add("Center", combatStatsArea);
    combatPanel.add("South", levelsPanel);

    cardPanel = new Panel();
    layout = new CardLayout();
    cardPanel.setLayout(layout);
    cardPanel.add(parsedButton.getLabel(), parsedPanel);
    cardPanel.add(combatButton.getLabel(), combatPanel);
    cardPanel.add(editButton.getLabel(), editPanel);

    setLayout(new BorderLayout());
    add("North", buttonPanel);
    add("Center", cardPanel);

    pushButton(parsedButton); // start with the "select hero" panel showing
  }
  
  /** Reads the supplied heroVector into the GUI list. */
  public void initHeroList()
  {
    synchronized(heroVector)
    {
      for(int i=0; i<heroVector.size(); ++i)
      {
	    heroList.addItem(((Hero)heroVector.elementAt(i)).name);
      }
    }
  }

  /** Read in file of Sam Bell characters specified as applet
   * parameter "CharactersFile". Display in lists. */
  public void init()
  {
    try
    {
      URL url = null; 
      try{ 
          url = getCodeBase();	 
      } catch(RuntimeException noBrowser)
      { }

      if(filenames == null)
      {
          Vector v = new Vector(500);
          String filename = null;
          while(true)
          {
              filename = getParameter("Deejay" + v.size());
              if(filename == null) break;
              v.addElement(filename);
          }
	      if(v.size() > 0)
          {
              filenames = new String[v.size()];
              v.copyInto(filenames);
          }
      }	
      
      if(filenames != null)
      {
          HeroReader deejayReader = 
              new HeroReader(url, filenames, heroVector, groupList);
          deejayReader.listGroups = true;
          // deejayReader.parser = Hero.DEEJAY;
          new Thread(deejayReader).start();
      }

      try
      {
	String charactersFile = getParameter("CharactersFile");
	if(charactersFile != null)
	{
	  String[] samBellArray = { charactersFile };
	  HeroReader samBellReader = 
	    new HeroReader(url, samBellArray, heroVector, groupList);
      samBellReader.listGroups = true;
      // samBellReader.parser = Hero.SAMBELL;
 	  new Thread(samBellReader).start();
	}
      }
      catch(RuntimeException noBrowser)
      { }
    }
    catch(Exception e)
    {
      parsedArea.setText(e.toString());
    }
  }
  

  /** Catches hero and strategy selections.
   * The event is also passed on to the parent - just in case. */
  public boolean handleEvent(Event event)
  {
    // workaround for disgraceful MS Internet Explorer 4.72 Java bug - 
    // heroStrategy.clear() calls this! Then heroStrategy.getSelectedIndex()
    // bombs with ArrayOutOfBounds()!!!
    if(clearingList) return super.handleEvent(event);


    if(event.id == Event.LIST_SELECT)
    {
      int index = ((Integer)event.arg).intValue();

      if(event.target == groupList)
      {
          setGroup(groupList.getItem(index));
          return true;
      }
      else if(event.target == heroList)
      {
          String group = groupList.getSelectedItem();
          if(group == null) return true;
          for(int i=0; i < heroVector.size(); ++i)
          {
              Hero h = (Hero)heroVector.elementAt(i);
              if(h.group.equals(group))
              {
                  --index;
                  if(index < 0)
                  {
                      setHero((Hero) heroVector.elementAt(i));
                      return true;
                  }
              }
          }
      }
      else if(event.target == heroStrategy)
      {
          hero.selectAction(index);
          setSkillLevels();
          return true;
      }
      else if(event.target == parserList)
      {
          hero.parser = index;
          return true;
      }      
    }
    else if(event.id == Event.ACTION_EVENT
	    && event.target instanceof Button) // switch panels
    {
        pushButton((Button)event.target);
        return true;
    }
    else if(event.target instanceof TextField && 
	    (event.id == Event.ACTION_EVENT || event.id == Event.LOST_FOCUS))
    {
      try
      {
          hero.assignSkillLevels(Integer.parseInt(OCVLevels.getText()), 
                                 Integer.parseInt(DCVLevels.getText()), 
                                 Integer.parseInt(damageLevels.getText()));
      }
      catch(NumberFormatException e) { e.printStackTrace(); }
      setSkillLevels();
    }
    else if(event.target instanceof Checkbox) // switch panels
        hero.useKnockdown = useKnockdown.getState();
    
    return super.handleEvent(event);
  }

    /** Changes the "tabbed" display in response to a button push. */
    public void pushButton(Button button)
    {
        // did the hero get edited?
        if(editArea.isShowing() && 0 <= heroVector.indexOf(hero.original))
        {
            String text = editArea.getText();
            if(text.trim().length() == 0)// revert to original
            { 
                editArea.setText(hero.text);
                parserList.select(hero.parser);
            }
            else if(text != hero.text && !text.equals(hero.text))
            {
                try {
                    StringBufferInputStream in = new 
                        StringBufferInputStream(text);
                    Hero h;
                    HeroParser p = AllParsers.newParser(hero.parser);
					if(p instanceof SamBell) 
						((SamBell)p).defaultGroup = hero.group;
					h = p.readHero(in);	
	    
                    if(button == addButton)
                    {
                        addHero(); // implies selecting the new hero
                    }

                    int i = heroVector.indexOf(hero.original);

                    synchronized(heroVector)
                    {
                        // change name in list, if necessary
                        if(!hero.original.name.equals(h.name))
                        {
                            heroList.replaceItem(h.name, heroList.getSelectedIndex());
                        }
                        heroVector.setElementAt(h, i);
                    }
                    setHero(h);
                }
                catch(Exception e)
                {
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    PrintStream s = new PrintStream(out);
                    e.printStackTrace(s);
                    
                    editArea.setText(out + "\n"
                                  + "Delete this message to continue editing;\n"
                                  + "delete all text to revert to original.\n"
                                  + "----------------------------------------\n"
+ text);
                    return; // do not change window on error
                }
            }
        } // end did the hero get edited
        else if(button == addButton)
        {
            addHero(); // implies selecting the new hero
        }

        // disable only the button matching the current display
        if(parsedArea.isShowing()) parsedButton.enable();
        else if(combatStatsArea.isShowing()) combatButton.enable();
        else if(editArea.isShowing()) editButton.enable();
        if(button != addButton) button.disable();

        layout.show(cardPanel, button.getLabel());
    }
    

  /** Adds an unitialized hero to the list, and selects it. */
  public void addHero()
  {
    Hero h = new Hero();
    h.text = SamBell.toString(h);
    synchronized(heroVector)
    {
      heroVector.addElement(h);
      heroList.addItem(h.name);
      heroList.select(heroList.countItems() -1);
    }
    setHero(h);
  }

    /** Displays the input group in the heroList. Adds it to groupList
    * if necessary. */
    public void setGroup(String group)
    {
      clearingList = true;
      heroList.clear();
      clearingList = false;

        if(groupList.getSelectedItem() == null 
           || !groupList.getSelectedItem().equals(group))
        {
            int g;
            for(g=groupList.countItems()-1; g >= 0; --g)
            {
                if(group.equals(groupList.getItem(g)))
                {
                    groupList.select(g);
                    break;
                }
            }
            if(g < 0) // new group
            {
                groupList.addItem(group);
                groupList.select(groupList.countItems()-1);
            }
        }
        
        for(int i=0; i < heroVector.size(); ++i)
        {
            Hero h = (Hero)heroVector.elementAt(i);
            if(h.group.equals(group))
                heroList.addItem(h.name);
        }
    }
    

  /** Displays the input hero. It would be nice if this was one
    * of the HeroList... */
  public void setHero(Hero h)
  {	
      if(!h.group.equals(groupList.getSelectedItem()))
      {
          setGroup(h.group);
          for(int i = heroList.countItems()-1; i>=0; --i)
          {
              if(h.name.equals(heroList.getItem(i)))
              {
                  heroList.select(i);
                  break;
              }
          }
      }
    hero = new CombatHero(h);
    setCombatStats();
    parsedArea.setText(hero.original.toString());
    combatStatsArea.setText(hero.toString());
    editArea.setText(hero.text);
  }
  

  /** Refreshes the combat stats for the hero. Includes setCombatOptions().
   */
  public void setCombatStats()
  {   
    setCombatOptions();
    combatStatsArea.setText(hero.toString());
  }

  /** Sets the skill levels fields for the hero. */
  public void setSkillLevels()
  {
    if(hero == null) return;

    freeLevels.setText("" + hero.freeLevels);
    OCVOnlyLevels.setText("+ " + hero.OCVOnlyLevels);
    DCVOnlyLevels.setText("+ " + hero.DCVOnlyLevels);
    OCVLevels.setText("" + hero.OCVLevels);
    DCVLevels.setText("" + hero.DCVLevels);
    damageLevels.setText("" + hero.damageLevels);

    if(heroStrategy.getSelectedIndex() >= hero.NUMBER_SPECIAL_ACTIONS
       && hero.freeLevels > 0)
    {
      OCVLevels.setEditable(true);
      DCVLevels.setEditable(true);
      damageLevels.setEditable(true);
    }
    else
    {
      OCVLevels.setEditable(false);
      DCVLevels.setEditable(false);
      damageLevels.setEditable(false);
    }
  }
  
  /** Disgraceful workaround for MS Internet Explorer 4.72 bug.
   * It seems to call handleEvent from a handleEvent call...
   * specifically setSkillLevels is called in heroStrategy.clear()! */
  private boolean clearingList = false;


  /** Sets the combat options list for the hero. */
  public void setCombatOptions()
  {
    // nasty workaround
    clearingList = true;
    heroStrategy.clear();
    clearingList = false;

    if(hero == null) return;
    Vector actions = hero.findActions();
    for(int i=0; i<actions.size(); ++i)
    {
      heroStrategy.addItem(actions.elementAt(i).toString());
    }
    int i = actions.indexOf(hero.actionChoice);
    if(i < 0) i = actions.indexOf(hero.RANDOM_ACTION);
    heroStrategy.select(i);

    useKnockdown.setState(hero.useKnockdown);
    hero.selectAction(hero.actionChoice);
    setSkillLevels();
  }
}



