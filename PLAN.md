# HERO Combat Applet — Modernization Plan

_Drafted 2026-12-20._

## Goal

Rewrite the circa-2000 Java applet in `CombatAppletSrc/` as a modern in-browser
app (React + TypeScript), keeping its behaviour, then continue developing it.

## What exists today (~8,500 lines of Java 1.0/1.1)

| Layer | Files | Role |
|---|---|---|
| Model | `hero/Hero.java`, `Characteristic.java`, `Power.java`, `Disadvantage.java` | 14 characteristics, figured stats (PD from STR, SPD from DEX, ...), point-cost validation with hero-favouring rounding |
| Writeup parsers | `hero/parser/*` (~2,300 lines) | Six formats: Sam Bell text, Deejay HTML, Netscape-Deejay, HTML Hero, Heromaker, Hero Creator |
| Power recognition | `hero/combat/PowersParser.java` (1,378 lines) | Free text to typed powers: Energy Blast, Killing Attack, Telekinesis, Ego Blast, Sam Bell martial-arts tables, movement, Damage Resistance/Reduction, Armor, skill levels, END cost, charges, dice notation |
| Combat engine | `Combat`, `CombatHero`, `Attack`, `Damage`, `Move`, `Action`, power subclasses | 1-on-1 fight on a 1D hex line: SPD phase chart, DEX order, OCV/DCV/ECV to-hit, normal and killing damage, knockback/knockdown, stun, recovery, END and exhaustion, range penalties, half-moves, AI action choice, ASCII "comic frame" |
| GUI | `hero/gui/CombatApplet.java`, `HeroLister.java` | AWT: two hero panels (Select / Combat Stats / Edit / New), Fight Phase / Round / Turn buttons, narration log |
| Data | `characters.txt` (46 heroes), `characters2.txt` (321) | Sam Bell writeups |

Key point: the engine has no AWT dependency. Narration goes to a `PrintStream`
and randomness comes from `Math.random()`, so the model, parsers and combat
code port almost line for line. Only the UI needs a real redesign.

## Technology

- **React + TypeScript + Vite**, static site (no server); can be hosted on
  GitHub Pages. Character `.txt` files load with `fetch`.
- **Vitest** for unit and golden tests.
- **git** for version control (folder is not yet a repository).

## Verification strategy

Java 17 and Node 22 are installed locally.

1. **Golden parse tests.** Compile the original Java and dump
   `Hero.toString()` and `CombatHero.toString()` for all 367 characters. The
   TypeScript port must reproduce this output exactly.
2. **Seeded combat.** Put all dice rolls behind one seedable RNG module so
   fights are reproducible, then test the engine rules (to-hit, damage,
   knockback, SPD chart, recovery) directly.

## Phase 1: faithful port — DONE (2026-12-20)

Status: engine ported and verified (all 367 heroes parse identically to the
Java original; 106 seeded fights narrate identically; 487 tests). React UI in
`web/` with feature parity. Run with `npm run dev` in `web/`.

Findings while porting:
- The shipped Java source did not compile (mid-refactor: `Hero.SAMBELL` etc.
  had moved to `AllParsers`); the golden harness patches a copy.
- Under modern Java, `Integer.parseInt("+5")` succeeds where Java 1.1 threw,
  which changes parses; the harness restores 1.1 behaviour.
- UI differences from the applet: one shared roster for both panels (edits
  show on both sides); edits are applied with Apply / Save as new rather than
  on tab switch; a roster picker replaces the two HTML pages; you can add
  writeups from a local file.

Original steps:


1. `git init`; keep `CombatAppletSrc/` as an untouched reference.
2. Scaffold `web/` (Vite + React + TS + Vitest).
3. Port the model: `Characteristic`, `Hero`, `Power`, `Disadvantage`.
4. Port the Sam Bell parser and `PowersParser`.
5. Write a small Java harness to dump parse output; add golden tests.
6. Port the combat engine. Narration becomes a list of structured events
   instead of a text stream, so the UI can render it richly.
7. Build the React UI with feature parity:
   - Two hero pickers grouped by team
   - Tabs per hero: Select (parsed stats with original text), Combat Stats,
     Edit (live re-parse with error display), New Hero
   - Strategy picker (Random Action / Random Attack / Biggest Attack /
     specific action), knockdown toggle, skill-level allocation (OCV / DCV /
     damage)
   - Fight Phase / Round / Turn buttons, round/phase display
   - Narration log plus a graphical hex strip replacing the ASCII frame
8. Drop "Separate from Page" (a resizable layout makes it unnecessary).

## Phase 2: new development (candidates)

- Port the remaining five parsers (Deejay, NetscapeDeejay, HtmlHero,
  Heromaker, HeroCreator).
- ~~Read the [Great Net Book of Real HEROs](http://www.sysabend.org/champions/gnborh/)'s
  text sheets~~ (`parser/netBook.ts`; all of them are in the Net Book roster). Not its
  few HTML sheets.
- Import modern Hero Designer files.
- Actions the original marks unimplemented: Block, area-effect
  (`TARGET_HEX`) attacks.
- 2D hex map with facing.
- More than two combatants / team fights.
- Save edited and new heroes locally (browser storage, file export).
- Parse more powers and disadvantages.

### Optimal Attack (first version and both stretch goals done, 2026-12-23)

A strategy choice alongside Random Attack, Biggest Attack and Random Action
(`web/src/engine/combat/optimal.ts`). It picks the attack and the split of
skill levels between OCV, DCV and damage that maximizes expected harm done,
less expected harm taken from the opponent's best attack before the hero's
next phase (with the opponent splitting their own levels between OCV and
damage however hurts the hero most). Harm is the larger share of remaining STUN or BODY a blow
removes, capped at 1; damage odds are exact, after defenses and damage
reduction.

Share of fights it wins (`npm run benchmark` in `web/`, 2026-12-23; 50% would
be no benefit, margins are twice the standard error):

| Pairs of heroes | vs. Random Attack | vs. Biggest Attack | vs. Random Action |
|---|---|---|---|
| Even, one high DEF and one high DCV | 84% ±2 | 72% ±3 | 87% ±2 |
| Even, similar DEF and DCV | 74% ±2 | 64% ±3 | 81% ±2 |
| Identical heroes | 75% ±2 | 67% ±3 | 84% ±3 |

An earlier figure of 59% came from random pairs, most of them so lopsided that
the same hero wins whatever the strategy. A separate test showed that the extra
benefit when strengths are opposite comes from how skill levels are split, not
from the choice of attack.

Stretch goal 1 (done): the harm expected from the opponent is scaled down
by the chance the hero's blow stops it. A blow that leaves the opponent
unconscious or dying removes all their actions before the hero's next
phase; one that stuns them (more STUN past defenses than their CON) removes
one, unless they are already stunned. The chances come from the same exact
damage odds. Against the version before it (`npm run benchmark -- --against
507a084`), the current one wins 51% ±1 of fights between even pairs with
opposite strengths, 53% ±2 with similar strengths and 57% ±2 between
identical heroes. (That includes the small updates for the rule fixes R1-R3.)

Stretch goal 2 (done): the hero may half-move away before attacking, or
make a full move (away or towards) instead of attacking, so as to shoot
from where the opponent can't reach. The opponent is assumed to close in
and attack as soon as they can, and each choice is credited with the hero's
best attack at their next phase from where that leaves the two. Backing
off must keep at least half the harm the hero could do by standing, and a
full move away must lead to a better attack than staying would: without
those rules, heroes who were losing ran for ever, or shot from where they
could hardly hit, and about 230 fights in 36,000 that had been wins never
ended. With nothing in reach, Optimal Attack now closes in rather than
acting at random. Against the version before it (`npm run benchmark --
--against e1bbb67`), it wins 52% ±2 of fights in each of the three groups
(measured after the half-move penalty below was dropped);
against the other strategies it gained 1 to 3 points (to 83/71/85, 74/63/79
and 76/67/82, from 82/69/84, 73/63/77 and 75/66/78). Decisions take about 2 to 4 ms, at
worst about 30.

Being prone (2026-12-23): with knockback now leaving heroes on the ground, and
Breakfall to prevent it, the shares above became 82/70/86, 71/62/78 and
75/66/84. Optimal Attack weighs maneuvers that make someone fall, but not
knockback.

Starting apart (2026-12-23): `npm run benchmark -- --apart` starts fights by
perception instead of side by side. The shares are then 81/70/85, 68/65/77
and 75/69/84. Random Attack and Biggest Attack now close in when nothing is
in reach, instead of acting at random.

Dodge (2026-12-23): every hero can now Dodge (+3 DCV, 1 END; 5th Edition
Revised p. 386 and 425), unless their martial arts give a better one (about
a third have one at +5). The original had only the martial ones. The Java
copy has the same change, so the golden fights and hero listings were
regenerated. Optimal Attack may Dodge instead of attacking, to sit out the
opponent's attack and strike on a phase the opponent can't answer. It is
only tried when the opponent gets fewer actions after the hero's next phase
than after this one, so it only helps faster heroes: against the version
that never dodges (`--against b4ab3f7`) it wins 52% ±2 of fights between
even pairs with opposite strengths, 50% with similar strengths, and exactly
half between identical heroes. Random Action now dodges at random too, which
is why Optimal Attack's share against it rose (the table above). Block is
not in the engine at all: about a third of the heroes list a Martial Block,
which the parser skips. It is left for later, with the question of whether
the engine should let heroes abort an action to Dodge or Block.

Unaware heroes (2026-12-25): when a fight starts by perception, the hero who
didn't notice the other now does nothing until they do, and the log says
when that is. They notice if hit, or attacked hand to hand, or once the
opponent comes within the distance their first roll allowed. Otherwise they
get another Perception roll at the end of each turn, and one whenever a shot
misses them, at +2 for every shot that has missed so far. (Before, they
became aware after the opponent's free action, without a word.) The rules
give the roll but not this timetable.

Learned Attack (2026-12-25): a fifth strategy, between knowing nothing and
knowing everything. It makes the same choice as Optimal Attack, but from
what the hero believes about the opponent (`knowledge.ts`). A hero starts by
assuming the opponent is like themselves: as hard to hit, as tough, with the
same attacks. Attacking shows how hard the opponent is to hit, and a hit how
well they stand up to that kind of attack; the hero takes that in on a
Tactics roll, or an INT Roll (9 + INT/5) without the skill. Being attacked
shows that attack with no roll, and seeing the opponent move shows that way
of moving; until then the hero expects them to move as the hero can. How
often they act (their Speed) takes a roll at the end of each full turn, and
until then is taken to be the hero's own. Position and the STUN and BODY the
opponent has left are always known. The rules leave all this to the
GM; Analyze is the nearest thing, and nobody in the rosters has it. One rule
was needed beyond that: a tough hero expects every attack to bounce off, and
would never find out that an untried one works, so a hero whose best attack
is getting nowhere (under a tenth of what the opponent has left) tries one
against a defense not yet tested. Fights won by Learned Attack
(`npm run benchmark -- --learned`):

| Pairs of heroes | vs. Random Attack | vs. Biggest Attack | vs. Random Action | vs. Optimal Attack |
|---|---|---|---|---|
| Even, one high DEF and one high DCV | 77% ±3 | 63% ±3 | 82% ±2 | 40% ±2 |
| Even, similar DEF and DCV | 70% ±2 | 59% ±3 | 76% ±2 | 46% ±2 |
| Identical heroes | 76% ±3 | 67% ±3 | 83% ±3 | 49% ±2 |

Between identical heroes the first guess is exactly right, so it plays as
Optimal Attack does. Not done: a bonus to the roll for sharper senses, and
showing what a hero has learned anywhere but the battle text.

A half move before an action no longer costs -1 OCV (2026-12-23): the
original charged it, but 5th Edition Revised has no such penalty (item D1 in
`COMBAT-REVIEW.md`). The engine, `optimal.ts` and the golden build's Java copy
all changed.

Not yet modelled:
- Knockback, and the damage it does (which can also stun or knock out).
- A stunned opponent's halved DCV on the hero's following attack, and a
  stun whose lost action falls after the hero's next phase. Both were
  tried and between them changed one fight in 1,200, so were left out.
- The opponent's blow stunning the hero.
- Opponents who don't close in (who back off too, dodge, or move at
  random), looking more than one phase ahead, and recovery.

## Known issues in the original (to flag, not silently fix)

- ~~`DefensePower.checkDefense` accepts `defense == 8`, one past the array end.~~
  Fixed: defense indexes are now a `Defense` type (0-7) checked by the compiler.
- ~~`Damage`: a "+1 pip" remainder adds STUN but never BODY.~~
  Not a bug: that is correct per the rules.
- ~~`CombatHero.actsOnPhase` spaces phases 12/SPD apart from segment 12, which
  differs from the Speed Chart (5th ed. Revised, p. 357) for SPD 1, 5, 7, 9, 10, 11
  (e.g. SPD 5 acts on 2, 5, 7, 10, 12 instead of 3, 5, 8, 10, 12; SPD 1 acts on
  12, not 7). Documented in `web/src/engine/speed.test.ts`.~~
  Fixed: `actsOnPhase` now uses the Speed Chart table (`speedChart.ts`); the
  golden build applies the same fix to its Java copy (`tools/golden/SpeedChart.java`).
- ~~Spent charges are never restored between fights: `parsedPowers` and
  `origPowers` are the same objects, so a new fight starts with the charges
  left over from the last one (and the "used/total" charge display never shows).~~
  Fixed: `origPowers` holds unspent clones, and `reinitialize` restores charges
  from them (`web/src/engine/charges.test.ts`).
- ~~`Attack.setDistance` is not idempotent when a half move is set, and
  `Attack.equals` calls it (twice); this can drift OCV range modifiers.~~
  Fixed: `equals` compares attacks without changing them. This and three other
  bugs fixed at the same time (double winners, skill levels carried into a
  rematch, chosen attacks replaced) are described in `COMBAT-REVIEW.md`.
- ~~In `findActions`, the last attack in the list is never compared when
  dropping inferior attacks.~~
  Fixed: every attack is compared, and the block is simplified to `addUndominated`;
  the golden build applies the same one-line loop fix to its Java copy.
- A hand-to-hand hit draws `*` over the target's letter in the frame.
- ~~Combat fails to start if one name is a prefix of the other (e.g. "Flash" vs
  "Flash II"): the letter-finding loop runs off the end of the shorter name.~~
  Fixed: the shorter name uses its last letter, the longer its next non-space
  letter (`web/src/engine/frameLetters.test.ts`); no golden fight was affected.
- ~~When a writeup has a "1/2 END STR"-style power, the STR strike appears twice
  in the action list (the modified `strength` is both the built-in punch and a
  parsed power).~~
  Fixed: `reinitialize` no longer adds the strength a second time when it is
  also a parsed power (`web/src/engine/strength.test.ts`); patched in the golden
  build's Java copy too.

Any deliberate behaviour change will be documented and tested against
the golden output so it is visible as a change.
