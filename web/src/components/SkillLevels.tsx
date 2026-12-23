import type { Arena } from '../app/arena'

/** Splits the free skill levels between OCV, DCV and damage. */
export function SkillLevels({ arena, side }: { arena: Arena; side: number }) {
  const hero = arena.sides[side].hero!
  if (!arena.levelsEditable(side)) {
    if (arena.strategy(side) == null) return null // none to assign
    return <p className="hint">{arena.strategy(side)!.name} also assigns any skill levels.</p>
  }

  const levels = [hero.OCVLevels, hero.DCVLevels, hero.damageLevels]
  const unused = hero.freeLevels - levels[0] - levels[1] - levels[2]
  const change = (i: number, by: number) => {
    const next = levels.map((n, j) => (j === i ? n + by : n))
    arena.assignLevels(side, next[0], next[1], next[2])
  }
  const extra = [hero.OCVOnlyLevels, hero.DCVOnlyLevels, 0]

  return (
    <div className="levels" role="group" aria-label="Skill levels">
      <span className="field-label">Skill levels</span>
      {['OCV', 'DCV', 'Damage'].map((name, i) => (
        <span className="stepper" key={name}>
          {name}
          {/* aria-disabled, not disabled, so a button keeps the focus when it reaches its limit */}
          <button aria-label={`Lower ${name}`} aria-disabled={levels[i] === 0} onClick={() => levels[i] > 0 && change(i, -1)}>−</button>
          <output aria-label={`${name} levels`}>{levels[i]}</output>
          <button aria-label={`Raise ${name}`} aria-disabled={unused === 0} onClick={() => unused > 0 && change(i, 1)}>+</button>
          {extra[i] > 0 && <span className="muted" title={`Levels that only add to ${name}`}>+{extra[i]}</span>}
        </span>
      ))}
      <span className="muted">{unused} of {hero.freeLevels} unused</span>
    </div>
  )
}
