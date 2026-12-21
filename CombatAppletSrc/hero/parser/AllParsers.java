package hero.parser;

/** Static class to select a specific hero parser, by string or enum.
 * @author George Ruban gruban@geocities.com 10/24/99
 * @version 0.1 10/24/99 broke out from Hero class
*/
public abstract class AllParsers 
{
  /** A parsing method. Text format used by Sam Bell, prolific author.*/
  public static final int SAMBELL = 0;
  /** A parsing method. HTML format used by Jack Wilson's (Deejay's) character archive. */
  public static final int DEEJAY = 1;
  /** A parsing method. Html format produced by the HTML HERO JavaScript program.*/
  public static final int HTMLHERO = 2;
  /** A parsing method. Text produced by Hero Games's DOS program. */
  public static final int HEROMAKER = 3;
  /** A parsing method. Html from Deejay's page mutilated by Netscape Gold.*/
  public static final int NETSCAPEDEEJAY = 4;
  public static final int NSDEEJAY = 4;
  /** A parsing method. Text produced by Hero Games's Character Creator Windows program.*/
  public static final int HEROCREATOR = 5;
  /** How many parsing methods are known - illegal as a parsing method. */
  public static final int NPARSERS = 6;	

  /** Returns the appropriate HeroParser. */
  public static HeroParser newParser(int whichParser)
  {
	switch(whichParser)
	{
	case SAMBELL:
		return new SamBell();
	case DEEJAY:
		return new Deejay();
	case HTMLHERO:
		return new HtmlHero();
	case HEROMAKER:
		return new Heromaker();
	case NETSCAPEDEEJAY:
		return new NetscapeDeejay();
	case HEROCREATOR:
		return new HeroCreator();
	default:
	  throw new IllegalArgumentException ("Unknown parser type " + whichParser);
	}
  }

  /** Parses the enumerated parser name from input string. */
  public static int parseParserName(String name)
  {
	String Name = name.trim().toUpperCase();
    if(Name.endsWith("FORMAT")) 
		Name = Name.substring(0, Name.length() - 6).trim();
	if(Name.equals("SAMBELL") || Name.equals("SAM BELL")) return SAMBELL;
	if(Name.equals("DEEJAY")) return DEEJAY;
	if(Name.equals("HTMLHERO") || Name.equals("HTML HERO")) return HTMLHERO;
	if(Name.equals("HEROMAKER") || Name.equals("HERO MAKER")) return HEROMAKER;
	if(Name.equals("NSDEEJAY") || Name.equals("NETSCAPEDEEJAY")
		 || Name.equals("NETSCAPE DEEJAY") || Name.equals("NS DEEJAY")) return NETSCAPEDEEJAY;
	if(Name.equals("HEROCREATOR") || Name.equals("HERO CREATOR")) return HEROCREATOR;
	throw new IllegalArgumentException ("Unknown parser name \"" + name + "\"");
  }
  /** Returns the appropriate HeroParser. */
  public static HeroParser newParser(String name)
  {
	return newParser(parseParserName(name));
  }

  /** Sort of the opposite of parseParserName. */
  public static String toString(int whichParser)
  {
	switch(whichParser)
	{
	case SAMBELL:
		return "Sam Bell";
	case DEEJAY:
		return "Deejay";
	case HTMLHERO:
		return "HTML Hero";
	case HEROMAKER:
		return "Heromaker";
	case NETSCAPEDEEJAY:
		return "Netscape Deejay";
	case HEROCREATOR:
		return "Hero Creator";
	default:
	  throw new IllegalArgumentException ("Unknown parser type " + whichParser);
	}
  }
}