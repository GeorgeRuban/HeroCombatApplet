import { type ActionEvent, type ActionStep, isDown } from '../engine/combat/narration'

type Kind = ActionStep['kind']
/** The step types whose kind can be K (moves and knockback share one). */
type Step<K extends Kind, S = ActionStep> = S extends { kind: Kind } ? (K extends S['kind'] ? S : never) : never

function amount({ STUN, BODY }: { STUN: number; BODY: number }): string {
  const parts = [STUN > 0 && `${STUN} STUN`, BODY > 0 && `${BODY} BODY`].filter(Boolean)
  return parts.join(', ') || 'no damage'
}

const distance = (s: { from: number; to: number }) => `${Math.abs(s.to - s.from)}"`

/** One hero's action in the log: a line for what they did, then one for the
 * damage if they hit, and one if they ran out of END. */
export function ActionSummary({ event }: { event: ActionEvent }) {
  const { actor, action, steps, END, charges } = event
  if (!action) return <p className="log-text">{actor} recovers from being stunned.</p>

  const all = <K extends Kind>(kind: K) => steps.filter((s): s is Step<K> & ActionStep => s.kind === kind)
  const [move] = all('move')
  const [attack] = all('attack')
  const hits = all('hit')
  const blow = hits.find((h) => h.cause === 'attack')
  const landing = hits.find((h) => h.cause === 'knockback')
  const [thrown] = all('knockback')
  const strain = hits.filter((h) => h.cause === 'END')

  /** "; unconscious at STUN -28", if this action put them out of the fight. */
  const downed = (who: string) => {
    const now = event.end.find((p) => p.name === who)
    if (!now || !isDown(now.status)) return ''
    return `; ${now.status} at ${now.status === 'unconscious' ? `STUN ${now.STUN}` : `BODY ${now.BODY}`}`
  }

  const { OCV, DCV, damage } = action.levels
  const levels = [OCV > 0 && `+${OCV} OCV`, DCV > 0 && `+${DCV} DCV`, damage > 0 && `+${damage} damage`].filter(Boolean)
  const details = [
    action.dice,
    levels.length > 0 && `levels ${levels.join(' ')}`,
    END.spent > 0 && `${END.spent} END`,
    charges != null && `${charges} charge${charges === 1 ? '' : 's'} left`,
  ].filter(Boolean).join(', ')

  return (
    <>
      <p className="log-text">
        {actor}
        {action.isMove && move
          ? ` uses ${action.name}, ${distance(move)} to hex ${move.to}`
          : `${move ? ` half-moves ${distance(move)} to hex ${move.to} and` : ''} uses ${action.name}`}
        {details && <span className="muted"> ({details})</span>}
        {attack ? `: needs ${attack.needs}-, rolls ${attack.roll}, ${attack.hit ? 'hits!' : 'misses.'}` : '.'}
      </p>
      {blow && (
        <p className="log-text log-damage">
          {blow.who} takes {amount(blow)}
          {attack?.rolled && <span className="muted"> (rolled {amount(attack.rolled)})</span>}
          {blow.stuns && ' and is stunned'}
          {landing && <>
            ; knocked {thrown ? `back ${distance(thrown)} to hex ${thrown.to}` : 'down'}
            {landing.STUN > 0 && ` for ${amount(landing)}`}
            {landing.stuns && !blow.stuns && ', and is stunned'}
          </>}
          {(blow.dropsField || landing?.dropsField) && '; Force Field drops'}
          {downed(blow.who)}
          .
        </p>
      )}
      {(END.exhausted || END.over > 0) && (
        <p className="log-text log-damage">
          {actor} {END.over > 0
            ? `overspends ${END.over} END and takes ${amount({ STUN: strain.reduce((n, h) => n + h.STUN, 0), BODY: 0 })}`
            : 'has no END left'}
          {strain.some((h) => h.stuns) && ', and is stunned'}
          {strain.length > 0 && downed(actor)}
          .
        </p>
      )}
    </>
  )
}
