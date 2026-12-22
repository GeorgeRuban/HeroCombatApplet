import { useEffect, useRef, type ReactNode } from 'react'

/** A scrolling pick list (the applet's java.awt.List). Unlike a native
 * <select size>, it can have nothing selected and every row is clickable. */
export function ListPicker<T>({ label, items, selected, render, onPick }: {
  label: string
  items: T[]
  selected: T | null
  render: (item: T) => ReactNode
  onPick: (item: T) => void
}) {
  const sel = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    sel.current?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  return (
    <div className="list-picker" role="listbox" aria-label={label}>
      {items.map((item, i) => {
        const on = item === selected
        return (
          <button
            key={i}
            type="button"
            role="option"
            aria-selected={on}
            ref={on ? sel : undefined}
            onClick={() => onPick(item)}
            onKeyDown={(e) => {
              const next = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : -1
              if (next >= 0 && next < items.length) {
                e.preventDefault()
                onPick(items[next])
                ;((e.currentTarget.parentElement?.children[next]) as HTMLElement | undefined)?.focus()
              }
            }}
          >
            {render(item)}
          </button>
        )
      })}
    </div>
  )
}
