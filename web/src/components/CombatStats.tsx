import { isDown } from '../engine/combat/narration'
import type { Arena } from '../app/arena'
import { ActionPicker } from './ActionPicker'
import { SkillLevels } from './SkillLevels'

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

/** A fighter's current condition, next action and skill levels. */
export function CombatStats({ arena, side }: { arena: Arena; side: number }) {
  const hero = arena.sides[side].hero!
  const o = hero.original
  const status = hero.status()

  return (
    <div className="combat-stats">
      <div className="meters">
        <Meter label="STUN" value={hero.STUN.value} max={o.STUN.value} />
        <Meter label="BODY" value={hero.BODY.value} max={o.BODY.value} />
        <Meter label="END" value={hero.END.value} max={o.END.value} />
      </div>
      <div className="cvs">
        {status && <span className={`status status-${status}`}>{status}</span>}
        {hero.prone && !isDown(status) && <span className="status" title="Half DCV until they get up">prone</span>}
        {hero.recovering && !isDown(status) && <span className="status" title="Half DCV until their next phase">recovering</span>}
        {hero.noticesWithin < Infinity && <span className="status" title={hero.noticesWithin < 0
          ? "Hasn't noticed the opponent: half DCV against a surprise attack"
          : `Hasn't noticed the opponent: half DCV if attacked from more than ${hero.noticesWithin}" away`}>unaware</span>}
        <span>OCV <b>{hero.OCV}</b></span>
        <span>DCV <b>{hero.DCV}</b></span>
        <span>ECV <b>{hero.ECV}</b></span>
        <span>SPD <b>{hero.SPD.value}</b></span>
        <span>DEX <b>{hero.DEX.value}</b></span>
        <span className="muted">hex {hero.x}</span>
      </div>

      <ActionPicker arena={arena} side={side} />
      <SkillLevels arena={arena} side={side} />

      <label className="check">
        <input type="checkbox" checked={hero.useKnockdown} onChange={(e) => arena.setKnockdown(side, e.target.checked)} />
        Knockdown (hand-to-hand knockback goes straight down)
      </label>
    </div>
  )
}
