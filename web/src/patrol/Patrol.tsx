import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { fetchText } from '../app/rosters'
import { HeroPicker } from '../components/HeroPicker'
import { diceString } from '../engine/combat/actions'
import { MovementPower } from '../engine/combat/powers'
import type { Hero } from '../engine/hero'
import { SamBellParser } from '../engine/parser/samBell'
import { Figure } from './figure'
import { apart } from './hex'
import { type AttackOption, type Mugging, nameOf, sentence, wayName } from './mugging'
import type { Force } from './odds'
import { Session } from './session'
import StreetMap from './StreetMap'

/** Heroes who suit a mugging: not so strong that a tap would kill, nor so weak that a pistol would. */
const SUGGESTED = [
  'Batman', 'Daredevil', 'Captain America', 'Black Panther', 'Spiderman', 'Hawkeye',
  'Cyclops', 'Storm', 'Hawkwoman', 'Colossus', 'Thing', 'She-Hulk',
]
/** Attacks shown before "more". */
const FEW = 4

function onKey(session: Session, e: KeyboardEvent): void {
  const m = session.mugging
  if (!m?.yours || e.ctrlKey || e.metaKey || e.altKey) return
  const on = e.target as HTMLElement
  if (on.closest('input, select, textarea') || (on.closest('button, summary') && (e.key === ' ' || e.key === 'Enter'))) return
  const digit = /^Digit([1-9])$/.exec(e.code)?.[1]
  if (digit) {
    const o = session.target && m.attacksOn(session.target)[Number(digit) - 1]
    if (o) session.attack(o, e.shiftKey ? o.full : o.careful)
  } else if (e.key === 't') session.nextTarget()
  else if (e.key === 'd') session.dodge()
  else if (e.key === 'r') session.rest()
  else if (e.key === ' ') session.wait()
  else return
  e.preventDefault()
}

export default function Patrol() {
  const [session] = useState(() => new Session())
  const version = useSyncExternalStore(session.subscribe, session.getVersion)
  const [roster, setRoster] = useState<Hero[]>([])
  const [error, setError] = useState<string | null>(null)
  const m = session.mugging

  useEffect(() => {
    fetchText('characters2.txt').then((text) => setRoster(new SamBellParser().readAll(text).heroes), (e: Error) => setError(e.message))
  }, [])

  useEffect(() => {
    const { delay } = session
    if (delay === null) return
    const timer = setTimeout(() => session.tick(), delay)
    return () => clearTimeout(timer)
  }, [session, version])

  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey(session, e)
    addEventListener('keydown', listen)
    return () => removeEventListener('keydown', listen)
  }, [session])

  return (
    <div className="app patrol">
      <header className="masthead">
        <div>
          <h1>On Patrol</h1>
          <p className="tagline">{m ? sentence(m.premise) : 'Champions heroes against street crime, under HERO System rules.'}</p>
        </div>
        <div className="toolbar">
          {m && <button aria-pressed={session.sound} onClick={() => session.toggleSound()}>{session.sound ? '🔊 Sound' : '🔇 Muted'}</button>}
          {m ? <button onClick={() => session.leave()}>Choose another hero</button> : <a href="./">HERO Combat, the duel</a>}
        </div>
        {error && <p className="error">{error}</p>}
      </header>
      <main>{m ? <Scene session={session} m={m} /> : <Title roster={roster} onPick={(h) => session.start(h)} />}</main>
      <footer className="credits">
        <p>
          Character writeups by the late Sam Bell, used with his permission: “Permission granted to duplicate and transmit, as
          long as this note is not removed.” HERO System and Champions belong to Hero Games; most characters belong to Marvel or
          DC. A non-commercial fan tribute.
        </p>
      </footer>
    </div>
  )
}

function Title({ roster, onPick }: { roster: Hero[]; onPick: (h: Hero) => void }) {
  const cards = useMemo(() => SUGGESTED.flatMap((name) => {
    const h = roster.find((r) => r.name === name)
    return h ? [new Figure(0, 'hero', h)] : []
  }), [roster])
  const groups = useMemo(() => [...new Set(roster.map((h) => h.group))], [roster])
  if (!roster.length) return <p className="muted">Loading heroes…</p>
  return (
    <>
      <p className="premise">
        Someone is being mugged. The muggers are no match for you, and that’s the trouble: a blow that would stagger a supervillain
        would kill them. Get there in time, catch them all, and see that nobody is badly hurt. Who’s on patrol tonight?
      </p>
      <ul className="heroes">
        {cards.map((f) => {
          const way = f.ways.reduce((a: MovementPower, b) => (b.distance > a.distance ? b : a))
          return (
            <li key={f.name}>
              <button onClick={() => onPick(f.written)}>
                <strong>{f.name}</strong>
                <span className="muted">STR {f.STR.value}, SPD {f.SPD.value}, {wayName(way).toLowerCase()} {way.distance}"</span>
              </button>
            </li>
          )
        })}
      </ul>
      <div className="anyone">
        <span>Or anyone else, however unsuitable:</span>
        <HeroPicker groups={groups} roster={roster} selected={null} onPick={onPick} />
      </div>
    </>
  )
}

function Scene({ session, m }: { session: Session; m: Mugging }) {
  return (
    <div className="scene">
      <div>
        <Clock m={m} ended={session.ended} />
        <StreetMap session={session} />
        {session.ended ? <Ending session={session} m={m} /> : <Actions session={session} m={m} />}
      </div>
      <div className="aside">
        <Vitals m={m} />
        <Log m={m} />
        <details className="card keys">
          <summary>How to play</summary>
          <p>
            Click a bright hex to move and still act, or a dim one to use the whole phase. The blue ones are
            twice as far, at non-combat speed: that leaves you at half DCV until your next phase. Click a mugger to aim at them.
          </p>
          <p>
            You may arrive a turn early, just in time, or a turn late. Early, they’ve done nothing yet. If they see you they’ll give
            it up and leave, which saves the victim but catches nobody. Late, they’re already running.
          </p>
          <p>
            <b>Careful</b> uses the most effective blow that’s safe for whoever it hits: fewer dice, or a pulled punch (half BODY,
            unless the roll is exactly what was needed). <b>All out</b> is everything. Either way, mind what’s behind them:
            knockback into a wall hurts, and into a bystander hurts both.
          </p>
          <p>
            <b>To knock out</b> is the chance that a blow, if it hits, leaves them unconscious or worse.
          </p>
          <p>
            <kbd>1</kbd>–<kbd>9</kbd> attack carefully, with <kbd>Shift</kbd> all out; <kbd>t</kbd> next mugger; <kbd>d</kbd> dodge;{' '}
            <kbd>r</kbd> recover; <kbd>Space</kbd> ends the phase.
          </p>
        </details>
      </div>
    </div>
  )
}

/** The Speed Chart: the turn's twelve segments, and the hero's phases among them. */
function Clock({ m, ended }: { m: Mugging; ended: boolean }) {
  return (
    <div className="clock">
      <strong aria-live="polite">
        {ended ? m.result!.title : m.yours ? `Your phase${m.halves === 1 ? ': half of it left' : ''}` : 'Meanwhile…'}
      </strong>
      <span className="muted">Turn {m.turn}, segment {m.segment}</span>
      <ol aria-hidden="true" title="The twelve segments of a turn. The hero acts in the blue ones.">
        {Array.from({ length: 12 }, (_, i) => (
          <li key={i} className={`${m.hero.actsOnPhase(i + 1) ? 'phase' : ''} ${m.segment === i + 1 ? 'now' : ''}`}>{i + 1}</li>
        ))}
      </ol>
    </div>
  )
}

const percent = (p: number) => `${Math.round(p * 100)}%`

function Actions({ session, m }: { session: Session; m: Mugging }) {
  const [all, setAll] = useState(false)
  const { target } = session
  const options = target ? m.attacksOn(target) : []
  const behind = target && options.length > 0 ? m.behind(target) : null
  const { yours, hero } = m
  const dodge = m.dodgeAction

  const blow = (o: AttackOption, force: AttackOption['full'], label: string) => (
    <button className="blow" title="Chances if it hits. “Knock out” means unconscious, or worse." onClick={() => session.attack(o, force satisfies Force)}>
      <span><b>{label}</b> {diceString(force.power, o.attack.isKilling)}{force.pull ? ', pulled' : ''}</span>
      <small>
        {percent(force.out)} to knock out{force.grave >= 0.01 && <>, <span className="danger">{percent(force.grave)} dying</span></>}
        {force.END > 0 && `, ${force.END} END`}
      </small>
    </button>
  )

  return (
    <section className="card choices" aria-label="Actions">
      <div className="foes" role="group" aria-label="Mugger to aim at">
        {session.foes.map((t) => (
          <button key={t.id} aria-pressed={t === target} onClick={() => session.aim(t.id)}>
            <b>{sentence(t.name)}</b> <span className="muted">{t.weapon!.name}, {apart(t, hero)}" away{t.hasPurse ? ', has the money' : ''}{t.stunned ? ', stunned' : ''}</span>
          </button>
        ))}
      </div>
      {!yours ? <p className="muted">Waiting for the others…</p> : (
        <>
          {options.length > 0 ? (
            <ul className="attacks">
              {options.slice(0, all ? undefined : FEW).map((o, i) => (
                <li key={i}>
                  <span className="attack-name">{nameOf(o.attack)} <small className="muted">{percent(Math.min(0.99, o.chance))} to hit</small></span>
                  {o.full.power === o.careful.power && !o.careful.pull ? blow(o, o.full, 'Attack') : (
                    <>
                      {blow(o, o.careful, 'Careful')}
                      {blow(o, o.full, 'All out')}
                    </>
                  )}
                </li>
              ))}
            </ul>
          ) : target && <p className="muted">{m.sees(hero, target) ? sentence(`${target.name} is out of reach: move closer.`) : `${hero.name} can’t see ${target.name} from here.`}</p>}
          {options.length > FEW && <button className="more" onClick={() => setAll(!all)}>{all ? 'Fewer attacks' : `${options.length - FEW} more attacks`}</button>}
          {behind && <p className="behind">Behind {target!.name}: {behind.what}, {behind.away}" away.</p>}
          <div className="others">
            <button onClick={() => session.dodge()}>{dodge.name} <small className="muted">+{dodge.DCV} DCV</small></button>
            <button disabled={!m.canRecover} onClick={() => session.rest()} title="Takes the whole phase, at half DCV">Recover <small className="muted">{hero.REC.value} STUN and END</small></button>
            <button onClick={() => session.wait()}>End phase</button>
          </div>
        </>
      )}
    </section>
  )
}

function Ending({ session, m }: { session: Session; m: Mugging }) {
  const { title, points, best, lines } = m.result!
  return (
    <section className="card ending" aria-live="polite">
      <h2>{title}</h2>
      <ul>
        {lines.map((l) => <li key={l.text}><b className={l.points < 0 ? 'danger' : ''}>{l.points > 0 ? '+' : ''}{l.points}</b> {l.text}</li>)}
      </ul>
      <p>{points} of a possible {best}.</p>
      <div className="others">
        <button className="primary" onClick={() => session.start(m.hero.written)}>Another mugging</button>
        <button onClick={() => session.leave()}>Another hero</button>
      </div>
    </section>
  )
}

function Vitals({ m }: { m: Mugging }) {
  const { hero } = m
  return (
    <section className="card vitals" aria-label={hero.name}>
      <h2>{hero.name}</h2>
      {(['STUN', 'BODY', 'END'] as const).map((c) => {
        const [now, most] = [Math.max(0, hero[c].value), hero.original[c].value]
        return (
          <div key={c} className="vital">
            <span>{c}</span>
            <span className={`gauge ${c}`}><span style={{ width: percent(Math.min(1, now / most)) }} /></span>
            <span>{hero[c].value}/{most}</span>
          </div>
        )
      })}
      <p className="muted">
        DCV {hero.defending(false)}
        {[hero.stunned && 'stunned', hero.prone && 'on the ground', hero.recovering && 'recovering', hero.hurrying && 'at non-combat speed', hero.shielded && 'Force Field up'].filter(Boolean).map((s) => `, ${s}`)}
      </p>
    </section>
  )
}

function Log({ m }: { m: Mugging }) {
  const list = useRef<HTMLOListElement>(null)
  const { length } = m.log
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight })
  }, [length])
  return (
    <section className="card story" aria-label="Log">
      <h2>What happened</h2>
      <ol ref={list}>
        {m.log.map((h, i) => (
          <li key={h.id} className={h.side ?? ''}>
            {(h.turn !== m.log[i - 1]?.turn || h.segment !== m.log[i - 1]?.segment) && <small className="muted">Turn {h.turn}, segment {h.segment}</small>}
            {h.text}
          </li>
        ))}
      </ol>
    </section>
  )
}
