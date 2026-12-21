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
set -e
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BUILD="$ROOT/golden-build"
OUT="$ROOT/web/src/engine/__golden__"

rm -rf "$BUILD"
mkdir -p "$BUILD/src" "$BUILD/classes" "$OUT"
cp -r "$ROOT/CombatAppletSrc/hero" "$BUILD/src/"
find "$BUILD/src" -name '*.class' -delete
cp "$ROOT/tools/golden/Rng.java" "$ROOT/tools/golden/J11.java" "$BUILD/src/hero/"
cp "$ROOT/tools/golden/Golden.java" "$BUILD/src/"

cd "$BUILD/src"
sed -i -E 's/Hero\.(SAMBELL|DEEJAY|HEROCREATOR|HEROMAKER|HTMLHERO|NSDEEJAY)\b/AllParsers.\1/' hero/parser/*.java
find hero -name '*.java' ! -name 'Rng.java' ! -name 'J11.java' -exec \
  sed -i -e 's/Math\.random()/Rng.next()/g' -e 's/Integer\.parseInt(/J11.parseInt(/g' {} +

javac -nowarn -encoding ISO-8859-1 -d "$BUILD/classes" \
  hero/*.java hero/combat/*.java hero/parser/*.java Golden.java 2>&1 | grep -v '^Note' || true

java -cp "$BUILD/classes" Golden "$OUT" \
  "$ROOT/CombatAppletSrc/characters.txt" "$ROOT/CombatAppletSrc/characters2.txt"
