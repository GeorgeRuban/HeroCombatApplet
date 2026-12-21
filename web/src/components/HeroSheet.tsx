import type { CombatHero } from '../engine/combat/combatHero'
import type { ParsedPower } from '../engine/combat/powers'
import type { Power } from '../engine/hero'

/** Pairs each written power with what the combat engine understood of it. */
function understood(hero: CombatHero): (ParsedPower | null)[] {
  const unused = [...hero.parsedPowers]
  return hero.original.powers.map((p: Power) => {
    const i = unused.findIndex((pp) => pp.text === p.text && pp.cost === p.cost)
    return i < 0 ? null : unused.splice(i, 1)[0]
  })
}

/** The "Select Hero" view: the parsed writeup. */
export function HeroSheet({ hero }: { hero: CombatHero }) {
  const h = hero.original
  const parsed = understood(hero)
  return (
    <div className="sheet">
      <header className="sheet-head">
        <h3>{h.name}</h3>
        <div className="muted">
          {h.secretId && <span>{h.secretId} · </span>}
          {h.group}
          {h.player && <span> · writeup by {h.player}</span>}
        </div>
      </header>

      <table className="chars">
        <tbody>
          {[0, 1].map((row) => (
            <tr key={row}>
              {h.characteristics.slice(row * 7, row * 7 + 7).map((c) => (
                <td key={c.name} title={`${c.fullName}: ${c.cost} points`}>
                  <span className="char-value">{c.value === c.boughtValue ? c.value : `${c.boughtValue}/${c.value}`}</span>
                  <span className="char-name">{c.name}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <h4>
        Powers &amp; skills <span className="muted">({h.powersCost} pts; characteristics {h.characteristicsCost})</span>
      </h4>
      <ul className="powers">
        {h.powers.map((p, i) => {
          const pp = parsed[i]
          return (
            <li key={i} className={pp ? 'parsed' : 'unparsed'}>
              <span className="cost">{p.cost}{p.multipowerSlot}</span>
              <span>
                {pp && <span className="parsed-form" title="As the combat engine understands it">{pp.shortForm()}</span>}
                <span className="original">{p.text}</span>
              </span>
            </li>
          )
        })}
      </ul>

      {h.disadvantages.length > 0 && (
        <>
          <h4>Disadvantages <span className="muted">({h.disadvantagesCost} pts)</span></h4>
          <ul className="powers">
            {h.disadvantages.map((d, i) => (
              <li key={i}><span className="cost">{d.cost}</span><span className="original">{d.text}</span></li>
            ))}
          </ul>
        </>
      )}

      {h.notes && (<><h4>Notes</h4><p className="notes">{h.notes}</p></>)}
      {h.errors && (
        <>
          <h4>Cost discrepancies</h4>
          <p className="notes warn" title="Writeup costs that disagree with the rules as this program computes them">{h.errors}</p>
        </>
      )}
      {h.copyright && <p className="copyright">{h.copyright.replace(/=+/g, '').trim()}</p>}
    </div>
  )
}
