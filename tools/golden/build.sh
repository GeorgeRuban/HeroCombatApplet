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
set -e
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BUILD="$ROOT/golden-build"
OUT="$ROOT/web/src/engine/__golden__"

rm -rf "$BUILD"
mkdir -p "$BUILD/src" "$BUILD/classes" "$OUT"
cp -r "$ROOT/CombatAppletSrc/hero" "$BUILD/src/"
find "$BUILD/src" -name '*.class' -delete
cp "$ROOT/tools/golden/Rng.java" "$ROOT/tools/golden/J11.java" "$BUILD/src/hero/"
cp "$ROOT/tools/golden/SpeedChart.java" "$ROOT/tools/golden/ForceField.java" "$ROOT/tools/golden/Growth.java" "$BUILD/src/hero/combat/"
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

javac -nowarn -encoding ISO-8859-1 -d "$BUILD/classes" \
  hero/*.java hero/combat/*.java hero/parser/*.java Golden.java 2>&1 | grep -v '^Note' || true

java -cp "$BUILD/classes" Golden "$OUT" \
  "$ROOT/CombatAppletSrc/characters.txt" "$ROOT/CombatAppletSrc/characters2.txt"
