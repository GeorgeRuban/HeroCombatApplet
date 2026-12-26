import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import './App.css'
import { Arena, type FightStep } from './app/arena'
import { CombatLog } from './components/CombatLog'
import { CombatStrip } from './components/CombatStrip'
import { SPEEDS } from './app/pacing'
import { HeroPanel } from './components/HeroPanel'

const DATASETS = [
  { file: 'characters.txt', label: 'Classic roster (46 heroes)' },
  { file: 'characters2.txt', label: 'Big roster (321 heroes)' },
  { file: 'netbook.txt', label: 'Net Book (826 heroes)' },
]

async function fetchText(file: string): Promise<string> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/${file}`)
  if (!res.ok) throw new Error(`${file}: ${res.status} ${res.statusText}`)
  return new TextDecoder('iso-8859-1').decode(await res.arrayBuffer())
}

export default function App() {
  const arena = useMemo(() => new Arena(), [])
  // re-render whenever the (mutable) arena changes
  useSyncExternalStore(arena.subscribe, arena.getVersion)
  const [dataset, setDataset] = useState(DATASETS[0].file)
  const [loading, setLoading] = useState(true)
  const [fetchError, setFetchError] = useState<string | null>(null)
  const [shown, setShown] = useState(0)

  useEffect(() => {
    let live = true
    fetchText(dataset)
      .then((text) => live && (arena.loadRoster(text), setFetchError(null)))
      .catch((e: Error) => live && setFetchError(e.message))
      .finally(() => live && setLoading(false))
    return () => {
      live = false
    }
  }, [arena, dataset])

  const addFiles = async (files: File[]) => {
    const decoder = new TextDecoder('iso-8859-1')
    arena.appendFiles(await Promise.all(files.map(async (f) => ({ name: f.name, text: decoder.decode(await f.arrayBuffer()) }))))
  }

  const combat = arena.fightInView
  const [a, b] = arena.sides.map((s) => s.hero)
  const sideOf = (name: string) => arena.sideOf(name)
  const fight = (step: FightStep) => arena.fight(step)
  const waiting = a && b ? `Ready: ${a.name} vs. ${b.name}` : a || b ? 'Choose an opponent' : 'Choose two fighters'

  return (
    <div className="app">
      <header className="masthead">
        <div>
          <h1>HERO Combat</h1>
          <p className="tagline">Champions characters fight it out under HERO System rules. A toy, not a game.</p>
        </div>
        <div className="toolbar">
          {loading && <span className="muted">Loading heroes…</span>}
          <select value={dataset} onChange={(e) => {
            setLoading(true)
            setDataset(e.target.value)
          }} aria-label="Roster">
            {DATASETS.map((d) => <option key={d.file} value={d.file}>{d.label}</option>)}
          </select>
          <label className="file-button">
            Add writeups from files…
            <input type="file" accept=".txt,text/plain" multiple onChange={(e) => {
              addFiles([...(e.target.files ?? [])])
              e.target.value = '' // so the same file can be picked again
            }} />
          </label>
        </div>
        {(fetchError || arena.loadError) && <p className="error">{fetchError ?? arena.loadError}</p>}
      </header>

      <main>
        <section className="card fight" aria-label="Fight">
          <div className="fight-bar">
            <button className="primary auto-button" aria-pressed={arena.auto} onClick={() => arena.toggleAuto()}>
              {arena.auto ? '❚❚ Pause' : '▶ Auto'}
            </button>
            <div className="steps" role="group" aria-label="Fight one step at a time">
              <span className="muted">Step</span>
              <button onClick={() => fight('phase')} title="One hero's action">Phase</button>
              <button onClick={() => fight('round')} title="Through segment 12">Round</button>
              <button onClick={() => fight('turn')} title="Five rounds">Turn</button>
            </div>
            <strong className="turn-label" aria-live="polite">
              {!combat ? '' : combat.victor ? `${combat.victor.name} wins!` : combat.draw ? 'It’s a draw!'
                : `Round ${combat.round}, segment ${combat.phase}`}
            </strong>
            <label className="start-choice" title="How the next fight starts">
              Start{' '}
              <select value={arena.startApart ? 'perception' : 'adjacent'} onChange={(e) => arena.setStartApart(e.target.value === 'perception')}>
                <option value="perception">By perception</option>
                <option value="adjacent">Adjacent</option>
              </select>
            </label>
            {arena.message && <span className="error" role="alert">{arena.message}</span>}
            <div className="playback">
              <label htmlFor="speed">Speed</label>
              <input
                id="speed"
                type="range"
                min={0}
                max={SPEEDS.length - 1}
                step={1}
                value={arena.speedIndex}
                aria-valuetext={`${arena.speed}×`}
                onChange={(e) => arena.setSpeedIndex(Number(e.target.value))}
              />
              <output htmlFor="speed">{arena.speed}×</output>
              <button aria-pressed={arena.soundOn} onClick={() => arena.toggleSound()}
                title={arena.soundOn ? 'Turn sound off' : 'Turn sound on'}>
                {arena.soundOn ? '🔊 Sound' : '🔇 Muted'}
              </button>
            </div>
          </div>
          <CombatStrip combat={combat} waiting={waiting} sideOf={sideOf} speed={arena.speed} sound={arena.soundOn} />
        </section>

        {/* on a phone the fighters take turns in one panel's space */}
        <div className="fighter-switch" role="group" aria-label="Fighter shown">
          {[a, b].map((hero, side) => (
            <button key={side} className={`side-${side}`} aria-pressed={shown === side} onClick={() => setShown(side)}>
              {hero?.name ?? `Fighter ${side + 1}`}
            </button>
          ))}
        </div>
        <div className="panels" data-shown={shown}>
          <HeroPanel arena={arena} side={0} />
          <HeroPanel arena={arena} side={1} />
        </div>

        <section className="card" aria-label="Log">
          <CombatLog combat={arena.combat} sideOf={sideOf} />
        </section>
      </main>

      <footer className="credits">
        <p>
          Character writeups by the late Sam Bell, used with his permission: “Permission granted to duplicate and
          transmit, as long as this note is not removed.” The Net Book roster is from the{' '}
          <a href="http://www.sysabend.org/champions/gnborh/">Great Net Book of Real HEROs</a>, by the contributors
          named there. HERO System and Champions belong to Hero Games; most characters
          belong to Marvel or DC. A non-commercial fan tribute.
        </p>
        <p>Original Java applet by George Ruban, 1997–2000.</p>
      </footer>
    </div>
  )
}
