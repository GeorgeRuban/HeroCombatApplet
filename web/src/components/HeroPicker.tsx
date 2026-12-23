import { useEffect, useId, useRef, useState } from 'react'
import type { Hero } from '../engine/hero'

/** Picks a hero from the whole roster: a button showing the current one, which
 * opens a list grouped by team, with a search box for hero or team names. */
export function HeroPicker({ groups, roster, selected, onPick }: {
  groups: string[]
  roster: Hero[]
  selected: Hero | null
  onPick: (hero: Hero) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const activeRow = useRef<HTMLLIElement>(null)
  const id = useId()

  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const matching = (q: string[]) => groups.flatMap((g) => roster.filter((h) => {
    const text = `${h.name} ${g}`.toLowerCase()
    return h.group === g && q.every((w) => text.includes(w))
  }))
  const heroes = open ? matching(words) : []

  const show = () => {
    setQuery('')
    setActive(Math.max(0, selected ? matching([]).indexOf(selected) : 0))
    setOpen(true)
  }
  const close = () => {
    setOpen(false)
    button.current?.focus()
  }
  const pick = (h: Hero) => {
    onPick(h)
    close()
  }

  useEffect(() => {
    activeRow.current?.scrollIntoView({ block: 'nearest' })
  }, [active, open, query])

  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  return (
    <div className="hero-picker" ref={root} onBlur={(e) => {
      if (e.relatedTarget && !root.current?.contains(e.relatedTarget)) setOpen(false)
    }}>
      <button ref={button} className="hero-button" aria-haspopup="listbox" aria-expanded={open}
        onClick={() => (open ? setOpen(false) : show())}>
        {selected
          ? <span><strong>{selected.name}</strong> <span className="muted">{selected.group}, {selected.cost} points</span></span>
          : <strong>Choose a hero</strong>}
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="hero-popup">
          <input
            autoFocus
            type="text"
            role="combobox"
            placeholder="Search heroes or teams"
            aria-label="Search heroes or teams"
            aria-expanded="true"
            aria-controls={`${id}-list`}
            aria-activedescendant={heroes.length > 0 ? `${id}-${active}` : undefined}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActive(0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') setActive(Math.min(active + 1, heroes.length - 1))
              else if (e.key === 'ArrowUp') setActive(Math.max(active - 1, 0))
              else if (e.key === 'Enter' && heroes[active]) pick(heroes[active])
              else if (e.key === 'Escape') close()
              else return
              e.preventDefault()
            }}
          />
          <ul role="listbox" id={`${id}-list`} aria-label="Heroes">
            {heroes.map((h, i) => [
              h.group !== heroes[i - 1]?.group && <li key={`g${i}`} role="presentation" className="hero-group">{h.group}</li>,
              <li
                key={i}
                id={`${id}-${i}`}
                role="option"
                aria-selected={h === selected}
                data-active={i === active}
                ref={i === active ? activeRow : undefined}
                onClick={() => pick(h)}
              >
                <span>{h.name}</span><span className="hero-cost">{h.cost}</span>
              </li>,
            ])}
            {heroes.length === 0 && <li role="presentation" className="hero-group">No hero or team matches.</li>}
          </ul>
        </div>
      )}
    </div>
  )
}
