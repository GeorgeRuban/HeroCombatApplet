import hero.*;
import hero.combat.*;
import hero.parser.SamBell;

import java.io.*;
import java.util.*;

/** Dumps the original applet's parse results and seeded combat logs as JSON,
 * so the TypeScript port can be tested against them.
 * Usage: java Golden outDir characters.txt characters2.txt */
public class Golden
{
  static String q(String s)
  {
    if(s == null) return "null";
    StringBuilder b = new StringBuilder("\"");
    for(int i = 0; i < s.length(); ++i)
    {
      char c = s.charAt(i);
      switch(c)
      {
      case '"': b.append("\\\""); break;
      case '\\': b.append("\\\\"); break;
      case '\n': b.append("\\n"); break;
      case '\r': b.append("\\r"); break;
      case '\t': b.append("\\t"); break;
      default:
        if(c < 0x20) b.append(String.format("\\u%04x", (int)c));
        else b.append(c);
      }
    }
    return b.append('"').toString();
  }

  static String arr(List<String> items)
  {
    StringBuilder b = new StringBuilder("[");
    for(int i = 0; i < items.size(); ++i)
    {
      if(i > 0) b.append(",");
      b.append("\n      ").append(q(items.get(i)));
    }
    return b.append(items.isEmpty() ? "]" : "\n    ]").toString();
  }

  static String nl(String s) { return s.replace("\r\n", "\n"); }

  static String trace(Throwable e)
  {
    return e.getClass().getName() + ": " + e.getMessage();
  }

  /** Reads heroes the way HeroReader does: one stream, stop at EOF or
   * at the first exception. */
  static List<Hero> readAll(String file, List<String> errors) throws IOException
  {
    List<Hero> heroes = new ArrayList<>();
    SamBell.defaultGroup = null;
    SamBell parser = new SamBell();
    try(InputStream in = new FileInputStream(file))
    {
      while(true) heroes.add(parser.readHero(in));
    }
    catch(EOFException expected) {}
    catch(RuntimeException e) { errors.add(trace(e)); }
    return heroes;
  }

  public static void main(String[] args) throws IOException
  {
    String outDir = args[0];
    Map<String, List<Hero>> byFile = new LinkedHashMap<>();

    StringBuilder heroesJson = new StringBuilder("[\n");
    boolean first = true;
    for(int f = 1; f < args.length; ++f)
    {
      String path = args[f];
      String name = new File(path).getName();
      List<String> errors = new ArrayList<>();
      List<Hero> heroes = readAll(path, errors);
      byFile.put(name, heroes);
      System.err.println(name + ": " + heroes.size() + " heroes, errors " + errors);

      for(int i = 0; i < heroes.size(); ++i)
      {
        Hero h = heroes.get(i);
        if(!first) heroesJson.append(",\n");
        first = false;
        heroesJson.append("  {\n    \"file\": ").append(q(name))
          .append(",\n    \"index\": ").append(i)
          .append(",\n    \"name\": ").append(q(h.name))
          .append(",\n    \"group\": ").append(q(h.group))
          .append(",\n    \"text\": ").append(q(h.text))
          .append(",\n    \"heroText\": ").append(q(h.toString()))
          .append(",\n    \"samBellText\": ").append(q(SamBell.toString(h)));
        try
        {
          CombatHero ch = new CombatHero(h);
          List<String> parsed = new ArrayList<>();
          for(Object p : ch.parsedPowers) parsed.add(p.toString());
          List<String> actions = new ArrayList<>();
          for(Object a : ch.findActions()) actions.add(a.toString());
          heroesJson.append(",\n    \"combatText\": ").append(q(ch.toString()))
            .append(",\n    \"parsedPowers\": ").append(arr(parsed))
            .append(",\n    \"actions\": ").append(arr(actions));
        }
        catch(RuntimeException e)
        {
          heroesJson.append(",\n    \"combatError\": ").append(q(trace(e)));
        }
        heroesJson.append("\n  }");
      }
    }
    heroesJson.append("\n]\n");
    write(outDir + "/heroes.json", heroesJson.toString());

    // Seeded combats.
    StringBuilder combatsJson = new StringBuilder("[\n");
    int k = 0;
    for(Map.Entry<String, List<Hero>> e : byFile.entrySet())
    {
      List<Hero> heroes = e.getValue();
      int n = heroes.size();
      int pairs = Math.min(n, 60);
      for(int i = 0; i < pairs; ++i, ++k)
      {
        int a = (i * 5) % n;
        int b = (i * 7 + 3) % n;
        int seed = 1000 + k;
        Rng.seed(seed);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        String error = null;
        int actions = 0;
        String winner = null;
        try
        {
          Combat c = new Combat(new CombatHero(heroes.get(a)),
                                new CombatHero(heroes.get(b)), out);
          while(!c.finished() && actions < 2000) { c.nextAction(); ++actions; }
          if(c.victor != null) winner = c.victor.name;
        }
        catch(RuntimeException ex) { error = trace(ex); }

        if(k > 0) combatsJson.append(",\n");
        combatsJson.append("  {\n    \"file\": ").append(q(e.getKey()))
          .append(",\n    \"a\": ").append(a)
          .append(",\n    \"b\": ").append(b)
          .append(",\n    \"seed\": ").append(seed)
          .append(",\n    \"actions\": ").append(actions)
          .append(",\n    \"winner\": ").append(q(winner))
          .append(",\n    \"error\": ").append(q(error))
          .append(",\n    \"log\": ").append(q(nl(out.toString())))
          .append("\n  }");
      }
    }
    combatsJson.append("\n]\n");
    write(outDir + "/combats.json", combatsJson.toString());
  }

  static void write(String path, String s) throws IOException
  {
    try(Writer w = new OutputStreamWriter(new FileOutputStream(path), "UTF-8"))
    {
      w.write(s);
    }
  }
}
