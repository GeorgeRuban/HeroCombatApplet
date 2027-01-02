# On Patrol: a HERO System game

_Drafted 2026-12-29. "On Patrol" is a working title._

## Goal

A game in the browser, played from above on a map, in the spirit of
[Five Floors Down](https://github.com/GeorgeRuban/FiveFloorsDown). Pick a hero
from the rosters and go out on patrol. The city throws randomly generated
trouble at them: muggings, burning cars, bank robberies, and in the end a
supervillain. Later, take a team.

**One game is one night's patrol: five encounters, the last a supervillain.**
That gives the same shape as five floors and a boss.

## What Champions II suggests

The "Encounter Charts" chapter (Champions II, Revised, p. 63-68) is a set of
nested 2d6 tables, meant for a GM who picks and adapts. A program has to do
the picking, so its advice matters as much as its tables.

| 2d6 | Encounter | Chance | Includes |
|---|---|---|---|
| 2 | Special | 3% | space, aliens, a Hunted, a DNPC, a secret identity, an origin |
| 3 | Natural disaster | 3% | flood, storm, avalanche, forest fire, earthquake |
| 4 | Man-made disaster | 8% | train, plane or freeway crash, fire, collapse, chemicals |
| 5-6 | Major crime | 25% | robbery, hostages, hijacking, extortion |
| 7-9 | Minor crime | 42% | assault, robbery, burglary, drugs, arson |
| 10-12 | Accident | 17% | cars, industry, falls, medical emergencies |

Two thirds are crimes, which the combat engine half covers already. Further
rolls give:

- **When the hero arrives:** from a day early to a day late. In a game only the
  middle matters: a turn early, just in time, or a turn late.
- **How many people:** 1-3 for small events, two dice multiplied for large ones.
- **Whether anything happens:** 6+ on 2d6 while on patrol.

The advice to build in:

- **Prevention beats cleaning up.** Arriving early should be a reward, and the
  best results should go to stopping things before anyone is hurt.
- **Fit the encounter to the hero,** and never one where they are helpless.
  No falling window washer for someone who can neither fly nor leap.
- **Beating the crooks is easy; the trouble is keeping people safe.** This is
  the heart of the game (see below).
- **Roll twice and combine.** A robbery during a blackout, a mugger beside a
  burning car. Cheap variety, once the pieces exist.

The same book has what is needed to fill the map: bystanders and three grades
of thug (p. 57-60), and damage from vehicles, electricity, fire and chemicals
(p. 17-19).

## What makes it a superhero game

A straight fight with thugs is no contest. A thug has 4 PD and 10 BODY, so an
average blow of 14d6 normal damage leaves one *dying*, and 86 of our 321
heroes hit at least that hard. Meanwhile 155 heroes have 6 or more resistant
PD, so a 1d6 killing pistol can't do them any BODY.

So the question each phase isn't "can I win?" but **"can I win without anyone
getting hurt?"**

- **Pull your punches** (5th Edition Revised, p. 395): half BODY, at -1 OCV per
  5d6, which the rules let us waive for a four-color game. Using less STR, or
  fewer dice, also works.
- **Everyone is worth something.** Score for people rescued and crooks taken
  alive; lose it for bystanders hurt, and more for anyone killed.
- **Clocks.** The car explodes in 2d6 segments. The robber shoots a hostage.
- **Knockback has consequences:** into a wall, a parked car, or a bystander.
- **Presence attacks** ("Drop it!") can end a mugging without a blow.

**Losing.** Being knocked out ends the encounter badly, not the game. BODY heals
over weeks (REC per month), so wounds last all night, while STUN and END come
back between encounters. That is the slow drain that Hit Points and Short Rests
provide in Five Floors Down. The patrol ends at 0 BODY, or by going home.

## The map

- **Hexes, 1" (2 m) each,** as in the rules, so all the distances we have apply.
- **A new small map for each encounter:** a city block or a building, seen from
  above. Speed varies enormously: half our heroes move 9" or less in a
  phase, but a quarter move 25" or more. About 60 x 40 hexes lets the
  fast use their speed without making the slow walk for minutes.
- **Between encounters, a simple city screen** rather than a huge map: what is
  reported, how far, and where to go. Fast heroes get there earlier.
- **Terrain:** street, sidewalk, wall, door, window, car, fire, water. Walls and
  cars have DEF and BODY, so a strong hero can go through them.
- **Height** (flying, rooftops, falling) starts as a single number per
  figure, not a third dimension on the map.

## How to build it

**In this repository, as a second page** of the same site (`patrol.html` beside
the combat app). They share the parsers, rosters and rules, and one push
publishes both. A separate repository, as Five Floors Down has, would mean
keeping two versions of the engine in step.

**A new fight engine for the map, sharing the rules with the old one.** The
present engine is written for two fighters on a line: `x`, `direction` and a
single `target` run through `combatHero.ts` and `optimal.ts`. It also has to keep
matching the Java copy word for word. Bending it to hexes and crowds would
endanger both. Instead:

1. Split `CombatHero` in two. What a character *is* (powers, defenses, levels,
   charges, STUN/BODY/END, stunned, prone, taking damage) becomes a shared
   class with no idea of position. The duel keeps its line on top of that.
2. The 596 tests we have, golden fights included, show whether the split changed
   anything.
3. The map game puts hexes, facing, cover and many fighters on top of the same
   shared class.

**From Five Floors Down,** copied and adapted, since it is also our own code:
the session that runs walking, turns and the computer's moves (`session.ts`), the
canvas map with sliding figures (`DungeonMap.tsx`), sight and pathfinding (`grid.ts`,
changed from squares to hexes), saving a game, and letting the computer play a
companion.

**From this project:** the rosters, Speed Chart, noticing and surprise, sounds,
and stick figures.

**Computer opponents:** thugs need only simple rules (shoot, grab a hostage, run
when it goes badly). Supervillains need something like Optimal Attack, which
assumes a duel on a line. The expected damage part carries over; movement needs
a new version.

**Fair villains:** pick the last opponent from the roster by fighting quick
simulated duels with the present engine, and choosing one the hero beats
perhaps half the time.

## Stages

Each ends with something to play.

| Stage | What you can do | Main work |
|---|---|---|
| **0. Groundwork** | Nothing new to see | Split `CombatHero`; hex grid with sight, paths and range; tests |
| **1. A mugging** | One hero, a street, 1-3 armed thugs and a victim | Map page, movement, attacks, pulled punches, knockback into things, thug behavior, a score |
| **2. A night's patrol** | Five encounters, ending with a villain | The encounter tables, recovery, matching the villain, saving, results screen |
| **3. Rescues** | Burning cars, house fires, falling people | Grabbing and carrying, lifting and breaking, fire that spreads, clocks |
| **4. Major crimes** | Bank robbery, hostages, agents | Sneaking in, presence attacks, holding a hostage, area attacks, larger groups |
| **5. A team** | Up to four heroes, some played by the computer | Several heroes, companion behavior, bigger encounters |
| **6. The rest** | Disasters, Hunteds, DNPCs, combined encounters, experience | Mostly new content on finished machinery |

Stage 1 is the real test: if one mugging isn't fun, five won't be.

### Status

**Stages 0 and 1 are built** (2026-12-29): `web/src/engine/combat/fighter.ts` is the
shared half of the old `CombatHero`, and the game is in `web/src/patrol/`, at
`patrol.html`. What was settled on the way:

- **Careful or All out** replaces separate controls for dice and pulled punches.
  Careful works out the most effective blow with at most a 1% chance of leaving
  the target dying, not counting what they are knocked into.
- **The alley is a dead end,** so the muggers have to get past the hero.
- **Muggers panic.** One beside the victim when the hero is noticed has a 50%
  chance each phase of attacking them, unless the hero is next to the mugger.
- A bot (`bot.ts`) plays whole muggings, for tests and for balance. Playing
  carefully, it gets a perfect rescue 60-90% of the time with the suggested heroes.
- Non-combat speed: twice as far for the whole phase, at half DCV until the next.
  Anyone running away uses it too.
- **Arrival:** a turn early (5 in 16), on time (6) or a turn late (5), the middle of
  the book's table. Early, the victim is walking home with the muggers behind, who
  give it up if they see the hero (1 point each, not the 2 for catching them). Late,
  they have the money and are leaving, and the hero comes from the nearer end of the
  street. Played by the bot, early is easiest and late is hardest.
- Not modelled: smashing through walls and cars, cover, holding a phase, and height
  (flyers and leapers pass over buildings, but always land in the street).

**Stage 2 is built** (2027-01-01): `night.ts` runs the night, `encounter.ts` has the rules
every encounter shares, `crimes.ts` the minor crimes and `showdown.ts` the villain.

- **Four minor crimes:** a mugging, a beating, a burglary and a drug deal. Each has its
  own early, on time and late.
- **Two reports at a time, and time for one.** The nearer it is and the faster the hero,
  the likelier to be early. The other has no consequences. Gangs grow by one after the second.
- **STUN and END come back between encounters; BODY and spent charges don't.** Being
  knocked out costs points, not the night. Reaching 0 BODY ends it, and so does going home.
- **The villain** comes from the roster's villain teams, and some others named in
  `night.ts`. Up to 20 are tried, in up to 8 quick fights each on the map, for one the bot
  beats about half the time. One not beaten in eight turns leaves.
  Those nearest the hero in points are tried first, with some chance in it. Over eight
  heroes the bot then wins 32-68% of the time; in random order, 51-91% over five of them.
  More chance gives more variety, but less even fights.
- **Saving** is in the browser, between encounters only. Leaving in the middle of one goes
  back to before it.
- Left out: the roll for whether anything happens, and matching the crimes to the hero.

**Stage 3 is built** (2027-01-02): three rescues in `rescues.ts`, reported alongside the crimes.
Nobody is fought. Time does the harm, at the end of each segment.

- **A car on fire:** someone is stuck in it, and others may be lying nearby. It blows up
  after 2d6 segments and the time the hero needs to get there, with 12d6 that drop by one
  for each inch. Early gives 6 segments more, and on time 2.
- **A house fire:** six rooms and a corridor. The fire spreads through doors and grows from
  1 pip to 2d6 killing damage. Smoke is STUN that only Life Support stops, until someone is
  out, and then 1 BODY a phase as well, as for drowning. The roof comes down in the end. Walls can be broken through.
- **People falling:** they hang on, one slips after another, and they fall by the rules.
  Flyers, swingers, leapers and telekinetics catch them in the air. The strong can stand
  underneath, where each 5 STR takes a die off. Only heroes who can do one of these are sent.
- **Freeing and carrying:** enough STR frees someone at once. Otherwise break what holds
  them, or make a STR Roll, which gets easier each time. STR 15 carries two. Telekinesis
  works from a distance. Whoever is carried out of danger is put down without being asked.
- **Weight:** everyone weighs 100 kg. Carrying a quarter or more of what the hero can lift takes
  1" to 8" off every way of moving (p. 379). The rest of Encumbrance is for heroic games only.
- **Swinging indoors** goes no more than 2", for want of anything high to swing from. The book
  leaves that to the GM. Leaping and flying indoors only have to follow the rooms.
- **Finding people:** in a house, they're only shown once the hero sees them. Those who are awake
  call for help: a Perception roll each phase, by hearing, at -2 for each wall in the way (our number), tells which
  room they're in, since hearing is no targeting sense. N-Ray Vision, Spatial Awareness and
  Detects for life at range reach through the walls. Radar, Active Sonar and infrared don't.
  Flames are always shown, and so is everyone outdoors, even around corners.
- The bot saves everyone most of the time when there are one or two. Three people, or arriving late,
  is hard.
- Left out: putting fires out (only one character in the roster has an attack named for
  cold, wind or water), Force Walls, lifting or throwing the car, and preventing the accident.

## Powers the engine doesn't handle yet

The duel ignores these, but on a map they matter. Heroes in the 321 roster whose
writeups mention them (a rough text search):

| Power | Heroes | Needed by |
|---|---|---|
| Area attacks, explosions | 108 | Stage 4 (crowds) |
| Entangle | 38 | Stage 1 or 2: the ideal way to stop a thug unhurt |
| Invisibility | 33 | Stage 4 |
| Telekinesis at a distance (now only an attack) | 28 | Stage 3 |
| Autofire | 20 | Stage 4 |
| Desolidification | 16 | Stage 4 |
| Force Wall | 15 | Stage 3 |

143 heroes have no ranged attack. They are fine in a mugging, but it is one more
reason to fit encounters to the hero.

## Risks

- **Heroes differ too much.** The roster runs from 85 to 1,666 points. Starting
  with a recommended dozen, and scaling encounters, should help.
- **Speed.** A SPD 7 hero acts three times for each of a thug's actions. That is
  right for the genre, but the clocks have to be set by segments, not turns.
- **Too many choices.** The duel app shows every detail. The game should
  show a few good actions and keep the arithmetic a click away.

## Decisions

The assumptions below were accepted on 2026-12-29.

1. **From above, or from the side?** This plan assumes from above, as in Five
   Floors Down. From the side would show off flying and leaping, but crowds and
   buildings work less well.
2. **One night, or an endless campaign?** This plan assumes one night.
3. **Which heroes?** The whole roster, or a dozen to start with?
4. **Pulling punches:** free, as the rules allow for four-color games, or at the
   OCV penalty? Free seems right to start.

## Sources

Champions II (Revised), 1982; HERO System 5th Edition Revised. The rules in use stay 5th Edition,
as in the duel. The books stay out of this repository; here are only their
ideas, in our own words, and a few numbers.
