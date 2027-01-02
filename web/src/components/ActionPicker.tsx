import type { Arena } from '../app/arena'
import { type Action, Attack, Move, RECOVER, TARGET_ECV, diceString } from '../engine/combat/actions'
import {
  BIGGEST_ATTACK, LEARNED_ATTACK, OPTIMAL_ATTACK, RANDOM_ACTION, RANDOM_ATTACK, SPECIAL_ACTIONS,
} from '../engine/combat/combatHero'
import {
  type Defense, ENERGY_DEFENSE, FLASH_DEFENSE, MENTAL_DEFENSE, NO_NORMAL_DEFENSE, PHYSICAL_DEFENSE, POWER_DEFENSE,
  RESISTANT_ENERGY_DEFENSE, RESISTANT_PHYSICAL_DEFENSE, defenseName,
} from '../engine/combat/defense'

const DEFENSE_SHORT: Record<Defense, string> = {
  [PHYSICAL_DEFENSE]: 'PD',
  [ENERGY_DEFENSE]: 'ED',
  [MENTAL_DEFENSE]: 'Mental',
  [FLASH_DEFENSE]: 'Flash',
  [POWER_DEFENSE]: 'Power',
  [NO_NORMAL_DEFENSE]: 'NND',
  [RESISTANT_PHYSICAL_DEFENSE]: 'rPD',
  [RESISTANT_ENERGY_DEFENSE]: 'rED',
}

/** How the computer can play a hero, from the most thought to the least. */
const STRATEGIES = [
  { action: LEARNED_ATTACK, does: 'Works out the best action from what the hero has learned about the opponent' },
  { action: OPTIMAL_ATTACK, does: 'Works out the best action, knowing all about the opponent' },
  { action: BIGGEST_ATTACK, does: 'Always the attack with the most dice' },
  { action: RANDOM_ATTACK, does: 'Any attack in reach, at random' },
  { action: RANDOM_ACTION, does: 'Any action but Recover, at random' },
]

const signed = (n: number) => (n >= 0 ? `+${n}` : String(n))
const plain = (a: Action) => a.toString().replace(/\t/g, ' ')

/** Attacks first, then the likes of Dodge, then moves. */
const kind = (a: Action) => (a instanceof Attack ? 0 : a instanceof Move ? 2 : 1)

function moveName(m: Move, facing: number): string {
  const where = facing === 0 ? (m.direction > 0 ? 'right' : 'left') : m.direction === facing ? 'closer' : 'away'
  return `${m.name} ${m.distance}" ${where}`
}

function notes(a: Action): string {
  const list: string[] = []
  if (a === RECOVER) list.push('whole phase, at half DCV; spoiled by damage')
  if (a.halfMove) list.push(`after a ${a.halfMove.distance}" ${a.halfMove.name}`)
  if (a instanceof Attack) {
    if (a.defense <= ENERGY_DEFENSE && a.isStunOnly) list.push('STUN only')
    if (a.defense > ENERGY_DEFENSE && !a.isStunOnly && !a.isKilling) list.push('does BODY')
    if (a.noKnockback) list.push('no knockback')
    if (a.targetFalls) list.push(a.selfFalls ? 'both fall' : 'target falls')
    else if (a.selfFalls) list.push('you fall')
  }
  return list.join(', ')
}

function cost(a: Action): string {
  const END = a.enduranceCost + (a.halfMove?.enduranceCost ?? 0)
  const charges = a.chargesLeft()
  if (charges < 0) return String(END)
  return `${charges} charge${charges === 1 ? '' : 's'}${END > 0 ? `, ${END}` : ''}`
}

/** A roll of 3 always hits and 18 always misses, so never 0% or 100%. */
const percent = (chance: number) => `${Math.max(1, Math.min(99, Math.round(chance * 100)))}%`

/** Whole STUN; BODY to a tenth, as the average is often below 1. */
const damage = (STUN: number, BODY: number) => `${Math.round(STUN)}/${Number(BODY.toFixed(1))}`

/** Who chooses the hero's next action, and the actions possible now. */
export function ActionPicker({ arena, side }: { arena: Arena; side: number }) {
  const s = arena.sides[side]
  const hero = s.hero!
  const actions = arena.currentActions(side)
  const strategy = arena.strategy(side)
  const opponent = arena.sides[1 - side].hero
  const showOdds = opponent != null && arena.showOdds
  const levelsUsed = strategy ? 'before any free skill levels' : 'with the skill levels chosen below'
  const rows = actions
    .map((action, index) => ({ action, index }))
    .slice(SPECIAL_ACTIONS.length)
    .sort((a, b) => kind(a.action) - kind(b.action))

  return (
    <>
      <div className="deciders" role="group" aria-label="Who plays this hero?">
        <span className="field-label">Played by</span>
        <button aria-pressed={strategy == null} onClick={() => arena.takeOver(side)}>You</button>
        <button aria-pressed={strategy != null} onClick={() => arena.playComputer(side)}>Computer</button>
        {strategy != null && (
          <select aria-label="How the computer plays" value={strategy.name}
            onChange={(e) => arena.chooseStrategy(side, SPECIAL_ACTIONS.findIndex((a) => a.name === e.target.value))}>
            {STRATEGIES.map(({ action }) => <option key={action.name}>{action.name}</option>)}
          </select>
        )}
      </div>
      <p className="hint" aria-live="polite">
        {strategy != null
          ? `${STRATEGIES.find((x) => x.action === strategy)!.does}. Click any action to play the hero yourself.`
          : s.strategyIndex < 0
            ? `${hero.actionChoice.name} isn’t possible right now: pick another, or a random action is used.`
            : 'Used every phase until you pick another.'}
      </p>
      {opponent && (
        <label className="check">
          <input type="checkbox" checked={arena.showOdds} onChange={() => arena.toggleOdds()} />
          Show odds against {opponent.name}
        </label>
      )}
      <div className="actions">
        <table>
          <thead>
            <tr>
              <th>Action</th>
              <th className="wide-only">Damage</th>
              <th className="wide-only"><abbr title="Added to OCV and DCV, including any range or half-move penalty">OCV/DCV</abbr></th>
              <th>END</th>
              {showOdds && <>
                <th><abbr title={`Chance to hit, ${levelsUsed}`}>To hit</abbr></th>
                <th>
                  <abbr title={`Average damage when it hits, after defenses, ${levelsUsed}. Knockback not included.`}>
                    STUN/BODY
                  </abbr>
                </th>
              </>}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ action: a, index }) => {
              const odds = showOdds && a instanceof Attack ? arena.odds(side, a) : null
              const note = notes(a)
              const dice = a instanceof Attack ? diceString(a.damageClass, a.isKilling) : ''
              const CV = a.OCV !== 0 || a.DCV !== 0 ? `${signed(a.OCV)}/${signed(a.DCV)}` : ''
              const defense = a instanceof Attack ? DEFENSE_SHORT[a.defense] : ''
              const name = a instanceof Move ? moveName(a, hero.direction) : a.name
              return (
                <tr key={index} data-on={index === s.strategyIndex} title={plain(a)}
                  onClick={() => arena.chooseStrategy(side, index)}>
                  <td>
                    <button aria-pressed={index === s.strategyIndex}>{name}</button>
                    <span className="note phone-only">{[`${dice} ${defense}`.trim(), CV].filter(Boolean).join(', ')}</span>
                    {note && <span className="note">{note}</span>}
                  </td>
                  <td className="wide-only">
                    {a instanceof Attack && <>{dice} <abbr title={defenseName(a.defense)}>{defense}</abbr></>}
                  </td>
                  <td className="wide-only">
                    {a instanceof Attack && a.target === TARGET_ECV
                      ? <abbr title="Uses ECV instead of OCV and DCV">ECV</abbr>
                      : CV}
                  </td>
                  <td>{cost(a)}</td>
                  {showOdds && <>
                    <td>{odds && percent(odds.hit)}</td>
                    <td>{odds && damage(odds.STUN, odds.BODY)}</td>
                  </>}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}
