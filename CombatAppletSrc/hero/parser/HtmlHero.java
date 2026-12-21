package hero.parser;

import hero.*;
import java.io.*;   // for input stream stuff
import java.util.*; // for Vector stuff

/** Class to parse Douglas MacDougal's wonderful HtmlHero style
 * Champions HTML text format.  heroes from HTML text.  This class is
 * filled with messy text parsing, but at least it should be
 * restricted to here.
 * @author George Ruban gruban@geocities.com 7/20/98
 * @version 0.1 7/20/98 based on Deejay class */
public class HtmlHero extends HeroParser
{ 
  /** Reads a complete line from the DataInputStream, appends to buffer. */
  public String readLine(DataInputStream in, StringBuffer buf)
    throws IOException
  {
    String line = in.readLine();
    if(line == null) throw new EOFException();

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

  /** Tries to parse a single HtmlHero-style character from the
   * input stream. On a failure, throws some kind of RuntimeException.
   * It may be a good idea to use a BufferedInputStream here,
   * mark() before calling this function, so on failure can reset(). 
   * @see BufferedInputStream
   */
  public Hero readHero(InputStream inputStream) throws IOException
  {
    DataInputStream in = new DataInputStream(inputStream);
    Hero hero = new Hero();
    hero.parser = Hero.HTMLHERO;
    StringBuffer errorBuf = new StringBuffer();
    StringBuffer textBuf = new StringBuffer();
    String line = trimmedLine(in, textBuf);

    try
        {
            
    while(!line.startsWith("<!-- Character Name"))
        line = trimmedLine(in, textBuf);

    hero.name = line.substring(line.indexOf('>')+1).trim();
    
    // Characteristics
    while(!line.startsWith("<!-- Value Column"))
        line = trimmedLine(in, textBuf);
    // <TD ALIGN=CENTER VALIGN=TOP COLSPAN=1 NOWRAP BGCOLOR=#FFFFFF>
    line = readLine(in, textBuf);

    for(int i=0;i<hero.characteristics.length ; ++i)    
    {
      line = readLine(in, textBuf);
      // <BR><!-- DEX  Value  -->10 / 34
      Characteristic stat = hero.characteristics[i];
      if(line.indexOf(stat.name) < 0) throw new 
        IllegalArgumentException(hero.name +
                                 ": could not parse characteristic " +
                                 line + " expecting " + stat.name);
      

      String value = line.substring(line.lastIndexOf('>') + 1).trim();
      stat.setValue(value);
    }
       
    // Characteristics Costs
    while(!line.startsWith("<!-- Cost Column"))
        line = trimmedLine(in, textBuf);
    // <TD ALIGN=CENTER VALIGN=TOP COLSPAN=1 NOWRAP BGCOLOR=#FFFFFF>
    line = trimmedLine(in, textBuf);
    
    for(int i=0;i<hero.characteristics.length ; ++i)    
    {
        line = trimmedLine(in, textBuf);
        StringTokenizer st = new StringTokenizer(line);
        // <BR><!--
        st.nextToken();
        
        String name = st.nextToken();
        Characteristic stat = hero.characteristics[i];
        if(!stat.name.equalsIgnoreCase(name)) throw new 
            IllegalArgumentException(hero.name + " line " + line +
                                 ": could not parse characteristic " +
                                 name + " expecting " + stat.name);
      
        // Cost
        st.nextToken();
        //  -->10
        String cost= st.nextToken().substring(3);
        stat.setCost(cost, errorBuf);
    } // end reading characteristics
    
    
    // read powers, if any
    while(!line.startsWith("<!--===="))
        line = trimmedLine(in, textBuf);
    
    line = trimmedLine(in, textBuf);
    if(line.startsWith("<!-- Powers Section"))
    {
        while(!line.startsWith("<!-- Cost Column"))
            line = trimmedLine(in, textBuf);
        // <TD ALIGN=RIGHT VALIGN=TOP COLSPAN=1 NOWRAP BGCOLOR=#FFFFFF>
        readLine(in, textBuf);
        
        while(true)
        {
            line = trimmedLine(in, textBuf);
            //    </TD>
            if(line.charAt(1) == '/' || line.startsWith("<!-- Power Column")) 
                break;        
            
            Power power = new Power();
            // <BR><!-- Cost of Power  2  -->20
            String cost = line.substring(line.lastIndexOf('>')+1).trim();
            if(cost.endsWith("u") || cost.endsWith("m"))
            {
                power.multipowerSlot = cost.charAt(cost.length()-1);
                cost = cost.substring(0, cost.length()-2).trim();
            }
            
            // <BR><!-- Cost of Power  3  -->&nbsp
            if(cost.length() == 0 || cost.charAt(0) == '&')
                power.cost = -1; // mark "incomplete power"
            else
                power.cost = Integer.parseInt(cost);
            hero.powers.addElement(power);
        }
        
        while(!line.startsWith("<!-- Power Column"))
            line = trimmedLine(in, textBuf);
        // <TD ALIGN=RIGHT VALIGN=TOP COLSPAN=1 NOWRAP BGCOLOR=#FFFFFF>
        readLine(in, textBuf);
        
        for(int i=0; i<hero.powers.size(); ++i)
        {
            line = trimmedLine(in, textBuf);
            Power power = (Power) hero.powers.elementAt(i);
            
            // <BR><!-- Power  2  -->Second Power
            power.text = line.substring(line.lastIndexOf("-->")+3).trim();
            // 3)20/20 Armor, 15- Activation
            if(power.text.length() > 1
               && Character.isDigit(power.text.charAt(0))
               && power.text.charAt(1) == ')')
            {
                power.text = power.text.substring(2).trim();
                // power.multipowerSlot = 'u'; // why not 'u'?
            }
            
        }
        // ignore <!-- END Column -->
        // read to next section
        while(!line.startsWith("<!--===="))
            line = trimmedLine(in, textBuf);
        line = trimmedLine(in, textBuf);
    }
    
    if(line.startsWith("<!-- Martial Arts"))
    {
        int firstMartialArt = hero.powers.size();
        do {
             line = trimmedLine(in, textBuf);
        }while(!line.startsWith("<!-- Cost Column"));
        // <TD ALIGN=RIGHT VALIGN=TOP COLSPAN=1 NOWRAP BGCOLOR=#FFFFFF>
        readLine(in, textBuf);
        
        while(true)
        {
            line = trimmedLine(in, textBuf);
            //    </TD>
            if(line.charAt(1) == '/') break;        
            
            Power power = new Power();
            // <BR><!-- Cost of Maneuver  2  -->4
            String cost = line.substring(line.lastIndexOf('>')+1).trim();
            if(cost.endsWith("u") || cost.endsWith("m"))
            {
                power.multipowerSlot = cost.charAt(cost.length()-1);
                cost = cost.substring(0, cost.length()-2).trim();
            }
            
            // <BR><!-- Cost of Maneuver  3  -->&nbsp
            if(cost.length() == 0 || cost.charAt(0) == '&')
                power.cost = 0; // don't mark "incomplete power" for MA's!
            else
                power.cost = Integer.parseInt(cost);
            hero.powers.addElement(power);
        }

        while(!line.startsWith("<!-- Maneuver Column"))
            line = trimmedLine(in, textBuf);
        // <TD ALIGN=RIGHT VALIGN=TOP COLSPAN=1 NOWRAP BGCOLOR=#FFFFFF>
        readLine(in, textBuf);
        for(int i=firstMartialArt; i<hero.powers.size(); ++i)
        {
            line = trimmedLine(in, textBuf);
            Power power = (Power) hero.powers.elementAt(i);
            
            //     Maneuver First
            // <BR>Pratfall
            int endTag = line.lastIndexOf('>');
            if(endTag >= 0) line = line.substring(endTag +1).trim();
            power.text = line;
        }

        while(!line.startsWith("<!-- OCV Column"))
            line = trimmedLine(in, textBuf);
        // <TD ALIGN=RIGHT VALIGN=TOP COLSPAN=1 NOWRAP BGCOLOR=#FFFFFF>
        readLine(in, textBuf);
        for(int i=firstMartialArt; i<hero.powers.size(); ++i)
        {
            line = trimmedLine(in, textBuf);
            Power power = (Power) hero.powers.elementAt(i);
            
            //     Maneuver First
            // <BR>Pratfall
            int endTag = line.lastIndexOf('>');
            if(endTag >= 0) line = line.substring(endTag +1).trim();
            power.text += '\t' + line;
        }

        while(!line.startsWith("<!-- DCV Column"))
            line = trimmedLine(in, textBuf);
        // <TD ALIGN=RIGHT VALIGN=TOP COLSPAN=1 NOWRAP BGCOLOR=#FFFFFF>
        readLine(in, textBuf);
        for(int i=firstMartialArt; i<hero.powers.size(); ++i)
        {
            line = trimmedLine(in, textBuf);
            Power power = (Power) hero.powers.elementAt(i);
            
            //     Maneuver First
            // <BR>Pratfall
            int endTag = line.lastIndexOf('>');
            if(endTag >= 0) line = line.substring(endTag +1).trim();
            power.text += '\t' + line;
        }
        
        while(!line.startsWith("<!-- Effect Column"))
            line = trimmedLine(in, textBuf);
        // <TD ALIGN=RIGHT VALIGN=TOP COLSPAN=1 NOWRAP BGCOLOR=#FFFFFF>
        readLine(in, textBuf);
        for(int i=firstMartialArt; i<hero.powers.size(); ++i)
        {
            line = trimmedLine(in, textBuf);
            Power power = (Power) hero.powers.elementAt(i);
            
            //     Maneuver First
            // <BR>Pratfall
            int endTag = line.lastIndexOf('>');
            if(endTag >= 0) line = line.substring(endTag +1).trim();
            power.text += '\t' + line;
        }
        // read to next section
        while(!line.startsWith("<!--===="))
            line = trimmedLine(in, textBuf);
        line = trimmedLine(in, textBuf);

    } // end reading martial arts
    
    // read skills
    if(line.startsWith("<!-- Skills Section"))
    {
        
        int firstSkill = hero.powers.size();
        do {
            line = trimmedLine(in, textBuf);
        }while(!line.startsWith("<!-- Cost Column"));
        // <TD ALIGN=RIGHT VALIGN=TOP COLSPAN=1 NOWRAP BGCOLOR=#FFFFFF>
        readLine(in, textBuf);
        
        while(true)
        {
            line = trimmedLine(in, textBuf);
            //    </TD>
            if(line.charAt(1) == '/') break;        
            
            Power power = new Power();
            // <BR><!-- Cost of Skill 1  -->4
            String cost = line.substring(line.lastIndexOf('>')+1).trim();
            if(cost.endsWith("u") || cost.endsWith("m"))
            {
                power.multipowerSlot = cost.charAt(cost.length()-1);
                cost = cost.substring(0, cost.length()-2).trim();
            }
            
            // <BR><!-- Cost of Skill  3  -->&nbsp
            if(cost.length() == 0 || cost.charAt(0) == '&')
                power.cost = -1; // mark "incomplete power"
            else
                power.cost = Integer.parseInt(cost);
            hero.powers.addElement(power);
        }
        
        while(!line.startsWith("<!-- Skill Column"))
            line = trimmedLine(in, textBuf);
        // <TD ALIGN=RIGHT VALIGN=TOP COLSPAN=1 NOWRAP BGCOLOR=#FFFFFF>
        readLine(in, textBuf);
        for(int i=firstSkill; i<hero.powers.size(); ++i)
        {
            line = trimmedLine(in, textBuf);
            Power power = (Power) hero.powers.elementAt(i);
            
            //     Maneuver First
            // <BR>Pratfall
            int endTag = line.lastIndexOf('>');
            if(endTag >= 0) line = line.substring(endTag +1).trim();
            power.text = line;
        }
        
        while(!line.startsWith("<!-- Roll Column") 
              && !line.startsWith("<!--=="))
            line = trimmedLine(in, textBuf);

        if(line.startsWith("<!-- Roll Column"))
        {
            // <TD ALIGN=RIGHT VALIGN=TOP COLSPAN=1 NOWRAP BGCOLOR=#FFFFFF>
            readLine(in, textBuf);
            for(int i=firstSkill; i<hero.powers.size(); ++i)
            {
                line = trimmedLine(in, textBuf);
                Power power = (Power) hero.powers.elementAt(i);
                // <BR><!-- Roll of Skill  2  -->&nbsp
                int endTag = line.lastIndexOf('>');
                if(endTag >= 0) line = line.substring(endTag +1).trim();
                if(Character.isDigit(line.charAt(0)))
                    power.text += ' ' + line;
            }
            // read to next section
            while(!line.startsWith("<!--===="))
                line = trimmedLine(in, textBuf);
            line = trimmedLine(in, textBuf);
        }
    }
    
    
    if(hero.powers.size() > 1)
    {
        // Compact text of &nbsp-cost powers
        int write=0;
        Power writePower = (Power) hero.powers.elementAt(0);
        for(int read=1; read<hero.powers.size(); ++read)
        {
            Power readPower = (Power) hero.powers.elementAt(read);
            // do not allow blank lines after this
            if(readPower.cost >= 0)
            { 
                ++write;
                if(write != read) hero.powers.setElementAt(readPower, write);
                writePower = readPower;
            }
            else
            {
                if(!readPower.text.equals("&nbsp") &&
                   !readPower.text.equals("&nbsp;"))
                writePower.text += ' ' + readPower.text;
            }
        }
        hero.powers.setSize(write+1);
    }
    
    // read disadvantages, if any
    if(line.startsWith("<!-- Disadvantages Section"))
    {
        // <TR>
        trimmedLine(in, textBuf);
        // read base cost
        // <TH ALIGN=RIGHT BGCOLOR=#FFFFFF>100+</TH>
        line = trimmedLine(in, textBuf);
        Disadvantage disadvantage = new Disadvantage();
        String cost = line.substring(line.indexOf('>')+1, line.indexOf('+'));
        disadvantage.cost = Integer.parseInt(cost);
        disadvantage.text = "Base";
        hero.disadvantages.addElement(disadvantage);
        
        while(!line.startsWith("<!-- Cost Column"))
            line = trimmedLine(in, textBuf);
        // <TD ALIGN=RIGHT VALIGN=TOP COLSPAN=1 NOWRAP BGCOLOR=#FFFFFF>
        readLine(in, textBuf);
        
        while(true)
        {
            line = trimmedLine(in, textBuf);
            //    </TD>
            if(line.charAt(1) == '/') break;        
            
            disadvantage = new Disadvantage();
            // <BR><!-- Cost of Disad  2  -->20
            cost = line.substring(line.lastIndexOf('>')+1).trim();
            
            // <BR><!-- Cost of Disad  3  -->&nbsp
            if(cost.length() == 0 || cost.charAt(0) == '&')
                disadvantage.cost = -1; // mark "incomplete disadvantage"
            else
                disadvantage.cost = Integer.parseInt(cost);
            hero.disadvantages.addElement(disadvantage);
        }
        
        while(!line.startsWith("<!-- Disad Column"))
            line = trimmedLine(in, textBuf);
        // <TD ALIGN=RIGHT VALIGN=TOP COLSPAN=1 NOWRAP BGCOLOR=#FFFFFF>
        readLine(in, textBuf);
        
        for(int i=1; i<hero.disadvantages.size(); ++i)
        {
            line = trimmedLine(in, textBuf);
            disadvantage = (Disadvantage) hero.disadvantages.elementAt(i);
            
            // <BR><!-- Disad  2  -->Second Disadvantage
            disadvantage.text = line.substring(line.lastIndexOf("-->")+3).trim();
        }
        
        // Compact text of &nbsp-cost disadvantages
        int write=0;
        Disadvantage writeDisad = (Disadvantage) hero.disadvantages.elementAt(0);
        for(int read=1; read<hero.disadvantages.size(); ++read)
        {
            Disadvantage readDisad = 
                (Disadvantage) hero.disadvantages.elementAt(read);
            // do not allow blank lines after this
            if(readDisad.cost >= 0)
            { 
                ++write;
                if(write != read) 
                    hero.disadvantages.setElementAt(readDisad, write);
                writeDisad = readDisad;
            }
            else
            {
                writeDisad.text += ' ' + readDisad.text;
            }
        }
        hero.disadvantages.setSize(write+1);
    }

    // skip totals
    while(!line.startsWith("<!-- Combat Stats"))
      line = trimmedLine(in, textBuf);

    // skip totals
    do {   
        line = readLine(in, textBuf) ;
    }
    while(line.indexOf("<!--====") < 0);
    

    // read notes before copyright
    StringBuffer notesBuf = new StringBuffer();
    while(true)
    {   
      line = readLine(in, textBuf) ;
      if(line.indexOf("<!--====") >= 0) break;
      else if(line.indexOf("Copyright") >= 0 || line.indexOf("&copy;") >= 0 )
      {
	hero.copyright = line;
	parseEmail(hero);
        int byStart = line.indexOf(" by");
        if(byStart > 0)
	{
            hero.player = Deejay.dehtml(line.substring(byStart+4));
	    if(hero.email != null)
	    {
	      int emailStart = hero.player.indexOf(hero.email);
	      if(emailStart >= 0)
	      {
		int emailStop = emailStart + hero.email.length();
		if(emailStart>0 && 
		   hero.player.charAt(emailStart-1) == '(')
		  emailStart--;
		if(emailStop < hero.player.length() &&
		   hero.player.charAt(emailStop) == ')')
		  emailStop++;
		hero.player = hero.player.substring(0, emailStart) +
		  hero.player.substring(emailStop);
	      }
	    }
	    hero.player = hero.player.trim();
	}
	break;
      }
      else
      {
	notesBuf.append(line).append('\n');
      }
    }
    if(notesBuf.toString().trim().length() > 0)
      hero.notes = notesBuf.toString();
    
	}
    catch(RuntimeException e)
        {
            System.err.println(line);
            throw e;
        }
    
    if(errorBuf.length() > 0) 
      hero.errors = errorBuf.toString();
    
    hero.text = textBuf.toString();

    // pull out Secret Identity from disads
    identifyDisadvantages(hero);
    hero.calculateCost();
    return hero;
  }

  /** Reads from stdin with no arguments, or from files with them. */
  public static void main(String[] args) throws IOException
    {
	HtmlHero parser = new HtmlHero();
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
