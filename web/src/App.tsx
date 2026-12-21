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

  const addFile = async (file: File) => {
    const text = new TextDecoder('iso-8859-1').decode(await file.arrayBuffer())
    arena.appendRoster(text)
  }

  const combat = arena.combat
  const sideOf = (name: string) => arena.sideOf(name)
  const fight = (step: FightStep) => arena.fight(step)

  return (
    <div className="app">
      <header className="masthead">
        <h1>HERO Combat</h1>
        <p className="tagline">Champions characters fight it out under HERO System rules. A toy, not a game.</p>
        <div className="toolbar">
          <select value={dataset} onChange={(e) => {
            setLoading(true)
            setDataset(e.target.value)
          }} aria-label="Roster">
            {DATASETS.map((d) => <option key={d.file} value={d.file}>{d.label}</option>)}
          </select>
          <label className="file-button">
            Add writeups from file…
            <input type="file" accept=".txt,text/plain" onChange={(e) => e.target.files?.[0] && addFile(e.target.files[0])} />
          </label>
          {loading && <span className="muted">Loading heroes…</span>}
          {!loading && <span className="muted">{arena.roster.length} heroes</span>}
        </div>
        {(fetchError || arena.loadError) && <p className="error">{fetchError ?? arena.loadError}</p>}
      </header>

      <main className="panels">
        <HeroPanel arena={arena} side={0} />
        <HeroPanel arena={arena} side={1} />
      </main>

      <section className="fight" aria-label="Combat">
        <div className="fight-bar">
          <span className="turn-label">
            {combat ? `Round ${combat.round}, segment ${combat.phase}` : 'Select 2 characters'}
          </span>
          <button className="primary" onClick={() => fight('phase')}>Fight Phase</button>
          <button className="primary" onClick={() => fight('round')}>Fight Round</button>
          <button className="primary" onClick={() => fight('turn')}>Fight Turn</button>
          <div className="auto-controls">
            <button className="primary auto-button" aria-pressed={arena.auto} onClick={() => arena.toggleAuto()}>
              {arena.auto ? '❚❚ Pause' : '▶ Auto'}
            </button>
            <label htmlFor="speed">Speed</label>
            <span className="speed-end" aria-hidden="true">slow</span>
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
            <span className="speed-end" aria-hidden="true">fast</span>
            <output htmlFor="speed">{arena.speed}×</output>
            <button className="sound-button" aria-pressed={arena.soundOn} onClick={() => arena.toggleSound()}
              title={arena.soundOn ? 'Turn sound off' : 'Turn sound on'}>
              {arena.soundOn ? '🔊 Sound' : '🔇 Muted'}
            </button>
          </div>
          {arena.message && <span className="error inline">{arena.message}</span>}
        </div>
        <CombatStrip combat={combat} sideOf={sideOf} speed={arena.speed} sound={arena.soundOn} />
        <CombatLog combat={combat} sideOf={sideOf} />
      </section>

      <footer className="credits">
        <p>
          Character writeups by the late Sam Bell, used with his permission: “Permission granted to duplicate and
          transmit, as long as this note is not removed.” HERO System and Champions belong to Hero Games; most characters
          belong to Marvel or DC. A non-commercial fan tribute.
        </p>
        <p>Original Java applet by George Ruban, 1997–2000.</p>
      </footer>
    </div>
  )
}
