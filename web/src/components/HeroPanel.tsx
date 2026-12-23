import type { Arena } from '../app/arena'
import { CombatStats } from './CombatStats'
import { HeroPicker } from './HeroPicker'
import { HeroSheet } from './HeroSheet'
import { Menu } from './Menu'

/** One combatant: the applet's HeroLister. */
export function HeroPanel({ arena, side }: { arena: Arena; side: number }) {
  const s = arena.sides[side]
  const items = [
    ...(s.hero ? [{ label: 'Edit writeup', run: () => arena.setView(side, 'edit') }] : []),
    { label: 'New hero', run: () => arena.newHero(side) },
  ]

  return (
    <section className={`panel side-${side}${s.hero ? '' : ' vacant'}`} aria-label={`Fighter ${side + 1}`}>
      <div className="panel-head">
        <HeroPicker groups={arena.groups()} roster={arena.roster} selected={s.source} onPick={(h) => arena.selectHero(side, h)} />
        <Menu label="More for this fighter" items={items} />
      </div>

      {s.hero && s.view !== 'edit' && (
        <div className="view-switch" role="group" aria-label="Show">
          <button aria-pressed={s.view === 'sheet'} onClick={() => arena.setView(side, 'sheet')}>Character sheet</button>
          <button aria-pressed={s.view === 'combat'} onClick={() => arena.setView(side, 'combat')}>Combat</button>
        </div>
      )}
      {s.hero && s.view === 'edit' && (
        <div className="view-head">
          <button onClick={() => arena.setView(side, 'sheet')}>‹ Back</button>
          <strong>Edit writeup</strong>
        </div>
      )}

      {!s.hero && <p className="empty">Choose a hero to fight on this side.</p>}
      {s.hero && s.view === 'combat' && <CombatStats arena={arena} side={side} />}
      {s.hero && s.view === 'sheet' && <HeroSheet hero={s.hero} />}
      {s.hero && s.view === 'edit' && (
        <div className="edit-view">
          <p className="hint">
            Sam Bell format. Edit and press <b>Apply</b> to update this hero, or <b>Save as new</b> to add a copy to the roster.
          </p>
          {s.editError && <p className="error" role="alert">{s.editError}</p>}
          <textarea
            spellCheck={false}
            value={s.editText}
            onChange={(e) => arena.setEditText(side, e.target.value)}
            aria-label="Character writeup"
          />
          <div className="edit-actions">
            <button className="primary" onClick={() => arena.applyEdit(side, false)}>Apply</button>
            <button onClick={() => arena.applyEdit(side, true)}>Save as new</button>
            <button onClick={() => arena.setEditText(side, s.hero?.text ?? '')}>Revert</button>
          </div>
        </div>
      )}
    </section>
  )
}
