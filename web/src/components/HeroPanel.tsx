import type { Arena, Tab } from '../app/arena'
import { CombatStats } from './CombatStats'
import { HeroPicker } from './HeroPicker'
import { HeroSheet } from './HeroSheet'

const TABS: { id: Tab; label: string }[] = [
  { id: 'select', label: 'Character' },
  { id: 'combat', label: 'Combat' },
  { id: 'edit', label: 'Edit' },
]

/** One combatant: the applet's HeroLister. */
export function HeroPanel({ arena, side }: { arena: Arena; side: number }) {
  const s = arena.sides[side]

  return (
    <section className={`panel side-${side}`} aria-label={`Combatant ${side + 1}`}>
      <HeroPicker groups={arena.groups()} roster={arena.roster} selected={s.source} onPick={(h) => arena.selectHero(side, h)} />

      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={s.tab === t.id}
            disabled={t.id !== 'select' && !s.hero}
            onClick={() => arena.setTab(side, t.id)}
          >
            {t.label}
          </button>
        ))}
        <button className="tab-action" onClick={() => arena.newHero(side)}>New Hero</button>
      </div>

      {s.tab === 'select' && (
        s.hero ? <HeroSheet hero={s.hero} /> : <p className="empty">Choose a hero to see their character sheet.</p>
      )}

      {s.tab === 'combat' && s.hero && <CombatStats arena={arena} side={side} />}

      {s.tab === 'edit' && (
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
            <button className="primary" onClick={() => arena.applyEdit(side, false) && arena.setTab(side, 'select')}>Apply</button>
            <button onClick={() => arena.applyEdit(side, true) && arena.setTab(side, 'select')}>Save as new</button>
            <button onClick={() => arena.setEditText(side, s.hero?.text ?? '')}>Revert</button>
          </div>
        </div>
      )}
    </section>
  )
}
