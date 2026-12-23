import { useRef, useState } from 'react'
import { useDismiss } from './dismiss'

/** A "⋯" button that opens a short list of commands. */
export function Menu({ label, items }: { label: string; items: { label: string; run: () => void }[] }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  useDismiss(root, open, () => setOpen(false))

  return (
    <div className="menu" ref={root}
      onBlur={(e) => {
        if (e.relatedTarget && !root.current?.contains(e.relatedTarget)) setOpen(false)
      }}
      onKeyDown={(e) => {
        if (!open) return
        if (e.key === 'Escape') {
          setOpen(false)
          button.current?.focus()
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault()
          const all = [...root.current!.querySelectorAll<HTMLElement>('[role=menuitem]')]
          const at = all.indexOf(document.activeElement as HTMLElement)
          const step = e.key === 'ArrowDown' ? 1 : -1
          all[at < 0 ? (step > 0 ? 0 : all.length - 1) : (at + step + all.length) % all.length].focus()
        }
      }}>
      <button ref={button} className="menu-button" aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open}
        onClick={() => setOpen(!open)}>⋯</button>
      {open && (
        <div className="menu-popup" role="menu" aria-label={label}>
          {items.map((item) => (
            <button key={item.label} role="menuitem" onClick={() => {
              setOpen(false)
              button.current?.focus()
              item.run()
            }}>{item.label}</button>
          ))}
        </div>
      )}
    </div>
  )
}
