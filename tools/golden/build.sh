#!/bin/sh
# Regenerates the golden reference output from the original Java applet.
# Copies CombatAppletSrc (left untouched) into golden-build/, applies the
# minimal patches listed below, compiles, and writes JSON fixtures to
# web/src/engine/__golden__/.
#
# Patches applied to the copy only:
#  1. Hero.SAMBELL etc. -> AllParsers.SAMBELL (the source was mid-refactor
#     and does not compile as shipped).
#  2. Math.random() -> Rng.next() (seeded, mirrored in rng.ts).
#  3. Integer.parseInt -> J11.parseInt (Java 1.1 rejected "+5").
#  4. CombatHero.actsOnPhase uses SpeedChart (the HERO System Speed Chart)
#     instead of the original 12/SPD arithmetic, matching the TypeScript fix.
#  5. CombatHero.findActions compares a new attack with every action in the
#     list, not all but the last (only the loop bound changes).
#  6. CombatHero.reinitialize doesn't add the STR strike twice when a
#     "1/2 END STR" power makes it one of the parsed powers.
#  7. "versus" is abbreviated "vs." in attack descriptions.
#  8. CombatHero.findActions replaces a move that has run out of charges with
#     the next fastest one, instead of offering no move.
#  9. Rules (5th Edition Revised): a blow stuns only if its STUN exceeds CON;
#     a half die does 1 BODY on 4-6; a roll of 3 always hits; skill levels
#     are off after unstunning.
# 10. Rules: a half move before an action costs no OCV (the original charged -1).
# 11. Rules: every character can Dodge (+3 DCV, 1 END), unless they have a
#     martial Dodge at least as good.
# 12. Force Field is recognised (ForceField.java): it protects while up, costs
#     its END each phase, and drops while its owner is stunned or can't pay.
# 13. Growth is recognised (Growth.java): heroes who can grow fight at full
#     size, with its STR, BODY, STUN, reach, knockback and DCV changes. DCV
#     can't go below 0.
# 14. Being prone: knockback, a knockback roll of exactly 0, and maneuvers that
#     say so leave their victim lying down, at half DCV until they get up,
#     which takes a half phase. Breakfall (Breakfall.java) can prevent the
#     fall and its damage, or save the half phase.
# 15. Random Attack and Biggest Attack close in when nothing is in reach,
#     instead of acting at random.
set -e
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BUILD="$ROOT/golden-build"
OUT="$ROOT/web/src/engine/__golden__"

rm -rf "$BUILD"
mkdir -p "$BUILD/src" "$BUILD/classes" "$OUT"
cp -r "$ROOT/CombatAppletSrc/hero" "$BUILD/src/"
find "$BUILD/src" -name '*.class' -delete
cp "$ROOT/tools/golden/Rng.java" "$ROOT/tools/golden/J11.java" "$BUILD/src/hero/"
cp "$ROOT/tools/golden/SpeedChart.java" "$ROOT/tools/golden/ForceField.java" "$ROOT/tools/golden/Growth.java" \
  "$ROOT/tools/golden/Breakfall.java" "$BUILD/src/hero/combat/"
cp "$ROOT/tools/golden/Golden.java" "$BUILD/src/"

cd "$BUILD/src"
sed -i -E 's/Hero\.(SAMBELL|DEEJAY|HEROCREATOR|HEROMAKER|HTMLHERO|NSDEEJAY)\b/AllParsers.\1/' hero/parser/*.java
find hero -name '*.java' ! -name 'Rng.java' ! -name 'J11.java' -exec \
  sed -i -e 's/Math\.random()/Rng.next()/g' -e 's/Integer\.parseInt(/J11.parseInt(/g' {} +
perl -0pi -e 's/for\(float f=12\.0f;.*?return false;/return SpeedChart.acts(SPD.value, phase);/s' hero/combat/CombatHero.java
grep -q 'SpeedChart.acts' hero/combat/CombatHero.java || { echo "actsOnPhase patch failed" >&2; exit 1; }
sed -i 's/for(int j=NUMBER_SPECIAL_ACTIONS; j<v.size()-1; ++j)/for(int j=NUMBER_SPECIAL_ACTIONS; j<v.size(); ++j)/' hero/combat/CombatHero.java
grep -q 'j<v.size(); ++j' hero/combat/CombatHero.java || { echo "findActions patch failed" >&2; exit 1; }
sed -i 's/!(p instanceof MovementPower))$/!(p instanceof MovementPower) \&\& p != strength)/' hero/combat/CombatHero.java
grep -q 'p != strength)' hero/combat/CombatHero.java || { echo "reinitialize patch failed" >&2; exit 1; }
# 7. "versus" is abbreviated "vs." in attack descriptions (the original wrote "v.s.")
sed -i 's/" v\.s\. "/" vs. "/' hero/combat/Attack.java
[ "$(grep -c '" vs\. "' hero/combat/Attack.java)" = 2 ] || { echo "vs. patch failed" >&2; exit 1; }
# 8. a move out of charges gives way to the next fastest
perl -0pi -e 's/(public Vector findActions\(\).*?Action a = \(Action\)actionsVector\.elementAt\(i\);)/$1\n          if(a instanceof Move && a.chargesLeft() == 0) { Move next = getMove(((Move)a).direction); if(next != null) a = next; }/s' hero/combat/CombatHero.java
grep -q 'Move next = getMove' hero/combat/CombatHero.java || { echo "out-of-charges move patch failed" >&2; exit 1; }
# 9. rule fixes
sed -i -e 's/if(damage\.STUN >= CON\.value)/if(damage.STUN > CON.value)/' \
  -e 's/if(roll <= toHit \&\& roll < 18)/if((roll <= toHit || roll == 3) \&\& roll < 18)/' hero/combat/CombatHero.java
perl -0pi -e 's/(stunned = false;\s*action = null;)(\s*calculateDCV)/$1 DCVLevels = DCVOnlyLevels = 0;$2/' hero/combat/CombatHero.java
perl -0pi -e 's/if\(die == 6\) BODY \+= 1;/if(die >= 4) BODY += 1;/' hero/combat/Damage.java
for p in 'damage.STUN > CON.value' 'roll == 3' 'DCVLevels = DCVOnlyLevels = 0'; do
  grep -qF "$p" hero/combat/CombatHero.java || { echo "rule patch failed: $p" >&2; exit 1; }
done
grep -qF 'die >= 4' hero/combat/Damage.java || { echo "rule patch failed: half die" >&2; exit 1; }
# 10. no OCV penalty for a half move
sed -i -e '/if(this\.halfMove != null) ++OCV;/d' -e '/if(halfMove != null) OCV --;/d' \
  -e 's/ + (halfMove != null ? 1 : 0)//' -e 's/ + (a\.halfMove != null ? 1 : 0)//' hero/combat/Action.java
if grep -qE 'OCV --|\+\+OCV|halfMove != null \? 1' hero/combat/Action.java; then echo "half move patch failed" >&2; exit 1; fi
# 11. everyone can Dodge
perl -0pi -e 's|(\n\s*// have to insert moves here)|\n    { boolean has = false;\n      for(int i=NUMBER_SPECIAL_ACTIONS; i<actionsVector.size(); ++i) { Action a = (Action)actionsVector.elementAt(i); if(!(a instanceof Attack) \&\& a.DCV >= 3) has = true; }\n      if(!has) { ActionPower d = new ActionPower(); d.name = "Dodge"; d.DCV = 3; d.enduranceCost = 1; actionsVector.addElement(d.getAction()); } }$1|' hero/combat/CombatHero.java
grep -q 'd.name = "Dodge"' hero/combat/CombatHero.java || { echo "dodge patch failed" >&2; exit 1; }

# 12. Force Field
sed -i 's|^\( *\)if(pp == null) pp = (ParsedPower) parseArmor(p);|&\n\1if(pp == null) pp = ForceField.parse(p);|' hero/combat/PowersParser.java
perl -0pi -e '
  s|if\(parsedPowers\.elementAt\(i\) instanceof DefensePower\)|if(parsedPowers.elementAt(i) instanceof ForceField \&\& !((ForceField)parsedPowers.elementAt(i)).up) continue;\n      $&|;
  s|(    )calculateDefenses\(\);\s*calculateRange\(\);|$1for(int i=0; i<parsedPowers.size(); ++i) if(parsedPowers.elementAt(i) instanceof ForceField) ((ForceField)parsedPowers.elementAt(i)).up = true;\n$&|;
  s|    findActions\(\);\n    selectAction\(actionChoice\);|    keepForceFieldUp();\n$&|;
  s|(        takeDamage\(kbDamage\);\n    \}\n)|$1    if(stunned) setForceField(false);\n|;
  s|(  /\*\* The hero is hit with some damage before defenses\. \*/)|  void setForceField(boolean up)
  {
    for(int i=0; i<parsedPowers.size(); ++i)
    {
      if(!(parsedPowers.elementAt(i) instanceof ForceField)) continue;
      ForceField f = (ForceField)parsedPowers.elementAt(i);
      if(f.up == up) continue;
      f.up = up;
      commentln(name + "\x27s " + f.name + (up ? " is back up." : " drops."));
    }
    calculateDefenses();
  }

  void keepForceFieldUp()
  {
    int cost = 0;
    for(int i=0; i<parsedPowers.size(); ++i)
      if(parsedPowers.elementAt(i) instanceof ForceField) cost += ((ForceField)parsedPowers.elementAt(i)).enduranceCost;
    boolean canPay = END.value >= cost;
    setForceField(canPay);
    if(canPay) spendEndurance(cost);
  }

$1|' hero/combat/CombatHero.java
grep -q 'ForceField.parse' hero/combat/PowersParser.java || { echo "force field parser patch failed" >&2; exit 1; }
for p in 'ForceField)parsedPowers.elementAt(i)).up) continue' '.up = true;' '    keepForceFieldUp();' 'if(stunned) setForceField(false)' 'void setForceField'; do
  grep -qF "$p" hero/combat/CombatHero.java || { echo "force field patch failed: $p" >&2; exit 1; }
done

# 13. Growth
perl -0pi -e '
  s|ParsedPower pp = \(ParsedPower\) parseMartialArt\(p, hero\.strength\);|ParsedPower pp = Growth.parse(p, hero.written);\n      if(pp == null) pp = (ParsedPower) parseMartialArt(p, hero.strength);|;
  s|(      if\(pp != null\)\{\n)(\s*// look for "name")|$1          if(hero.original != hero.written) Growth.applyStrength(pp, hero.strength, hero.STR.value);\n$2|;
' hero/combat/PowersParser.java
perl -0pi -e '
  s|if\(with\.equalsIgnoreCase\("Multipower"\)\)|if(with.equals("HTH")) return !(a instanceof AttackPower) \|\| ((AttackPower)a).range == 0;\n      $&|;
  s|(    case COMBAT:\n)(      return true;)|$1    case OCV:\n$2|;
  s|    case WEAPON:\n    case OCV:\n      throw|    case WEAPON:\n      throw|;
' hero/combat/SkillLevels.java
perl -0pi -e '
  s|  public int range;|$&\n  public boolean isReach = false;|;
  s|    if\(range <= 0 && !isMartial|    if(isReach) buf.append(", " + range + "\\" Reach");\n    else if(range <= 0 && !isMartial|;
' hero/combat/Attack.java
perl -0pi -e '
  s|    original = h;|    written = h;\n    original = Growth.grown(h);\n    growth = Growth.levels(h, false);|;
  s|  public CombatHero\(Hero h\)|  Hero written;\n  int growth;\n$&|;
  s|\n    \{ boolean has = false;|\n    Growth.giveReach(this);$&|;
  s|DCV = Math\.round\(DEX\.value / 3\.0f\);|DCV = Math.round(DEX.value / 3.0f) - Growth.sizePenalty(growth);|;
  s|    if\(stunned\) DCV = \(DCV \+ 1\) / 2;|    if(DCV < 0) DCV = 0;\n$&|;
  s/if\(attack\.range > 0( \|\| !useKnockdown)?\)/if(attack.range > 0 && !attack.isReach$1)/g;
  s|(public void takeDamage\(Damage damage\)\s*\{\n)|$1    damage.knockback = Math.max(0, damage.knockback - growth);\n|;
' hero/combat/CombatHero.java
while IFS='@' read -r file text count; do
  [ "$(grep -cF "$text" "hero/combat/$file")" = "$count" ] || { echo "growth patch failed: $text" >&2; exit 1; }
done <<'EOF'
PowersParser.java@Growth.parse(p, hero.written)@1
PowersParser.java@Growth.applyStrength@1
SkillLevels.java@with.equals("HTH")@1
SkillLevels.java@case OCV:@2
Attack.java@if(isReach)@1
CombatHero.java@Growth.grown(h)@1
CombatHero.java@Growth.giveReach(this)@1
CombatHero.java@Growth.sizePenalty(growth)@1
CombatHero.java@if(DCV < 0) DCV = 0;@1
CombatHero.java@!attack.isReach@2
CombatHero.java@damage.knockback - growth@1
EOF

# 14. Being prone, and Breakfall
perl -0pi -e '
  s|  public int knockback;|$&\n  public boolean knocksDown;\n  public void setKnockback(int rolled) { knockback = Math.max(0, rolled); knocksDown = rolled == 0; }|;
  s|    if\(knockback < 0\) knockback = 0;|    setKnockback(knockback);|;
' hero/combat/Damage.java
perl -0pi -e '
  s|  public int range;|$&\n  public boolean targetFalls, selfFalls;|;
  s|    if\(isStunOnly\) d\.BODY = d\.knockback = 0;.*?    return d;|    if(isStunOnly) d.BODY = 0;\n    if(isStunOnly \|\| noKnockback) d.setKnockback(-1);\n    else if(isMartial) d.setKnockback(d.knockback - Damage.dieRoll());\n    return d;|s;
  s|(buf\.append\(", No Knockback"\);)|$1\n    if(targetFalls) buf.append(", Target Falls");\n    if(selfFalls) buf.append(", You Fall");|;
  s|(&& enduranceCost <= a\.enduranceCost)\) return 1;|$1\n           && (targetFalls \|\| !a.targetFalls) && (!selfFalls \|\| a.selfFalls)) return 1;|;
  s|(&& enduranceCost >= a\.enduranceCost)\) return -1;|$1\n           && (!targetFalls \|\| a.targetFalls) && (selfFalls \|\| !a.selfFalls)) return -1;|;
  s|(&& noKnockback == a\.noKnockback)|$1 && targetFalls == a.targetFalls && selfFalls == a.selfFalls|;
' hero/combat/Attack.java
perl -0pi -e '
  s|    public int range;|$&\n    public boolean targetFalls, selfFalls;|;
  s|(        a\.range = range;)|$1\n        a.targetFalls = targetFalls;\n        a.selfFalls = selfFalls;|;
  s|(        range = p\.range;)|$1\n        targetFalls = p.targetFalls;\n        selfFalls = p.selfFalls;|;
' hero/combat/AttackPower.java
perl -0pi -e '
  s|(while\(tok\.hasMoreTokens\(\)\) rest\.append\(tok\.nextToken\(" \\t\\n"\) \+ . .\);)|$1\n      ma.targetFalls = p.text.matches("(?is).*(target falls\|both fall\|throw).*");\n      ma.selfFalls = p.text.matches("(?is).*(you fall\|both fall).*");|;
  s|(if\(pp == null\) pp = \(ParsedPower\) parseTelekinesis\(p\);)|$1\n      if(pp == null) pp = Breakfall.parse(p, hero);|;
' hero/combat/PowersParser.java
perl -0pi -e '
  s|  public CombatHero\(Hero h\)|  boolean prone, gotUp;\n$&|;
  s|(    stunned = false;\n)(    x = 0;)|$1    prone = gotUp = false;\n$2|;
  s|if\(stunned\) DCV = \(DCV \+ 1\) / 2;|if(stunned \|\| prone) DCV = (DCV + 1) / 2;|;
  s|return getMove\(direction, false\);|return getMove(direction, prone \|\| gotUp);|;
  s|return getMove\(direction, true\);|return prone \|\| gotUp ? null : getMove(direction, true);|;
  s|a instanceof Move && a\.chargesLeft\(\) == 0\)|a instanceof Move && (a.chargesLeft() == 0 \|\| prone \|\| gotUp))|;
  s|if\(halfMove != null && halfMove\.distance < distance\)|if(prone \|\| gotUp ? distance > 0 : halfMove != null && halfMove.distance < distance)|;
  s|else if\(at\.range \+ halfMove|else if(halfMove != null && at.range + halfMove|;
  s|    keepForceFieldUp\(\);\n|$&    if(prone) getUp();\n|;
  s|(      attack\(\(Attack\)action, target\);)|      { attack((Attack)action, target); if(((Attack)action).selfFalls) fall(); }|;
  s|(    payForUse\(action\);\n)(    commentln\(actionBuf)|$1    gotUp = false;\n$2|;
  s|(      target\.takeDamage\(damage\);\n)|$1      if(attack.targetFalls) target.fall();\n|;
  s|damage\.BODY = damage\.knockback = 0;|damage.BODY = 0; damage.setKnockback(-1);|;
  s|    damage\.knockback = Math\.max\(0, damage\.knockback - growth\);|    if(growth > 0 && (damage.knockback > 0 \|\| damage.knocksDown)) damage.setKnockback(damage.knockback - growth);|;
  s|    if\(damage\.knockback != 0\)\n    \{.*?        takeDamage\(kbDamage\);\n    \}\n|    if(damage.knocksDown && !prone)
    {
      commentln(name + " is knocked down.");
      if(!landsOnFeet(0)) fall();
    }
    if(damage.knockback != 0)
    {
      if(damage.direction != 0) { comment("The knockback"); move(damage.knockback, damage.direction); }
      else comment("The knockdown");
      commentln(".");
      if(!landsOnFeet(damage.knockback))
      {
        Damage kbDamage = new Damage(damage.knockback / 2);
        kbDamage.setKnockback(-1);
        comment("The landing does " + kbDamage + "; ");
        takeDamage(kbDamage);
        fall();
      }
    }
|s;
  s|  void setForceField\(boolean up\)|  /** 1 if a Breakfall roll succeeds, 0 if it fails, -1 without the skill. */
  int rollBreakfall(int penalty)
  {
    int best = 0;
    for(int i=0; i<parsedPowers.size(); ++i)
      if(parsedPowers.elementAt(i) instanceof Breakfall) best = Math.max(best, ((Breakfall)parsedPowers.elementAt(i)).roll);
    if(best == 0) return -1;
    int needs = best - penalty, roll = attackRoll();
    commentln(name + " needs " + needs + "- to breakfall; rolls " + roll + ".");
    return roll <= needs ? 1 : 0;
  }

  boolean landsOnFeet(int distance)
  {
    if(!status().equals("") \|\| rollBreakfall(distance / 2) != 1) return false;
    prone = false;
    calculateDCV();
    return true;
  }

  void fall()
  {
    if(prone) return;
    prone = true;
    calculateDCV();
    commentln(name + " is prone.");
  }

  void getUp()
  {
    gotUp = rollBreakfall(0) != 1;
    prone = false;
    calculateDCV();
    commentln(name + " gets up" + (gotUp ? ", taking a half phase" : "") + ".");
  }

$&|;
' hero/combat/CombatHero.java
while IFS='@' read -r file text count; do
  [ "$(grep -cF "$text" "hero/combat/$file")" = "$count" ] || { echo "prone patch failed: $text" >&2; exit 1; }
done <<'EOF'
Damage.java@setKnockback(@2
Attack.java@d.setKnockback(@2
Attack.java@targetFalls@5
AttackPower.java@targetFalls@3
PowersParser.java@ma.targetFalls@1
PowersParser.java@Breakfall.parse@1
CombatHero.java@prone = gotUp = false;@1
CombatHero.java@if(stunned || prone)@1
CombatHero.java@getMove(direction, prone || gotUp)@1
CombatHero.java@prone || gotUp ? null@1
CombatHero.java@a.chargesLeft() == 0 || prone || gotUp@1
CombatHero.java@prone || gotUp ? distance > 0@1
CombatHero.java@halfMove != null && at.range@1
CombatHero.java@if(prone) getUp();@1
CombatHero.java@.selfFalls) fall();@1
CombatHero.java@    gotUp = false;@1
CombatHero.java@if(attack.targetFalls) target.fall();@1
CombatHero.java@setKnockback(@3
CombatHero.java@The landing does@1
EOF

# 15. close in when no attack reaches
perl -0pi -e '
  s|(selectAction\(Action choice\)\s*\{\s*actionChoice = choice;)|$1\n      boolean closeIn = false;|;
  s|if\(action == null\) choice = RANDOM_ACTION;|if(action == null) { choice = RANDOM_ACTION; closeIn = true; }|;
  s|(- NUMBER_SPECIAL_ACTIONS\)\)\);)|$1\n          for(int i=0; closeIn && i<currentActionsVector.size(); ++i)\n              if(currentActionsVector.elementAt(i) instanceof Move && ((Move)currentActionsVector.elementAt(i)).direction == direction)\n                  action = (Action)currentActionsVector.elementAt(i);|;
' hero/combat/CombatHero.java
[ "$(grep -c closeIn hero/combat/CombatHero.java)" = 3 ] || { echo "close in patch failed" >&2; exit 1; }

javac -nowarn -encoding ISO-8859-1 -d "$BUILD/classes" \
  hero/*.java hero/combat/*.java hero/parser/*.java Golden.java 2>&1 | grep -v '^Note' || true

java -cp "$BUILD/classes" Golden "$OUT" \
  "$ROOT/CombatAppletSrc/characters.txt" "$ROOT/CombatAppletSrc/characters2.txt"
