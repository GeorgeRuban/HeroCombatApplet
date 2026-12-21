package hero.parser;

import hero.*;
import java.io.*;
import java.util.StringTokenizer;
import java.util.Vector;

public class HeroCreator extends HeroParser
{
    private String readLine(DataInputStream in)
        throws IOException
    {

	// take out the DOS ANSI 1/2 and 1/4's, convert to ASCII
        String line = in.readLine();
        if(line == null) throw new EOFException();
	StringBuffer buf = new StringBuffer(line);
	int len = buf.length();
	for(int i=0; i<len; ++i)
	{
		if(buf.charAt(i) == 189 || buf.charAt(i) == 188) // 1/4
		{
			if(i > 0 && Character.isDigit(buf.charAt(i-1)))
			{
				buf.insert(i, ' ');
				++i;
				++len;
			}
			buf.setCharAt(i, '1');
			buf.insert(i+1, 
				buf.charAt(i) == 189 ? "/2" : "/4");
			len+=2;
			i+=2;
		}	
		else if(buf.charAt(i) == 215) // x
			buf.setCharAt(i, 'x');
	}

        // System.out.println(buf.toString());
        return buf.toString();
    }
    public String trimmedLine(DataInputStream in)
        throws IOException
    {
        String line;
        do
        {
            line = readLine(in);
            line = line.trim();
        }
        while(line.length() == 0);
	return line;
    }

    public Hero readHero(InputStream inputStream)
        throws IOException
    {
        DataInputStream in = new DataInputStream(inputStream);
        Hero hero = new Hero();
        hero.parser = Hero.HEROCREATOR;
        StringBuffer errorBuf = new StringBuffer();
        StringBuffer textBuf = new StringBuffer();
        String line = null;
	
	//	System.out.println("Reading Name");
	// 	Val	Characteristic	Cost
	do{
	    hero.name = line;
            line = readLine(in);	
		if(line == null) break;
	}while(!line.startsWith("\tVal\t"));

	// System.out.println("Reading Characteristics");
        for(int i = 0; i < hero.characteristics.length; i++)
        {
            line = trimmedLine(in);
            Characteristic stat = hero.characteristics[i];
	    int name = line.indexOf(stat.fullName);
	    if(name<0) throw new 
		IllegalArgumentException("Could not parse " + line + ", expecting " + stat.fullName);
            stat.setValue(line.substring(0, name).trim());
            stat.setCost(line.substring(name + stat.fullName.length()).trim(), errorBuf);
         }
	//	System.out.println("Read Characteristics");
	//	Cost	Powers	END/Roll
	do{
            line = readLine(in);		
	}while(!line.startsWith("\tCost\t"));

	// System.out.println("Reading powers");
        boolean inFramework = false;
        while(true)
        {
            line = readLine(in);
            Power p;
            if(line.charAt(0) != '\t' && hero.powers.size() > 0)
            {
                p = (Power)hero.powers.elementAt(hero.powers.size() - 1);
                p.text += " " + line.trim();
                continue;
            }
		// Skills separately
            if(line.startsWith("\tCost\t"))
                continue;
            if(line.endsWith("+\tDisadvantages"))
                break;
            p = new Power();
	    int secondTab = line.indexOf('\t', 1);
            String costString = line.substring(1, secondTab);
            p.text = line.substring(secondTab + 1).trim();
            if(!Character.isDigit(costString.charAt(costString.length() - 1)))
            {
                if(costString.charAt(0) == '(')
                {
                    p.text = costString + " " + p.text;
                    costString = "";
                }
                else
                {
                    int n;
                    for(n = costString.length() - 2; !Character.isDigit(costString.charAt(n)); n--);
                    p.multipowerSlot = costString.charAt(n + 1);
                    costString = costString.substring(0, n + 1);
                }
                inFramework = true;
            }
            else
            {
                inFramework = false;
            }
            if(costString.length() > 0)
                p.cost = Integer.parseInt(costString);
            hero.powers.addElement(p);
        }

        //while(!line.endsWith("+\tDisadvantages")) 
        //   line = trimmedLine(in);

        Disadvantage baseCost = new Disadvantage();
        baseCost.cost = Integer.parseInt(line.substring(0, line.length() - 
				"+\tDisadvantages".length()).trim());
        baseCost.text = "Base Points";
        hero.disadvantages.addElement(baseCost);
        while(true)
        {
            line = readLine(in);
            if(line.length() == 0)
                break;
            if(line.startsWith("OCV: "))
                break;
            if(line.charAt(0) != '\t' && hero.disadvantages.size() > 0)
            {
                Disadvantage d = (Disadvantage)hero.disadvantages.elementAt(hero.disadvantages.size() - 1);
                d.text += " " + line.trim();
                continue;
            }
            Disadvantage d = new Disadvantage();
	    int secondTab = line.indexOf('\t', 1);
            String costString = line.substring(1, secondTab);
            d.text = line.substring(secondTab + 1).trim();
            d.cost = Integer.parseInt(costString);
            hero.disadvantages.addElement(d);
        }

	// Read to notes, if any
	while(!line.startsWith("Total:\t")) line = trimmedLine(in);

	// System.out.println("Reading notes");
        StringBuffer notesBuf = new StringBuffer();
        while(true)
        {
            try
            {
                line = trimmedLine(in);
                if(line == null)
                    break;
                line = line.trim();
		if(notesBuf.length() == 0 && line.length() == 0) continue;
               if(line.startsWith("Note"))
                {
                    int ws = line.indexOf(' ');
                    if(ws > 0)
                        line = line.substring(ws);
                    else
                        line = "";
                }
                notesBuf.append(line).append('\n');
            }
            catch(EOFException ex) { break; }
        }
        if(notesBuf.length() > 0)
            hero.notes = notesBuf.toString();
        if(errorBuf.length() > 0)
            hero.errors = errorBuf.toString();
        hero.text = textBuf.toString();
        hero.calculateCost();
        return hero;
    }

    public static void main(String args[])
        throws IOException
    {
	HeroCreator parser = new HeroCreator();
        try
        {
            if(args.length == 0)
                do
                {
                    Hero hero = parser.readHero(System.in);
                    System.out.println(hero);
                }
                while(true);
            else for(int i = 0; i < args.length; i++)
            {
                InputStream in = new FileInputStream(args[i]);
                Hero hero = parser.readHero(in);
                System.out.println(hero);
            }

        }
        catch(EOFException ex) {}
    }

}
