package hero.parser;
import hero.*;
import java.io.*;   // for input stream stuff
// import java.util.*; // for Vector stuff

/** Class to parse heroes from text.  This class is filled
 * with messy text parsing, but at least it should be restricted to
 * here.
 * @author George Ruban gruban@geocities.com 7/30/97
 * @version 0.1 7/30/97 broke out from SamBell class
 */
public class HeroParser
{ 
    private String last, lastUpper;
    
    /** Find a string in another string, case insensitive.
     * Somewhat like stristr in C string.h */
    public int stristr(String searchIn, String searchFor)
    {
        if(searchIn != last)
        {
            last = searchIn;
            lastUpper = searchIn.toUpperCase();
        }
        return lastUpper.indexOf(searchFor.toUpperCase());
    }

  public static String dehtml(String in)
  {
    StringBuffer out = new StringBuffer(in.length());
    boolean inTag = false;
    for(int i=0; i<in.length(); ++i)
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

  /** Tries to parse a single Sam Bell-style character from the
   * input stream. On a failure, throws some kind of RuntimeException.
   * It may be a good idea to use a BufferedInputStream here,
   * mark() before calling this function, so on failure can reset(). 
   * @see BufferedInputStream
   */
    public Hero readHero(InputStream inputStream) 
         throws IOException
    {
        throw new InternalError("Unimplemented in base class!");
    }
  
  /** Looks for email in copyright - thankless task! */
  static boolean parseEmail(Hero hero)
  {
    return parseEmail(hero, hero.copyright);
  }

  static boolean parseEmail(Hero hero, String string)
  {
    if(string == null) return false;
    int i = string.indexOf('@');
    if(i < 0) return false;
    int length = string.length(), start, stop;
    for(start = i-1; start >= 0; --start)
    {
      char c = string.charAt(start);
      if(!Character.isJavaLetterOrDigit(c) && c != '.' && c != '-') break;
    }
    for(stop = i+1; stop < length; ++stop)
    {
      char c = string.charAt(stop);
      if(!Character.isJavaLetterOrDigit(c) && c != '.' && c != '-') break;
    }
    hero.email = string.substring(start+1, stop);
    return true;
  }


  /** Pulls known disadvantages, such as SecretIdentity, out of the 
   * disadvantages vector. */
  public static void identifyDisadvantages(Hero hero)
  {
      if(hero.secretId != null) return; // already have one
      for(int i=0; i<hero.disadvantages.size(); ++i)
      {
          Disadvantage d = (Disadvantage)hero.disadvantages.elementAt(i);
          String text = d.text.toLowerCase();
          if(text.startsWith("secret id"))
          {
              int len = "secret id ".length(); // cut off here
              if(text.startsWith("secret identity")) 
                  len = "secret identity ".length();
              if(text.length() > len)
              {
                  hero.secretId = d.text.substring(len).trim();
                  if((hero.secretId.startsWith("\"") 
                      && hero.secretId.endsWith("\""))
                     ||(hero.secretId.startsWith("(") 
                      && hero.secretId.endsWith(")")))
                  {
                      hero.secretId = 
                          hero.secretId.substring(1, hero.secretId.length()-1);
                  }
              }
              break; // only look for one "secret id" disad, asssign it or not
          }
      }
  }
}
