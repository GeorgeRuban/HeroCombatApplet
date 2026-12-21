package hero.parser;

import hero.*;
import java.io.*;
import java.util.*;

public abstract class DeejayWriter
{
    public static void printHero(Hero hero)
        throws IOException
    {
        if(hero.email != null)
            email = hero.email;
        if(hero.player != null)
            author = hero.player;
        if(hero.group != null && !hero.group.equals("No Group"))
            team = hero.group;

	// note, here does the opposite, assigns a name if none
        if(hero.name == null || hero.name.equals("No Name"))
            hero.name = heroname;

        PrintStream out = newFileStream("characters" + fs + filename(team) +
					fs + pagename(hero.name));
        out.println("<head>");
        out.println("<title>Champions conversion of " + hero.name + "</title></head>");
        out.println("<body bgcolor=\"#ffffff\">");
        out.print("<h2>" + hero.name);
        if(hero.secretId != null) out.print(" (" + hero.secretId + ")");
	out.println("</h2>");
        out.println("<table>");
        out.println("<tr><td valign=top><B>Characteristics</B><table>");
        for(int i = 0; i < hero.characteristics.length; i++)
        {
            Characteristic c = hero.characteristics[i];
            out.print("<tr><td align=right>");
            out.print(c.boughtValue);
            if(c.value != c.boughtValue)
                out.print("/" + c.value);
            out.println("</td><td>" + c.name + "</td><td align=right>" + c.cost + "</td></tr>");
        }

        out.println("<tr><td></td><td></td><td align=right><b>= " + hero.characteristicsCost + "</b></td></tr>");
        out.println("</table></td>");
        out.println("<td></td><td valign=top><B>Disadvantages</B><table>");
        for(int i = 0; i < hero.disadvantages.size(); i++)
        {
            Disadvantage d = (Disadvantage)hero.disadvantages.elementAt(i);
            out.println("<tr><td valign=top align=right>" + d.cost + "</td><td align=top>" + d.text + "</td></tr>");
        }

        out.println("<tr><td align=right><b>= " + hero.disadvantagesCost + "</b></td></tr>");
        out.println("</table></td></tr></table>");
        out.println("<B>Powers</B><table>");
        boolean inFramework = false;
        for(int i = 0; i < hero.powers.size(); i++)
        {
            Power p = (Power)hero.powers.elementAt(i);
            if(inFramework && p.multipowerSlot == 0)
            {
                out.println("<tr><td valign=top align=right></td><td></td></tr>");
                inFramework = false;
            }
            if(p.multipowerSlot != 0)
            {
                inFramework = true;
                out.println("<tr><td valign=top align=right>" + p.cost + 
			    "<b>" + p.multipowerSlot + "</b>" + 
			    "</td><td>" + p.text + "</td></tr>");
            }
            else
            {
                out.println("<tr><td valign=top align=right>" + p.cost + 
			    "</td><td>" + p.text + "</td></tr>");
            }
        }

        out.print("<tr><td align=right><b>= " + hero.powersCost);
        out.println("</b></td><td><b>(Total: " + hero.cost + 
		    " character points, " + hero.disadvantagesCost + 
		    " in disadvantages)</b></td></tr>");
        out.println("</table>");
        if(hero.notes != null && hero.notes.length() > 0)
        {
            out.println("<hr>");
            out.println("");
            out.println("<h3>Notes:</h3>");

	    StringBuffer parBuf = new StringBuffer();
	    StringTokenizer st = new 
	      StringTokenizer(hero.notes, "\n\r", true); 
	    int lastLength = -1;
	    while(st.hasMoreTokens())
	    {
	      String line = st.nextToken();
	      String trim = line.trim();
	      if((trim.length() == 0 && lastLength == 0) 
		 || !st.hasMoreTokens())
	      {
		String paragraph = parBuf.toString();
		parBuf.setLength(0);
		// cheap trick to find pre-formatted text in notes:
		if(paragraph.indexOf("\n ") > 0 || 
		   paragraph.indexOf("\r ") > 0 ||
		   paragraph.indexOf("   ") > 0)
		{
		  out.println("<PRE>");
		  out.println(paragraph);
		  out.println("</PRE>");
		}
		else
		{
		  out.println("<p>");
		  out.println(paragraph);
		  out.println("</p>");
		}
              }
	      else // that is, if not printing the paragraph
		parBuf.append(line);
	      lastLength = trim.length();
	    }
            out.println("");
        }// end printing notes
        out.println("<hr><p><small>Write-up copyright &copy; 1998 by " + 
		    author + " (<a href=\"mailto:" + email + "\">" + email + 
		    "</a>);");
        out.println("comments about the page layout should be addressed to ");
        out.println("Shelley Chrystal Mactyre (<a href=\"mailto:champions@mactyre.net\">champions@mactyre.net</a>), and George Ruban (<a href=\"mailto:gruban@geocities.com\">gruban@geocities.com</a>). Permission granted to duplicate");
        out.println("and transmit, as long as this note is not removed.</small></p>");
        out.println("<hr>");
        out.println("<ul><li> <a href=\"../../writeups.html\">Champions Write-Ups</a> page");
        out.println("<li> <a href=\"../../teams/" + pagename(team) + "\">Other " + team + " writeups</a>");

        AuthorPageStruct a = getAuthorPageStruct(author);
        out.println("<li> Other writeups by <a href=../../authors/" + a.pagename + ">" + author + "</a>");
        out.println("</ul>");
        out.println("</body>");
        String refLine = "<tr><td><a href=\"../characters/" + filename(team) + '/' + pagename(hero.name) + "\">" + hero.name + "</a></td><td bgcolor=#ccffff align=right>" + hero.cost + "</td><td></td></tr>";
        if(a.team == null)
        {
            a.buf.append("<hr><p align=center><i>" + team + "</i></p><center><table cellpadding=3>\n");
            a.team = team;
        }
        else
        if(!a.team.equals(team))
        {
            a.buf.append("</table></center>\n");
            a.buf.append("<hr><p align=center><i>" + team + "</i></p><center><table cellpadding=3>\n");
            a.team = team;
        }
	if(a.email == null || a.email.equals("No Email"))
	  a.email = email;
        a.buf.append(refLine).append('\n');
        a.writeups++;
        getTeamPage(team).println(refLine);
    }

    static AuthorPageStruct getAuthorPageStruct(String author)
    {
        AuthorPageStruct a = (AuthorPageStruct)authorpages.get(author);
        if(a == null)
        {
            a = new AuthorPageStruct();
            authorpages.put(author, a);
            a.email = email;
            a.author = author;
	    int i = author.lastIndexOf(' ');
	    if(i >= 0) a.pagename = pagename(author.substring(i+1));
	    else a.pagename = pagename(author);
        }
        return a;
    }

    static PrintStream getTeamPage(String team)
        throws IOException
    {
        PrintStream p = (PrintStream)teampages.get(team);
        if(p == null)
        {
            p = newFileStream("teams" + fs + pagename(team));
            teampages.put(team, p);
            p.println("<head>");
            p.println("<title>Write-ups of " + team + " members</title></head><body bgcolor=\"#ffffff\">");
            p.println("<p align=center>");
            p.println("<img src=\"../../gifs/champs.gif\" alt=\"Champions Write-Ups\"><br>");
            p.println("<i>" + team + "</i>");
            p.println("</p>");
            p.println("<hr>");
            p.println("<center><table cellpadding=3>");
        }
        return p;
    }

    public static String filename(String input)
    {
        while(true)
        {
            int open = input.indexOf('<');
            if(open < 0)
                break;
            int close = input.indexOf('>', open);
            if(close < 0)
                break;
            if(close < input.length())
                input = input.substring(0, open) + 
		  input.substring(close + 1, input.length());
            else
                input = input.substring(0, open);
        }
        input = input.toLowerCase();
	if(input.startsWith("the ")) 
	  input=input.substring(4);
	int len = input.length();
        StringBuffer out = new StringBuffer(len);
        for(int i = 0; i < len; ++i)
	{
	  char c = input.charAt(i);
	  if(Character.isLetterOrDigit(c) || c == '_')
	    out.append(c);
	  else if(Character.isSpace(c))
	    out.append('_');
	}
        return out.toString();
    }

    public static String pagename(String input)
    {
        return filename(input) + ".html";
    }

    public static PrintStream newFileStream(String path)
        throws IOException
    {
        int i = path.lastIndexOf(fs);
        if(i >= 0)
        {
            File f = new File(path.substring(0, i));
            f.mkdirs();
            f = null;
        }
        return new PrintStream(new FileOutputStream(path));
    }

  static String fs = System.getProperty("file.separator");
  static String ls = System.getProperty("line.separator");

    public static void main(String args[])
        throws IOException
    {
        HeroParser parser = null;
        if(args.length < 1)
        {
            System.err.println("Usage: java DeejayWriter " +
			       "(-parser PARSER) | " +
			       "(-author \"Joe Schmoe\") | " + 
			       "(-email foo@bar.baz) | " + 
			       "(-name Heroname) | " + 
			       "(-team Teamname) | " + 
			       "file ...");
            System.exit(1);
        }
        for(int i = 0; i < args.length; i++)
	{
	  if(args[i].equalsIgnoreCase("-email"))
	    email = args[++i];
	  else if(args[i].equalsIgnoreCase("-author"))
	    author = args[++i];
	  else if(args[i].equalsIgnoreCase("-team") || 
		  args[i].equalsIgnoreCase("-group"))
	    team = args[++i];
	  else if(args[i].equalsIgnoreCase("-name"))
	    heroname = args[++i];
	  else if(args[i].equalsIgnoreCase("-parser"))
          {
	    String name = args[++i].toUpperCase();
	    if(name.equals("SAMBELL"))
	      parser = new SamBell();
	    else if(name.equals("DEEJAY"))
	      parser = new Deejay();
	    else if(name.equals("NSDEEJAY"))
	      parser = new NetscapeDeejay();
	    else if(name.equals("NETSCAPEDEEJAY"))
	      parser = new NetscapeDeejay();
	    else if(name.equals("HTMLHERO"))
	      parser = new HtmlHero();
	    else if(name.equals("HEROMAKER"))
	      parser = new Heromaker();
	    else if(name.equals("HEROCREATOR"))
	      parser = new HeroCreator();
	    else
	      throw new IllegalArgumentException("Unrecognized parser type" + args[i]);
	  }
	  else
	  {
	    DataInputStream in = new DataInputStream(new BufferedInputStream(new FileInputStream(args[i])));
	    try{
	      while(true)
	      {
		Hero h = parser.readHero(in);
		printHero(h);
	      }
	    }
	    catch(EOFException expected){ }
	  }
	} // end traversing command line arguments

        PrintStream p;
        for(Enumeration e = authorpages.elements(); e.hasMoreElements(); p.flush())
        {
            AuthorPageStruct a = (AuthorPageStruct)e.nextElement();
            p = newFileStream("authors" + fs + a.pagename);
            p.println("<head>");
            p.println("<title>Writeups by " + a.author + "</title></head><body bgcolor=\"#ffffff\">");
            p.println("<p align=center>");
            p.println("<img src=\"../../gifs/champs.gif\" alt=\"Champions Write-Ups\" width=339 height=44><br>");
            p.println("<i>" + a.author + "</i>\n</p>");
            p.println("<hr>");
            p.println("<p align=center>Total number of writeups: <b>" + a.writeups + "</b><br>Email address: <a href=mailto:" + a.email + ">" + a.email + "</a><br>");
            p.print(a.buf);
            p.println("</tr>");
            p.println("</table></center>");
            p.println("<hr><ul><li><a href=../stats.html>Other authors</a>");
            p.println("<li><a href=../writeups.html>Champions Write Ups</a>");
            p.println("</ul>");
            p.println("</body>");
        }

        for(Enumeration e = teampages.elements(); e.hasMoreElements(); p.flush())
        {
            p = (PrintStream)e.nextElement();
            p.println("</tr>");
            p.println("</table></center>");
            p.println("<hr>");
            p.println("<h4>Other links:</h4>");
            p.println("<ul>");
            p.println("<li><a href=../writeups.html>Champions Write Ups</a> page");
            p.println("<li><a href=\"http://www.mactyre.net/scm/original.html\">Shelley Chrystal Mactyre`s Original Champions Resources</a>");
            p.println("</ul>");
            p.println("</body>");
        }

    }

    public DeejayWriter()
    {
    }

    public static String email = "No Email";
    public static String author = "No Author Name";
    public static String team = "No Group";
    public static String heroname = "No Name";
    public static Hashtable authorpages = new Hashtable();
    public static Hashtable teampages = new Hashtable();

}

class AuthorPageStruct
{
  String email;
  String author;
  String pagename;
  int writeups;
  /** Current team being used */
  String team;
  StringBuffer buf = new StringBuffer();
}
