# HERO Combat (web)

A TypeScript + React rewrite of the 1997–2000 Java **HERO System Combat Applet**
(original source in `../CombatAppletSrc`). It parses Sam Bell's Champions
character writeups and lets two characters fight under HERO System rules.

## Run

```sh
npm install
npm run dev      # http://localhost:5173
npm test         # golden + unit tests
npm run build    # static site in dist/
npm run benchmark  # how much Optimal Attack helps (about a minute); add -- --learned for Learned Attack
```

## Layout

| Path | What |
|---|---|
| `src/engine/hero.ts` | Character model: characteristics, costs, powers |
| `src/engine/parser/samBell.ts` | Sam Bell text writeup parser (and writer) |
| `src/engine/combat/powersParser.ts` | Turns power text into attacks, defenses, movement, skill levels |
| `src/engine/combat/*` | Combat engine: actions, damage, `CombatHero`, `Combat`, narration |
| `src/engine/java.ts` | Java 1.1 semantics the port relies on (float math, `charAt` exceptions, `StringTokenizer`...) |
| `src/engine/rng.ts` | All dice go through here; seedable for replays/tests |
| `src/app/arena.ts` | Controller: roster, the two combatant panels, the fight (mirrors the applet's event handling) |
| `src/components/*` | React UI |
| `public/data/*.txt` | Character files (Sam Bell writeups) |

## Fidelity to the original

The engine is a deliberately literal port, quirks included. It is checked
against output captured from the original Java code:

- `../tools/golden/build.sh` (`npm run golden`) compiles a lightly patched copy
  of the Java source (seeded dice, Java 1.1 `parseInt`), and dumps every hero's
  parse and 106 seeded fights to `src/engine/__golden__/`.
- `src/engine/golden.test.ts` requires the TypeScript port to reproduce all of
  it character for character.

Known quirks kept for now (Phase 2 candidates) are listed in `../PLAN.md`.
