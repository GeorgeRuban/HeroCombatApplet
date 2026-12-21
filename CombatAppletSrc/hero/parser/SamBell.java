package hero.parser;

import hero.*;
import java.io.*;   // for input stream stuff
import java.util.*; // for Vector stuff

/** Class to parse Sam Bell's heroes from text.  This class is filled
 * with messy text parsing, but at least it should be restricted to
 * here.
 * @author George Ruban gruban@geocities.com 5/28/97
 * @version 0.2 5/29/97 added tar header support
 * @version 0.3 6/30/97 added lots of new powers
 * @version 0.4 7/23/97 added toString(Hero)
 * @version 0.5 7/23/97 extended HeroParser
 */
public class SamBell extends HeroParser
{ 
  /** Default group name to stuff characters into. */
  public static String defaultGroup;

  /** Reads a complete line from the DataInputStream, appends to buffer. */
  private static String readLine(DataInputStream in, StringBuffer buf)
    throws IOException
  {
    String line = in.readLine();
    if(line == null) throw new EOFException();
    buf.append(line).append('\n');
    return line;
  }

  /** Reads a complete non-blank line from the DataInputStream. */
  private static String trimmedLine(DataInputStream in, StringBuffer buf)
    throws IOException
  {
    String line;
    do
    {
      line = readLine(in, buf);
      line = line.trim();
    }
    while(line.length() == 0);

    // System.out.println(line);
    return line;
  }
  
  /** Tries to parse a Sam Bell-style character from a TAR stream.
   * On a failure, throws some kind of RuntimeException.
   * It may be a good idea to use a BufferedInputStream here,
   * mark() before calling this function, so on failure can reset(). 
   * @see BufferedInputStream
   * @see #readHero
   */ 
/*  public Hero readHero(TarInputStream in) throws IOException
  {
    // skip all files named Intro, history, or roster, otherwise use the
    // leading directory name as the hero group
    while(true)
    {
      TarHeader header = in.header;
      
      if(header.name.endsWith("/")
	 || header.name.endsWith("Intro") 
	 || header.name.endsWith("roster")
	 || header.name.endsWith("history") 
	 || header.name.endsWith("base")
	 || header.name.endsWith("intro"))
      {
	in.skipFile();
      }
      else
      {
	int i = header.name.indexOf("/");
	if(i > 0) defaultGroup = header.name.substring(0, i);
	break;
      }
    }

    Hero hero = readHero((InputStream) in);
    
    // deal with miscellaneous junk after copyright in tar files
    in.skipFile();

    return hero;
  }
*/  

  /** Tries to parse a single Sam Bell-style character from the
   * input stream. On a failure, throws some kind of RuntimeException.
   * It may be a good idea to use a BufferedInputStream here,
   * mark() before calling this function, so on failure can reset(). 
   * @see BufferedInputStream
   */
  public Hero readHero(InputStream inputStream) throws IOException
  {
    DataInputStream in = new DataInputStream(inputStream);
    Hero hero = new Hero();
    hero.parser = Hero.SAMBELL;
    StringBuffer errorBuf = new StringBuffer();
    StringBuffer textBuf = new StringBuffer();
    
    String line = trimmedLine(in, textBuf);

    if(line.endsWith(":"))
    {
      defaultGroup = line.substring(0, line.length()-1);
      line = trimmedLine(in, textBuf);
    }    
    hero.group = defaultGroup;
    int secretIdIndex = line.indexOf('(');
    if(secretIdIndex < 0)
      hero.name = line;
    else
    {
      hero.name = line.substring(0, secretIdIndex).trim();
      hero.secretId = line.substring(secretIdIndex).trim();
      if(hero.secretId.startsWith("(") && hero.secretId.endsWith(")"))
	hero.secretId = 
	  hero.secretId.substring(1, hero.secretId.length()-1).trim();
    }
    
    hero.player = "Sam Bell";

    int nameLines = 1;
    int i = 0;
    for( ; ; ++i)
    {
      line = readLine(in, textBuf);

      // allow blank lines to break up multipowers
      if(line.trim().length()==0 && i < hero.characteristics.length)
      {
	--i;
	continue;
      }
      
      // deal with 2-line name - if the second line 
      // doesn't start with a number,
      // append it to the hero name
      if(i == 0 && !Character.isDigit(line.trim().charAt(0)) 
	 && nameLines < 2)
      {
	hero.name += " " + line;
	--i;
	++ nameLines;
	continue;
      }

      String power;
      
      if(i < hero.characteristics.length)
      {
	Characteristic stat = hero.characteristics[i];
	StringBuffer powerBuf = new StringBuffer();
	// read characteristics
	StringTokenizer st = new StringTokenizer(line);
	
	String value = st.nextToken();
	stat.setValue(value);

	if((stat.name.length() < 4 && 
	    !stat.name.equalsIgnoreCase(st.nextToken()))
	   || (stat.name.length() >= 4 &&
	       !stat.name.substring(0,2).equalsIgnoreCase
	       (st.nextToken().substring(0,2))))
	  throw new IllegalArgumentException(hero.name + ": could not parse " +
					     stat.name);
	stat.setCost(st.nextToken(), errorBuf);

	while(st.hasMoreTokens())
	{
	  powerBuf.append(st.nextToken());
	  if(st.hasMoreTokens())
	    powerBuf.append(' ');
	}
	power = powerBuf.toString();
      }
      else // (i >= hero.characteristics.length)
      {
	power = line.trim();
	if(i < hero.characteristics.length +2)
	{
	  // get rid of --- and total cost of characteristics
	  int j = power.indexOf(' ');
	  if(j > 0) power = power.substring(j).trim();
	  else power = "";
	}
	// check for end of powers
	if(power.endsWith("--"))
	  break;

	// no end of powers, just copyright
	if(line.startsWith("===="))
	{
	  hero.copyright = line;
	  do
	  {
	    line = readLine(in, textBuf);
	    hero.copyright += "\n" + line;
	  }
	  while(!line.startsWith("===="));
	  break;
	}
      }
      // leave in 0-length lines here to break up multipowers
      hero.powers.addElement(power);
    }

    // if the copyright has already been read, no notes or disads expected
    if(hero.copyright == null)
    {
      // get rid of powers cost
      readLine(in, textBuf);
      
      // read to start of disads or notes, if any
      line = trimmedLine(in, textBuf);
      
      if(line.startsWith("100") && line.length() <=5)
      {
	// found disadvantages
	while(true)
	{
	  line = readLine(in, textBuf).trim();
	  if(line.length() == 0 || line.startsWith("====")) 
	    break;
	  else if(line.endsWith("--"))
	  {
	    readLine(in, textBuf); // for disad total
	    line = trimmedLine(in, textBuf); // start notes, if any
	    break;
	  }      
	  hero.disadvantages.addElement(line);
	}
      }
      
      // read notes, if any
      
      StringBuffer notesBuf = new StringBuffer();
      while(!line.startsWith("===="))
      {
	if(line.startsWith("Note:")) 
	  line = line.substring("Note:".length()).trim();
	else if(line.startsWith("Notes:")) 
	  line = line.substring("Notes:".length()).trim();
	
	notesBuf.append(line).append('\n');
	line = readLine(in, textBuf);
      }
      
      if(notesBuf.toString().trim().length() > 0)
	hero.notes = notesBuf.toString();
      
      // read to the end of the copyright
      hero.copyright = line;
      do
      {
	line = readLine(in, textBuf);
	hero.copyright += "\n" + line;
      }
      while(!line.startsWith("===="));
    } // end if(hero.copyright == null)

    if(errorBuf.length() > 0) 
      hero.errors = errorBuf.toString();
    
    hero.text = textBuf.toString();
	
    // any email in the copyright?
    parseEmail(hero);
    // turn the Strings into actual Powers
    parsePowers(hero);
    
    // turn the Strings into actual Powers
    parseDisadvantages(hero);
    
    hero.calculateCost();

    return hero;
  }

  /** Turns a hero's powers String Vector into a Vector of Powers. */
  static void parsePowers(Hero hero)
  {
    // catch untagged multipower slots
    boolean inMultipower = false;
    
    if(hero.powers.size() <= 0) return;

    StringTokenizer tok;
    Vector powersVec = new Vector(hero.powers.size());
    
    // concatenate sentences not starting with numbers
    for(int i=0; i<hero.powers.size(); ++i)
    {
      // delete 0-length strings
      if(((String)(hero.powers.elementAt(i))).length() == 0)
      {
          hero.powers.removeElementAt(i);
          inMultipower = false;
          --i;
          continue;
      }

      Power power = new Power();
      tok = new StringTokenizer((String)hero.powers.elementAt(i));
      try
      {
	String first = tok.nextToken();
	char c = first.charAt(first.length()-1);
	if(c == 'm' || c == 'u')
	{
	  power.multipowerSlot = c;
	  power.cost = Integer.parseInt(first.substring(0, first.length()-1));
	  power.text = ((String)hero.powers.elementAt(i)).
	    substring(first.length()+1).trim();
	}	
	else
	{
	  power.cost = Integer.parseInt(first);
	  power.text = ((String)hero.powers.elementAt(i)).
	    substring(first.length()).trim();

	  // handle the "3 u +20pd Armor" case
	  if(power.text.startsWith("u ") || power.text.startsWith("m "))
	  {
	    power.multipowerSlot = power.text.charAt(0);
	    power.text = power.text.substring(1).trim();
	  }
	}
	if(inMultipower)
	{
	  if(power.multipowerSlot != 0 ||  // labeled slots
	     power.text.indexOf("End Reserve") >=0) 
	    inMultipower = false; 
	  else power.multipowerSlot = 'u';	  
	}
	else
	{ 
	  if(power.text.startsWith("Multipower") 
	     || (power.text.indexOf(" Multipower") > 0))
	  inMultipower = true;
	}
    if(power.text.length() > 0)
        powersVec.addElement(power);
      }
      catch(NumberFormatException e)
      {
	String text = (String)hero.powers.elementAt(i);
	String TEXT = text.toUpperCase();

	if(!TEXT.startsWith("MARTIAL ART") 
	   && !TEXT.startsWith("NOTE") 
	   && powersVec.size() > 0)
	  ((Power)powersVec.lastElement()).text += ' ' + text;
	else
	{
	  power.text = text;
	  powersVec.addElement(power);
	}
      }
    }
    hero.powers = powersVec;
  }

  /** Turns a hero's disadvantages String Vector into a Vector of 
   * Disadvantages. */
  static void parseDisadvantages(Hero hero)
  {
    if(hero.disadvantages.size() <= 0) return;
    
    StringTokenizer tok;
    Vector disadvantagesVec = new Vector(hero.disadvantages.size());
    
    // concatenate sentences not starting with numbers
    for(int i=0; i<hero.disadvantages.size(); ++i)
    {
      Disadvantage disadvantage = new Disadvantage();
      // System.out.println(hero.disadvantages.elementAt(i));
      
      tok = new StringTokenizer((String)hero.disadvantages.elementAt(i));
      try
      {
	String first = tok.nextToken();
	disadvantage.cost = Integer.parseInt(first);
	disadvantage.text = ((String)hero.disadvantages.elementAt(i)).
	  substring(first.length()).trim();
	disadvantagesVec.addElement(disadvantage);
      }
      catch(NumberFormatException e)
      {
	if(disadvantagesVec.size() > 0)
	  ((Disadvantage)disadvantagesVec.lastElement()).text += ' ' + 
	    (String)hero.disadvantages.elementAt(i);
	else
	  disadvantage.text = ((String)hero.disadvantages.elementAt(i));
      }
      catch(NoSuchElementException e)
      {
	throw new 
	  NoSuchElementException(i + ": \"" + 
				 (String)hero.disadvantages.elementAt(i)
				 +"\"");
	
      }
      
    }
    hero.disadvantages = disadvantagesVec;
  }


  /** Returns the Hero in SamBell format. Hopefully. */
  public static String toString(Hero h)
  {    
    StringBuffer buf = new StringBuffer();
    
    if(h.group != null) buf.append(h.group).append(":\n");
    buf.append("\t").append(h.name);
    if(h.secretId != null) buf.append(" (").append(h.secretId).append(")");
    buf.append("\n\n");
    int i;
    for(i = 0; i< h.characteristics.length; ++i)
    {
      Characteristic c = h.characteristics[i];
      if(c.value == c.boughtValue) 
	buf.append(c.value);
      else 
	buf.append(c.boughtValue).append("/").append(c.value);
      buf.append("\t").append(c.name).append("\t").append(c.cost);
      if(i<h.powers.size()) buf.append("\t").append(h.powers.elementAt(i));
      buf.append("\n");
    }
    buf.append("\t\t----\t");
    if(++i<h.powers.size()) buf.append("\t").append(h.powers.elementAt(i));
    buf.append("\n");
    buf.append("\t\t").append(h.calculateCharacteristicsCost());
    if(++i<h.powers.size()) buf.append("\t").append(h.powers.elementAt(i));
    buf.append("\n");
    while(++i<h.powers.size()) 
      buf.append("\t\t\t").append(h.powers.elementAt(i)).append("\n");
    buf.append("\t\t\t----\n");
    buf.append("\t\t\t+ ").append(h.calculatePowersCost()).append(" = ")
      .append(h.calculateCost()).append("\n");
    
    buf.append("\n\n100+\n");
    for(i=0; i<h.disadvantages.size(); ++i)
    {
      buf.append(h.disadvantages.elementAt(i)).append("\n");
    }
    buf.append("----\n");
    buf.append(h.calculateDisadvantagesCost()).append("\n");

    if(h.notes != null) buf.append("Notes:\t").append(h.notes).append("\n");
    if(h.errors != null) buf.append("Errors:\t").append(h.errors).append("\n");
    if(h.copyright != null) buf.append(h.copyright).append("\n");
    else buf.append("========================================" +
		    "=======================================\n" +
		    "No copyright.\n" +
		    "========================================" +
		    "=======================================\n");
    return buf.toString();
  }

  /** Reads from stdin with no arguments, or from files with them. */
  public static void main(String[] args) throws IOException
  {
    SamBell s = new SamBell();
    try
    {
      if(args.length == 0)
	while(true)
	{
	  Hero hero = s.readHero(System.in);
	  System.out.println(hero);
	}
      else
	for (int i=0; i<args.length; ++i)
	{
	  InputStream in = (InputStream) new FileInputStream(args[i]);
/*	  TarInputStream tarIn;
	  if(args[i].endsWith(".tar"))
	  {
	    tarIn = new TarInputStream(in);
	  } 
	  else 
	    tarIn = null;
*/	  while(true)
	  {
	    Hero hero;
	/*    if(tarIn != null)
	      hero = readHero(tarIn);
	    else */
	      hero = s.readHero(in);
	    
	    System.out.println(hero);
	  }
	}
    } 
    catch(EOFException expected)
    {}
  }
}
