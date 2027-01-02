# Combat code review

_2026-12-21. Notes only: no code was changed. Reviewed at commit `507a084`,
leaving out `optimal.ts`, which was being changed at the time._

**Rules used:** HERO System 5th Edition, Revised (page numbers below). The
applet and its characters date from about 2000, before that edition, so some
differences may be 4th Edition rules rather than mistakes. The ones where that
seems likely are marked.

**How it was checked:** by reading the code against the rules, and by running a
separate copy of the engine through 1,496 seeded Random Action fights (up to
600 actions each) between heroes from both character files. "Confirmed" means
the behaviour was seen when running the engine; the rest is from reading.

## 1. Bugs, whatever the edition

**All four, and B5, fixed 2026-12-22** (tests in
`web/src/engine/combatFixes.test.ts`). The table describes the code before the fixes.

- B1: the fight is now a draw.
- B2: assigned levels are kept as a plan, so a player can still set them before a
  fight, but don't count towards OCV or DCV until the hero has acted.
- B3: the player's chosen attack stays available while it is in range and has
  charges. A rematch now also uses the current copy of it, not the last fight's.
  Still open: attacks that another one beats aren't *listed*, and the comparison
  still ignores knockback and charges.
- B4: comparing attacks no longer changes them.
- B5 (found while fixing the others): once a hero's fastest movement ran out of
  charges, no movement was offered at all, and the fight crashed if nothing else
  was possible. The next fastest is now used. This changed one golden fight, so
  the Java copy has the same patch.

| # | Problem | Where | Evidence |
|---|---|---|---|
| B1 | **Both heroes can "win".** If the attacker drops the opponent and also passes out from overspending END, the log announces both as winner, and the second one stands. It should be a draw. | `Combat.finished` | Confirmed: 4 of 1,496 fights |
| B2 | **Skill levels carry over into a rematch.** `reinitialize` doesn't clear the assigned levels, so a hero can start the next fight with OCV or DCV left from the last one. | `CombatHero.reinitialize` | Confirmed: after 1,015 of 1,496 fights |
| B3 | **A hand-picked attack can be silently replaced.** `findActions` drops attacks that another one matches or beats. If the player's chosen attack is dropped (when the distance changes, for example), the hero takes a random action instead. The comparison also ignores range, knockback and charges, so the dropped attack may not really be worse. | `selectAction`, `Attack.compareTo` | Confirmed: all 75 dropped attacks tried were replaced |
| B4 | **Wrong range penalty for a hand-picked attack made after a half move.** This is the `setDistance` / `equals` issue already in `PLAN.md`; it does affect play. Example: Human Torch at 34 hexes gets -1 instead of -5. | `Attack.equals`, `setDistance` | Confirmed: 6 of 11 cases tried |

## 2. Differences from the rules

### Clear, and small to fix

**R1-R4 fixed 2026-12-22** in the engine, `optimal.ts` and the Java copy (tests
in `web/src/engine/rules.test.ts`); 46 of the 106 golden fights changed, 3 of
them with a different winner. R5-R8 are still open. The table describes the code
before the fixes. One simplification remains in R4: levels switch off when the
hero unstuns, while the rule says at the end of the segment they were stunned in.

| # | Rule | What the engine does | Effect |
|---|---|---|---|
| R1 | A blow stuns only if its STUN **exceeds** CON (p. 410). | Stuns when STUN equals CON too. | Confirmed: 70 of 1,796 stuns |
| R2 | A half die does 1 BODY on a **4, 5 or 6** (p. 404). | Only on a 6. | Less BODY and knockback from every attack with a half die |
| R3 | A roll of 3 always hits (p. 372). | Only 18 is special. | Confirmed: 28 of 31,938 attack rolls |
| R4 | A stunned character's skill levels switch off (p. 410). | Levels from the last action come back once the hero unstuns. | Confirmed: 159 of 493 recoveries |
| R5 | STUN spent as END costs 1d6 per 2 END **or fraction** (p. 425). | An odd point costs only a half die. | Slightly cheap |
| R6 | Equal DEX: roll off each segment (p. 356). | The first hero always goes first. | Favours the left-hand hero |
| R7 | Penalties start at 5" (p. 373). The table lists "Adjacent", then 2-4", so adjacent appears to count as 1". | Adjacent counts as 0, so every range is one hex short. | No penalty at exactly 5"; the same slip at 9", 17", ... |
| R8 | Martial maneuvers cost no END of their own (p. 425); STR used with them still does. | Martial Dodge and similar cost 1 END. | Small. **Checked again 2026-12-23 and left as is for now.** The 1 END rule itself is right for ordinary maneuvers ("Block, Dodge, or firing a weapon", p. 425), and the engine now gives everyone an ordinary Dodge at that cost; but martial Dodges also cost 1, and should cost 0. Martial attacks are already right (they cost only the END for the STR used). A fix would change how martial maneuvers without damage get their END cost, with the same patch to the Java copy and new golden fights. |

### Need a decision (possibly 4th Edition or a deliberate choice)

| # | Rule | What the engine does |
|---|---|---|
| D1 | No OCV penalty found for a half move before attacking (p. 358 and the movement and combat pages searched). | -1 OCV. **Decided 2026-12-23: follow the rules.** The penalty is gone from the engine, `optimal.ts` and the Java copy. |
| D2 | Superheroic: 2 levels add +3 STUN to a normal attack or +1 BODY to a killing attack, up to the attack's normal maximum (p. 406). | 2 levels add a full damage class. That is the *heroic* rule (p. 405-406), without its cap of double the original damage. |
| D3 | Ordinary skill levels don't work with mental powers (p. 53). | They can add damage to an Ego Attack. They don't add to its hit chance. |
| D4 | END is 1 per 10 Active Points, minimum 1 (p. 102). Ego Attack and NND cost at least 10 points per die. | When the writeup gives no END, it assumes 5 points per die, so these cost about half what they should, and very small attacks can cost 0. |
| D5 | Half dice from STR only when it ends in 3, 4, 8 or 9 (p. 403). | STR ending in 2 or 7 adds a pip. None of the 367 heroes has such a STR. |

### Rules not modelled

- ~~**Taking a Recovery as an action**~~ (p. 424). Done 2027-01-01, in the engine
  and `optimal.ts`; not in the Java copy, as the original's strategies never
  choose it. Offered when STUN or END is below full: the whole phase, at half
  DCV until the next one, with any Force Field down and no getting up. It comes
  at the end of the segment, unless the hero takes damage first. Optimal and
  Learned Attack consider it only when too short of END for their next attack;
  allowed at any time, about half of Amazing Man vs. Antimony never ended.
  Biggest and Random Attack still exhaust themselves. On patrol, a Force Field
  stays up during a Recovery, which it shouldn't.
- ~~**Being prone.**~~ Done 2026-12-23, in the engine, `optimal.ts` and the Java
  copy. Knockback leaves its victim prone, and so does a roll of exactly 0
  (p. 418). "Target Falls" maneuvers and Throws do too if they hit; "You Fall"
  ones put the attacker down, hit or miss. A prone hero is at half DCV (p. 381)
  until their next phase, when getting up takes half of it (p. 382).
  Breakfall (95 heroes) prevents a fall from knockback, and its damage, at -1
  per 2" (p. 421), unless the blow stunned them; and it can save the half
  phase. Not modelled: Breakfall halving a Throw's damage, Acrobatics to keep
  one's feet when thrown (p. 400), attacking from the ground, and the "+v/5"
  damage of Throws and Slams. Optimal Attack doesn't foresee being knocked
  back, or what getting up costs the opponent.
- **Noticing the opponent, and surprise.** Stage 1 done 2026-12-23
  (`perception.ts`, `Combat.meet`; not in the Java copy, whose fights start
  side by side). Each hero rolls Perception (9 + INT/5), less what the other
  makes a Stealth roll by (p. 353). Just making it notices them 4" away,
  doubling per 2 points, up to 64": our own reading of the Range Modifier, as
  the rules give no encounter distances. The fight starts at the longer
  distance, and that hero gets one free action. The target is Surprised, at
  half DCV (p. 380), if attacked from beyond where they would notice. The
  double STUN for being Surprised out of combat is left out on purpose.
  In 3,600 random pairings, 41% opened with a surprise attack, mostly ranged;
  hand-to-hand heroes mostly spend the free action closing in. Heroes with a
  ranged attack beat those without 62% of the time, up from 56% side by side.
  Stage 2, also done 2026-12-23: bonuses to Perception for sight, hearing or
  both (21 heroes; the better of the two senses counts), telescopic senses
  (21), which extend the distance but can't mend a failed roll, and Danger
  Sense (11), whose roll, less what Stealth was made by, prevents surprise but
  not the free action. Left out: bonuses for smell, for a Detect, or only
  underwater or in darkness; Combat Sense and Lightning Reflexes.
  Stage 3: Invisibility and Darkness.
- **Falling from a height.**
- **Knockback modifiers**: 1d6 less if the target is flying (p. 419), and
  Knockback Resistance.
- ~~**Force Field gives no protection.**~~ Done 2026-12-23, for 25 heroes, in
  the engine and the Java copy. It is up whenever its END can be paid each
  phase, and drops while its owner is stunned (p. 410). Not counted: protection
  "Only vs" some attacks, and "+35/35" slots, which share a multipower with the
  hero's attacks. Optimal Attack doesn't foresee a field dropping.
- ~~**Growth is ignored.**~~ Done 2026-12-23, for 28 heroes, in the engine and
  the Java copy (p. 183). Heroes who can grow start at full size: STR, BODY,
  STUN, reach, less knockback, lower DCV (never below 0, p. 373), and the
  defenses and OCV levels some have per level. Growth that is always on adds
  STR, BODY and STUN only if the STR's cost shows the writeup left them out
  (Man Ape, Mandroid Armor, Crimson Dynamo). Simplified: heroes never shrink
  back, though Growth that isn't Persistent should turn off when they are
  stunned; Multipower limits are ignored, which favours Apocalypse; and the
  +2 on perception rolls has no use here.
- Armor Piercing, Penetrating, Autofire, area effect, Block, Haymaker.
- A knocked-out hero can wake up (pp. 411-412). Ending the fight there is a
  reasonable choice for a duel.

Also, 37 of the 1,496 fights had no winner after 600 actions. In several, both
heroes were at or near full STUN, which suggests neither could hurt the other.
A "stalemate" result would help auto mode.

### Checked and correct

Speed Chart; Post-Segment 12 Recovery; unstunning takes the whole phase and
restores DCV; half DCV when stunned; 18 always misses; killing attack STUN
multiplier; resistant defenses against killing attacks; at least 1 STUN per
BODY taken; Damage Reduction against NND and AVLD; knockback dice, including
the extra die for killing and martial attacks; knockback damage of 1d6 per 2".

## 3. Simplifications

**1, 2, 3, 5 and 7 done 2026-12-22**: 1,983 lines down to 1,801, at the same
speed, with 611,175 recorded actions across every strategy unchanged. 4 and 6
are still open; 6 has little to gain. The list describes the code before.

1. **Stop changing attacks in place.** `setDistance` and `setHalfMove` edit an
   attack's OCV, and `attack()` adds the damage levels and then takes them off
   again. Working out the range and half-move penalty when needed, and passing
   the damage class to `damage()`, removes this bookkeeping.
2. **Work out OCV, DCV and ECV when read** instead of storing them and calling
   `calculate...()` at the right moments. Clear the levels in one place, which
   fixes R4. One catch: the app picks each hero's next action as soon as
   the last one ends, so the levels *in use* must be kept apart from the levels
   *planned*. Today a hero stunned in between has DCV recalculated from the
   planned ones.
3. **Merge the repeats in `selectAction`.** Three branches each do the same
   knockdown coin-flip and random level assignment.
4. **Separate the ASCII frame from the fight logic.** Drawing it is mixed into
   `act`, `move` and `attack`. It could be built from the action steps the
   combat strip already uses, or dropped if the log no longer needs it.
5. **Shorten `powers.ts`.** Every class has hand-written `clone` and `copy...`
   methods, and `Attack` repeats most of `AttackPower`'s fields. An attack could
   refer to its power instead.
6. **Store damage in whole units** (for example sixths of a die), so the
   Java-style `f32` rounding isn't needed in combat.
7. **Small items:** `status()` and `isActive()` repeat the same tests;
   `TARGET_HEX` is unused; in `spendEndurance` the `spent < over` check can no
   longer matter now that END never stays below 0.

## 4. The golden tests

The golden fights require the port to match the Java original exactly. Fixing
a rule, or changing when dice are rolled, breaks that match. Two options:

- **Patch the Java copy too**, as was done for the Speed Chart. Fine for one-line
  fixes (R1, R2, R3).
- **Retire the Java comparison for fights** once the rules move on, and record
  the TypeScript engine's own fights as the reference. Keep the Java comparison
  for parsing.

Suggested: do the simplifications first, while the Java comparison can still
prove nothing changed. Then patch the small rule fixes into both. Switch only
when adding something larger, such as Recovery actions.

`optimal.ts` predicts what the engine does, so R5, R7, D1, D2 and D3
must be changed there at the same time.

## 5. Parsing code

Worth doing, as a separate and later task. A quick look at `powersParser.ts`
(847 lines) and a count over both character files found:

- **Good safety net:** all 367 parses are compared with the Java output, so a
  pure clean-up is low risk.
- **Clear repetition:** Energy Blast, Telekinesis, Hand Attack, Damage Reduction
  and charges each hand-code "find this as a whole word", and several functions
  hand-code "read the number before this point". Shared helpers or regular
  expressions would replace both. Errors are also used for ordinary "not this
  kind of power" results.
- **Dead code:** the "hardened" check in `parseDamageResistance` can never run.
- **Coverage matters more than tidiness:** 3,319 of 5,956 power lines aren't
  recognised. Many of those are skills, notes or non-combat powers, but they
  include Density Increase and some Armor, Damage
  Reduction and Damage Resistance lines.

Clean up first with the output unchanged, then add powers.

## Suggested order

1. ~~Let the Optimal Attack work finish and be committed.~~ Done.
2. ~~B1-B5 and simplifications 1, 2, 3, 5 and 7.~~ Done.
3. ~~Rule fixes R1-R4, in the engine, `optimal.ts` and the Java copy together.~~
   Done.
4. Decide D1-D5, then the remaining small rule fixes.
5. Parser clean-up, then other powers. (Force Field and Growth are done.) Next: extra STR
   and plain OCV levels.
6. ~~Recovery as an action.~~ Done.
7. ~~Being prone.~~ Done.
