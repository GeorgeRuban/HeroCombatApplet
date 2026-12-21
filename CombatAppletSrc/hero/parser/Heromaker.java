package hero.parser;

import hero.*;
import java.io.*;
import java.util.StringTokenizer;
import java.util.Vector;

public class Heromaker extends HeroParser
{
    private static String trimmedLine(DataInputStream in)
        throws IOException
    {
        String line;
        do
        {
            line = in.readLine();
            if(line == null)
                throw new EOFException();
            line = line.trim();
        }
        while(line.length() == 0);
        return line;
    }

    private static void checkString(String read, String expected)
    {
        if(!expected.equalsIgnoreCase(read))
            throw new IllegalArgumentException("Could not parse " + read + ", expecting " + expected);
        else
            return;
    }

    public Hero readHero(InputStream inputStream)
        throws IOException
    {
        DataInputStream in = new DataInputStream(inputStream);
        Hero hero = new Hero();
        hero.parser = Hero.HEROMAKER;
        StringBuffer errorBuf = new StringBuffer();
        StringBuffer textBuf = new StringBuffer();
        hero.name = name;
        String line;
        for(int i = 0; i < hero.characteristics.length; i++)
        {
            line = trimmedLine(in);
            if(i == 0 && line.indexOf("STR") < 0)
            {
                hero.name = line;
                i--;
            }
            else
            {
                Characteristic stat = hero.characteristics[i];
                StringTokenizer st = new StringTokenizer(line);
                stat.setValue(st.nextToken());
                checkString(st.nextToken().substring(0, 2), stat.name.substring(0, 2));
                stat.setCost(st.nextToken(), errorBuf);
            }
        }

        trimmedLine(in);
        boolean inFramework = false;
        do
        {
            do
                line = in.readLine();
            while(line.length() == 0);
            Power p;
            if(Character.isSpace(line.charAt(0)) && hero.powers.size() > 0)
            {
                p = (Power)hero.powers.elementAt(hero.powers.size() - 1);
                p.text += " " + line.trim();
                continue;
            }
            if(line.startsWith("Powers Cost"))
                break;
            p = new Power();
            StringTokenizer st = new StringTokenizer(line);
            String costString = st.nextToken();
            p.text = line.substring(costString.length()).trim();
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
        while(true);
        while(!line.startsWith("Base Points:")) 
            line = trimmedLine(in);

        Disadvantage baseCost = new Disadvantage();
        baseCost.cost = Integer.parseInt(line.substring("Base Points:".length()).trim());
        baseCost.text = "Base Points";
        hero.disadvantages.addElement(baseCost);
        do
        {
            line = in.readLine();
            if(line.length() == 0)
                break;
            if(Character.isSpace(line.charAt(0)) && hero.disadvantages.size() > 0)
            {
                Disadvantage d = (Disadvantage)hero.disadvantages.elementAt(hero.disadvantages.size() - 1);
                d.text += " " + line.trim();
                continue;
            }
            if(!Character.isDigit(line.charAt(0)))
                break;
            StringTokenizer st = new StringTokenizer(line);
            Disadvantage d = new Disadvantage();
            String costString = st.nextToken();
            d.text = line.substring(costString.length()).trim();
            d.cost = Integer.parseInt(costString);
            hero.disadvantages.addElement(d);
        }
        while(true);
        StringBuffer notesBuf = new StringBuffer();
        do
        {
            try
            {
                if(line.startsWith("Note"))
                {
                    int ws = line.indexOf(32);
                    if(ws > 0)
                        line = line.substring(ws);
                    else
                        line = "";
                }
                notesBuf.append(line).append('\n');
                line = in.readLine();
                if(line == null)
                    break;
                line = line.trim();
                continue;
            }
            catch(EOFException ex) {}
            break;
        }
        while(true);
        if(notesBuf.length() > 0)
            hero.notes = notesBuf.toString();
        if(errorBuf.length() > 0)
            hero.errors = errorBuf.toString();
        hero.text = textBuf.toString();
        hero.calculateCost();
        return hero;
    }

    public static void setName(String filename)
    {
        name = filename;
        int j = name.lastIndexOf(47);
        if(j >= 0)
            name = name.substring(j + 1);
        j = name.lastIndexOf(46);
        if(j >= 0)
            name = name.substring(0, j);
    }

    public static void main(String args[])
        throws IOException
    {
	Heromaker h = new Heromaker();
        try
        {
            if(args.length == 0)
                do
                {
                    Hero hero = h.readHero(System.in);
                    System.out.println(hero);
                }
                while(true);
            for(int i = 0; i < args.length; i++)
            {
                InputStream in = new FileInputStream(args[i]);
                setName(args[i]);
                Hero hero = h.readHero(in);
                System.out.println(hero);
            }

        }
        catch(EOFException ex) {}
    }

    public Heromaker()
    {
    }

    public static String name;
}
