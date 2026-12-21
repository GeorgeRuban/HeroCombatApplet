package hero.parser;

import hero.*;
import java.io.*;   // for input stream stuff
import java.util.*; // for Vector stuff

/** Class to parse Deejay's Unofficial Champions Write-up Page
 * heroes from HTML text.  This class is filled
 * with messy text parsing, but at least it should be restricted to
 * here.
 * @author George Ruban gruban@geocities.com 7/24/97
 * @version 0.1 7/24/97 based on SamBell class
 */
public class Deejay extends HeroParser
{ 
  /** Reads a complete line from the DataInputStream, appends to buffer. */
  public String readLine(DataInputStream in, StringBuffer buf)
    throws IOException
  {
    String line = in.readLine();
    if(line == null) throw new EOFException();

    // later, an actual line is treated as important.
    if(line.endsWith(",<br>") || 
       (line.endsWith("-<br>") && 
	!Character.isDigit(line.charAt(line.length()-6)))) 
      line += in.readLine();

    line = dehtml(line);
    buf.append(line).append('\n');

    return line;
  }

  /** Reads a complete non-blank line from the DataInputStream. */
  public String trimmedLine(DataInputStream in, StringBuffer buf)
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

  /** Removes all HTML formatting from the input. */


  /** Tries to parse a single Deejay-style character from the
   * input stream. On a failure, throws some kind of RuntimeException.
   * It may be a good idea to use a BufferedInputStream here,
   * mark() before calling this function, so on failure can reset(). 
   * @see BufferedInputStream
   */
  public Hero readHero(InputStream inputStream) throws IOException
  {
    DataInputStream in = new DataInputStream(inputStream);
    Hero hero = new Hero();
    hero.parser = Hero.DEEJAY;
    StringBuffer errorBuf = new StringBuffer();
    StringBuffer textBuf = new StringBuffer();
    StringBuffer notesBuf = new StringBuffer();
    
    // get rid of "Champions conversion of X" line
    trimmedLine(in, textBuf);
    
    String line = trimmedLine(in, textBuf);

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
    
    // sometimes you'll find a few notes, like "See also foo's write-up
    // before the Characteristics line.
    do {
        line = trimmedLine(in, textBuf); 
    } while (!line.startsWith("Characteristics"));

    boolean disadvantagesFound = line.endsWith("Disadvantages");

  readingCharacteristics:
    for(int i=0; ; ++i)    
    {
      line = trimmedLine(in, textBuf);
  
      // stop on "= 363" line
      if(line.startsWith("=")) break;

      try
      {
          StringTokenizer st = new StringTokenizer(line);
          String value = st.nextToken();
          
          String name = st.nextToken();
          Characteristic stat;
          
          // cycle over the characteristics looking for fit
          for(int j = i; ; )
              {
                  stat = hero.characteristics[j];
                  if(stat.name.equalsIgnoreCase(name)
                     || (stat.name.length() >= 4 &&
                         stat.name.substring(0,2).equalsIgnoreCase(name.substring(0,2))))
                      break;
                  ++j;
                  if (j >= hero.characteristics.length) j=0;
                  if(j == i) {
                      if(i == 0) // better find at least one characteristic, no?
                          {
                              notesBuf.append(line + "\n");
                              --i;
                              continue readingCharacteristics;
                          }
                      else throw new 
                               IllegalArgumentException(hero.name + 
                                                        ": could not parse characteristic "
+ name);
                  }
              }
          stat.setValue(value);
          
          // asterisks and pluses indicate notes about powers affecting cost
          String price;
          if(st.hasMoreTokens()) //  mon_el writeup misses STR cost!
	  {
	    price = st.nextToken();
	    stat.setCost(price, errorBuf);
	  }
      }
      catch(java.util.NoSuchElementException nse)
      {
          System.err.print("line=\"" + line + "\"");
          throw nse;
      }
    } // end reading characteristics

    // read disadvantages, if any
    if(disadvantagesFound) 
    {
        readDisadvantages(hero, in, textBuf);
        line = trimmedLine(in, textBuf); 
    }
    else
    {
        line = trimmedLine(in, textBuf); 
        if(line.equals("Disadvantages")) 
        {
            readDisadvantages(hero, in, textBuf);
            line = trimmedLine(in, textBuf); 
        }
    }
    
    
    // read powers
    if(line.equals("Powers"))
    {
        while(true)
        {
            line = trimmedLine(in, textBuf);
            
            // stop on "= 363" line
            if(line.startsWith("=")) break;
            
            Power power = new Power();
            StringTokenizer tok = new StringTokenizer(line);
            try
            {
                String first = tok.nextToken();

                if(first.endsWith("u") || first.endsWith("m"))
		{
                    first = first.substring(0, first.length()-1);
		}
                power.cost = Integer.parseInt(first);
                power.text = line.substring(first.length()).trim();
                if(power.text.startsWith("u ") || power.text.startsWith("m "))
                {
                    power.multipowerSlot = power.text.charAt(0);
                    power.text = power.text.substring(2).trim();
                }
                hero.powers.addElement(power);
            }
            catch(NumberFormatException e)
            {
                power.text = line;
                hero.powers.addElement(power);
            }
            catch(NoSuchElementException e)
            {
                throw new NoSuchElementException("Power: \"" + line + '\"');
            }
        }
        line = trimmedLine(in, textBuf);
    }

    // read notes
    while(true)
    {
      if(line.startsWith("Write-up copyright")
         || line.startsWith(" Champions Write-Ups  page")) break;
      if(line.startsWith("Notes:"))
          line = line.substring(6).trim();
      notesBuf.append(line);
      notesBuf.append('\n');
      line = readLine(in, textBuf);
    }      
    if(notesBuf.length() > 0)
        hero.notes = notesBuf.toString();

    // read copyright
    if(line.startsWith("Write-up copyright"))
    {
        StringBuffer copyright = new StringBuffer();
      // read to the end of the copyright
      do
      {
          copyright.append(line.trim()).append('\n');
          line = readLine(in, textBuf);
      }
      while(line.trim().length() > 0);
      hero.copyright = copyright.toString();

      // parse creator name
      int nameStart = hero.copyright.indexOf(" by ") + 4;
      int nameEnd = hero.copyright.indexOf("(", nameStart);
      if(nameEnd < 0) nameEnd = hero.copyright.indexOf(";", nameStart);
      hero.player = hero.copyright.substring(nameStart, nameEnd).trim();
    }
    
    // parse group
    if(!line.startsWith(" Champions Write-Ups  page"))
      trimmedLine(in, textBuf); //  eat Champions Write-Ups  page line
    hero.group = trimmedLine(in, textBuf);
    if(hero.group.startsWith("Other") && hero.group.endsWith("writeups"))
        hero.group = hero.group.substring("Other ".length(), 
                                          hero.group.length() 
                                          - "writeups".length()).trim();
    
    readLine(in, textBuf); // Other writeups by X line

    if(errorBuf.length() > 0) 
      hero.errors = errorBuf.toString();
    
    hero.text = textBuf.toString();
    
    parseEmail(hero);
    // pull out Secret Identity from disads
    identifyDisadvantages(hero);

    hero.calculateCost();

    return hero;
  }

    /** Private method to read just the hero's disadvantages table. 
     * Sometimes not needed. */
    void readDisadvantages(Hero hero, DataInputStream in, 
                                  StringBuffer textBuf) 
         throws IOException
    {
        while(true)
        {
            String line = trimmedLine(in, textBuf);
            
            // stop on "= 363" line
            if(line.startsWith("=")) break;
            
            Disadvantage disadvantage = new Disadvantage();
            StringTokenizer tok = new StringTokenizer(line);
            try
            {
                String first = tok.nextToken();
                disadvantage.cost = Integer.parseInt(first);
                disadvantage.text = line.substring(first.length()).trim();
                hero.disadvantages.addElement(disadvantage);
            }
            catch(NumberFormatException e)
            {
                if(hero.disadvantages.size() > 0)
                    ((Disadvantage)hero.disadvantages.lastElement()).text 
                        += ' ' +  line;
                else
                {
                    disadvantage.text = line;
                    hero.disadvantages.addElement(disadvantage);
                }
            }
            catch(NoSuchElementException e)
            {
                throw new NoSuchElementException("Disadvantage: \"" 
                                                 + line + '\"');
            }
        }
    }
    


  /** Reads from stdin with no arguments, or from files with them. */
  public static void main(String[] args) throws IOException
  {
	Deejay parser = new Deejay();
    if(args.length == 0)
    {
      try
      {
	while(true)
	{
	  Hero hero = parser.readHero(System.in);
	  System.out.println(hero);
	}
      }
      catch(EOFException expected)
      {}
    }
    else
    {
      int i = 0;
      for (i=0; i<args.length; ++i)
      {
	String arg = args[i].toLowerCase();
	if(arg.indexOf("index.") >= 0 ||
	   arg.indexOf("base.") >= 0 ||
	   arg.indexOf("package.") >= 0) continue;
	InputStream in = (InputStream) new FileInputStream(args[i]);
	Hero hero;
	try
	{
	  hero = parser.readHero(in);
	  System.out.println(hero);
	}
	catch(Exception e)
	{
	  System.err.println(args[i] + ":");
	  e.printStackTrace();
	}
      }
    }
  } 
}
