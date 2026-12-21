package hero.parser;

//import hero.gui.HeroLister;
import hero.*;
import java.awt.*;
import java.util.Vector;
import java.io.*;
import java.net.URL;

/** Separate thread to read in characters. 
 * Saves time staring at a gray box applet. 
 * Populates a vector of heroes, and a matching List.
 * @author George Ruban gruban@geocities.com
 * @version 0.1 7/31/97
 */
public class HeroReader implements Runnable
{
  /** Contains Hero objects. */
  public Vector[] heroVectors;
  
  public List[] heroLists;

    /** True to separate heroes by groups, rather than by name. */
    public boolean listGroups;
 
  /** What to base the filenames on - null for locally */
  URL url;
  
  /** Array of filenames to read in. */
  String[] filenames;
 
  /** True if a given HeroList has been resized for the scrollbar. */
    //boolean[] resized;

  /** True to dump a run-time trace to standard error. */
  public boolean debug=false;

  /** How to parse the text. Hero.SAMBELL or Hero.DEEJAY. */
  public HeroParser parser;

  /** Prints a line to System.err - if debug is true */
  public void trace(String s)
  {
    if(debug) System.err.println(s);
  }

  /** Defaults to SamBell HeroParser with one filename,
    * Deejay with several. */
  public HeroReader(URL url, String[] filenames, 
		    Vector heroVector, List heroList)
  {
    this.url = url;
    this.filenames = filenames;
    heroVectors = new Vector[1];
    heroVectors[0] = heroVector;
    heroLists = new List[1];
    heroLists[0] = heroList;
    // resized = new boolean[heroLists.length];
    if(filenames.length > 1) parser = new Deejay();
    else parser = new SamBell();
  }

  /** Defaults to Deejay HeroParser. Array of
   * herolists must match that of herovectors. */
  public HeroReader(URL url, String[] filenames, 
		    Vector[] heroVectors, List[] heroLists)
  {
    if(heroVectors.length != heroLists.length)throw new 
	IllegalArgumentException("heroVectors.length != heroLists.length " +
				 heroVectors.length + 
				 " != " + heroLists.length);
    this.url = url;
    this.filenames = filenames;
    this.heroVectors = heroVectors;
    this.heroLists = heroLists;
    // resized = new boolean[heroLists.length];
    if(filenames.length > 1) parser = new Deejay();
    else parser = new SamBell();
  }


  /** Adds a new hero to the vectors and lists. */
  void addHero(Hero hero)
  {
    if(hero == null) throw new IllegalArgumentException("addHero: null");
    trace("adding Hero: " + hero.name);
    for(int i=0; i<heroVectors.length; ++i)
    {
      synchronized(heroVectors[i])
      {
          heroVectors[i].addElement(hero);
          if(!listGroups)
              heroLists[i].addItem(hero.name);
          else
          {
              int group;
              // does the group exist already?
              for(group = heroLists[i].countItems()-1; group >=0; --group)
                  if(heroLists[i].getItem(group).equals(hero.group)) break;
              if(group < 0)
                  heroLists[i].addItem(hero.group);
          }
    
          /*
	if(!resized[i]) // HACK to allow room for the scrollbar
	{
	  trace("considering resizing " + i);
	  Dimension size = heroLists[i].size();
	  if(size.height > 20 && size.width > 20)
	  {
	    trace("resizing " + i);
	    size.width -= 20;
	    heroLists[i].resize(size);
	    resized[i] = true;
	    trace("resized " + i);
	  }
	}
    */
      }
    } // end for(i<heroVectors.length)
    trace("added: " + hero.name);
  }

  /** Does the reading. */
  public void run()
  { 
    int heroes = 0;

    trace("HeroReader (" + filenames.length + " filenames) running...");
    if(filenames.length == 1)
    {
		trace("1 filename: " + filenames[0] + " url: " + url);
      try
      {
          InputStream in;
          if(url != null) in = new URL(url, filenames[0]).openStream();
          else in = new FileInputStream(filenames[0]);
		
          while(true)
          {
              Hero hero = parser.readHero(in);
              addHero(hero);
              ++ heroes;
          } // end while(true)
      }
      catch(EOFException expected)
      { }
      catch(Exception e)
      {
          // HACK - run() can't throw IOExceptions, yet that is
          // what we want to do here
          if(debug) e.printStackTrace();
          ByteArrayOutputStream out = new ByteArrayOutputStream();
          PrintStream s = new PrintStream(out);
          e.printStackTrace(s);
          throw new RuntimeException(out.toString());
      }
    }
    else // filenames.length > 1
    {
      for(; heroes<filenames.length; ++heroes)
      {
          try
          {
              InputStream in;
              if(url != null) in = new URL(url, filenames[heroes]).openStream();
              else in = new FileInputStream(filenames[heroes]);
              Hero hero = parser.readHero(in);
              addHero(hero);
          }
          catch(Exception e)
          {
              System.err.println(filenames[heroes] + ":");
              e.printStackTrace();
          }
      }
    }
    trace("HeroReader (" + filenames.length + " filenames) done." + 
	  heroes + " heroes read.");
  }

  /** Test method. */
  public static void main(String args[])
  {
    if(args.length < 1) throw new 
      IllegalArgumentException("Usage: java HeroReader charactersFiles...");
    Frame f = new Frame("Hero Reader");
 /*   HeroLister h =  new HeroLister(args);
    f.add("Center", h);
    f.resize(550, 300);
    f.show();
    h.init();
    h.start();
*/  }
}

