import { useState } from 'react'
import type { Arena } from '../app/arena'
import { NUMBER_SPECIAL_ACTIONS } from '../engine/combat/combatHero'

function Meter({ label, value, max }: { label: string; value: number; max: number }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0
  return (
    <div className="meter">
      <span className="meter-label">{label}</span>
      <span className="meter-track"><span className="meter-fill" style={{ width: `${pct}%` }} data-low={pct < 34} /></span>
      <span className="meter-value">{value}/{max}</span>
    </div>
  )
}

function LevelInput({ value, disabled, onCommit }: { value: number; disabled: boolean; onCommit: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input
      type="number"
      min={0}
      className="level-input"
      value={draft ?? String(value)}
      disabled={disabled}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null) onCommit(Number(draft))
        setDraft(null)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
      }}
    />
  )
}

/** The "Combat Stats" view: current condition, tactics and skill levels. */
export function CombatStats({ arena, side }: { arena: Arena; side: number }) {
  const s = arena.sides[side]
  const hero = s.hero!
  const o = hero.original
  const actions = arena.currentActions(side)
  const editable = arena.levelsEditable(side)
  const status = hero.status()

  const commit = (ocv: number, dcv: number, dmg: number) => arena.assignLevels(side, ocv, dcv, dmg)

  return (
    <div className="combat-stats">
      <div className="condition">
        <div className="condition-head">
          <strong>{hero.name}</strong>
          {status && <span className={`status status-${status}`}>{status}</span>}
          <span className="muted">hex {hero.x}</span>
        </div>
        <Meter label="STUN" value={hero.STUN.value} max={o.STUN.value} />
        <Meter label="BODY" value={hero.BODY.value} max={o.BODY.value} />
        <Meter label="END" value={hero.END.value} max={o.END.value} />
        <div className="cvs">
          <span>OCV <b>{hero.OCV}</b></span>
          <span>DCV <b>{hero.DCV}</b></span>
          <span>ECV <b>{hero.ECV}</b></span>
          <span>SPD <b>{hero.SPD.value}</b></span>
          <span>DEX <b>{hero.DEX.value}</b></span>
        </div>
        <ul className="parsed-list">
          {hero.parsedPowers.map((p, i) => <li key={i}>{p.shortForm()}</li>)}
        </ul>
      </div>

      <div className="tactics">
        <label className="field-label" htmlFor={`strategy-${side}`}>Next action</label>
        <select
          id={`strategy-${side}`}
          className="strategy"
          size={Math.min(10, Math.max(4, actions.length))}
          value={s.strategyIndex}
          onChange={(e) => arena.chooseStrategy(side, Number(e.target.value))}
        >
          {actions.map((a, i) => (
            <option key={i} value={i} className={i < NUMBER_SPECIAL_ACTIONS ? 'special' : ''} title={a.toString().replace(/\t/g, ' ')}>
              {a.toString().replace(/\t/g, ' ')}
            </option>
          ))}
        </select>

        <label className="check">
          <input type="checkbox" checked={hero.useKnockdown} onChange={(e) => arena.setKnockdown(side, e.target.checked)} />
          Knockdown (hand-to-hand knockback goes straight down)
        </label>

        <fieldset className="levels" disabled={!editable}>
          <legend>
            Skill levels <span className="muted">({hero.freeLevels} free)</span>
          </legend>
          <label>OCV <LevelInput value={hero.OCVLevels} disabled={!editable} onCommit={(n) => commit(n, hero.DCVLevels, hero.damageLevels)} />
            {hero.OCVOnlyLevels > 0 && <span className="muted"> +{hero.OCVOnlyLevels}</span>}</label>
          <label>DCV <LevelInput value={hero.DCVLevels} disabled={!editable} onCommit={(n) => commit(hero.OCVLevels, n, hero.damageLevels)} />
            {hero.DCVOnlyLevels > 0 && <span className="muted"> +{hero.DCVOnlyLevels}</span>}</label>
          <label>Damage <LevelInput value={hero.damageLevels} disabled={!editable} onCommit={(n) => commit(hero.OCVLevels, hero.DCVLevels, n)} /></label>
          {!editable && hero.freeLevels > 0 && <p className="hint">Pick a specific action to assign levels yourself.</p>}
        </fieldset>
      </div>
    </div>
  )
}
