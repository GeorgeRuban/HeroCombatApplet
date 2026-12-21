package hero.parser;

import hero.*;
import java.io.*;   // for input stream stuff
import java.util.*; // for Vector stuff

/** Class to parse Deejay's Unofficial Champions Write-up Page
 * heroes from Netscape-edited HTML text.  This class is filled
 * with messy text parsing, but at least it should be restricted to
 * here.
 * @author George Ruban gruban@geocities.com 7/24/97
 * @version 0.1 11/14/98 based on Deejay class
 */
public class NetscapeDeejay extends HeroParser
{ 
  /** Reads a complete line from the DataInputStream, appends to buffer. */
  public static String readLine(DataInputStream in, StringBuffer buf)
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
    //System.out.println(line);

    return line;
  }

  /** Reads a complete non-blank line from the DataInputStream. */
  public static String trimmedLine(DataInputStream in, StringBuffer buf)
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
  public static String dehtml(String in)
  {
    // convert special HTML &nbsp;'s to normal spaces
    int i=0;
    while((i=in.indexOf("&nbsp;", i)) >= 0)
    {
      in = in.substring(0, i) + ' ' + in.substring(i + "&nbsp;".length());
    }
    int len = in.length();
    StringBuffer out = new StringBuffer(len);
    boolean inTag = false;
    for(i=0; i<len; ++i)
    {
      char c = in.charAt(i);
      if(inTag)
      {
	if(c == '>') inTag = false;
      }
      else
      {
	if(c == '<'){
	  inTag = true;
	  if(out.length() > 0 && 
	     !Character.isSpace(out.charAt(out.length()-1)))
	    out.append(' ');
	}
	else out.append(c);
      }
    }
    return out.toString();
  }

  /** Tries to parse a single NSDeejay-style character from the
   * input stream. On a failure, throws some kind of RuntimeException.
   * It may be a good idea to use a BufferedInputStream here,
   * mark() before calling this function, so on failure can reset(). 
   * @see BufferedInputStream
   */
  public Hero readHero(InputStream inputStream) throws IOException
  {
    DataInputStream in = new DataInputStream(inputStream);
    Hero hero = new Hero();
    hero.parser = Hero.NSDEEJAY;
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

    boolean disadvantagesFound = false;


  readingCharacteristics:
    for(int i=0; ; ++i)    
    {
      String value = trimmedLine(in, textBuf);

      if(i==0 && value.equals("Disadvantages"))
      {
	--i;
	disadvantagesFound = true;
	continue readingCharacteristics;
      }

      
      // stop on "= 363" line
      if(value.startsWith("=")) break;
      
      String name = trimmedLine(in, textBuf);
      Characteristic stat;
      
      // cycle over the characteristics looking for fit
      for(int j = i; ; )
      {
	stat = hero.characteristics[j];
	if(stat.name.equalsIgnoreCase(name)
	   || (stat.name.length() >= 4 &&
	       stat.name.substring(0,2)
	       .equalsIgnoreCase(name.substring(0,2))))
	  break;
	++j;
	if (j >= hero.characteristics.length) j=0;
	if(j == i) 
	{
	  if(i == 0) // better find at least one characteristic, no?
	  {
	    notesBuf.append(line + "\n");
	    --i;
	    continue readingCharacteristics;
	  }
	  else throw new 
		 IllegalArgumentException(hero.name + 
					  ": could not parse characteristic " + name);
	}
      }
      stat.setValue(value);
      // asterisks and pluses indicate notes about powers affecting cost
      String price = trimmedLine(in, textBuf);
      stat.setCost(price, errorBuf);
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
            try
            {
                String cost = line;

                if(cost.endsWith("u") || cost.endsWith("m"))
		{
                    power.multipowerSlot = power.text.charAt(cost.length()-1);
                    cost = cost.substring(0, cost.length()-1);
		}
                power.cost = Integer.parseInt(cost);
                power.text = trimmedLine(in, textBuf);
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
        }
        line = trimmedLine(in, textBuf);
    }

    // skip the (Total: 239 character points, 166 in disadvantages) line
    line = trimmedLine(in, textBuf);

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
    while(!line.startsWith("Write-Ups  page"))
      line = trimmedLine(in, textBuf); //  eat Champions Write-Ups  page line
    hero.group = trimmedLine(in, textBuf);
    while(true)
    {
      line = trimmedLine(in, textBuf);
      if(line.startsWith("Other write-ups by")) break;
      hero.group += ' ' + line;
    }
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
    static void readDisadvantages(Hero hero, DataInputStream in, 
                                  StringBuffer textBuf) 
         throws IOException
    {
        while(true)
        {
            String line = trimmedLine(in, textBuf);
            
            // stop on "= 363" line
            if(line.startsWith("=")) break;
            
            Disadvantage disadvantage = new Disadvantage();
            try
            {
                disadvantage.cost = Integer.parseInt(line);
                disadvantage.text = trimmedLine(in, textBuf);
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
        }
    }
    


  /** Reads from stdin with no arguments, or from files with them. */
  public static void main(String[] args) throws IOException
  {
	NetscapeDeejay n = new NetscapeDeejay();
    if(args.length == 0)
    {
      try
      {
	while(true)
	{
	  Hero hero = n.readHero(System.in);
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
	  hero = n.readHero(in);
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
