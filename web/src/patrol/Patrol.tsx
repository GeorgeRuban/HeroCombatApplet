import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { fetchText } from '../app/rosters'
import { HeroPicker } from '../components/HeroPicker'
import { diceString } from '../engine/combat/actions'
import { MovementPower } from '../engine/combat/powers'
import type { Hero } from '../engine/hero'
import { SamBellParser } from '../engine/parser/samBell'
import { Figure } from './figure'
import { apart } from './hex'
import type { Arrival } from './crimes'
import { type AttackOption, type Encounter, type Task, nameOf, sentence, wayName } from './encounter'
import { type Call, LENGTH, type Night, type TroubleKind, arrivalOdds } from './night'
import type { Force } from './odds'
import { Rescue } from './rescues'
import { Session } from './session'
import StreetMap from './StreetMap'

/** Heroes who suit street crime: not so strong that a tap would kill, nor so weak that a pistol would. */
const SUGGESTED = [
  'Batman', 'Daredevil', 'Captain America', 'Black Panther', 'Spiderman', 'Hawkeye',
  'Cyclops', 'Storm', 'Hawkwoman', 'Colossus', 'Thing', 'She-Hulk',
]
/** Attacks shown before "more". */
const FEW = 4

function onKey(session: Session, e: KeyboardEvent): void {
  const m = session.encounter
  if (!m?.yours || e.ctrlKey || e.metaKey || e.altKey) return
  const on = e.target as HTMLElement
  if (on.closest('input, select, textarea') || (on.closest('button, summary') && (e.key === ' ' || e.key === 'Enter'))) return
  const digit = /^Digit([1-9])$/.exec(e.code)?.[1]
  if (digit && !m.thugs.length) {
    const t = m.tasks()[Number(digit) - 1]
    if (t) session.perform(t)
  } else if (digit) {
    const o = session.target && m.attacksOn(session.target)[Number(digit) - 1]
    if (o) session.attack(o, e.shiftKey ? o.full : o.careful)
  } else if (e.key === 't') session.nextTarget()
  else if (e.key === 'd' && m.thugs.length) session.dodge()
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
  const m = session.encounter
  const { night } = session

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
          <p className="tagline">{m ? sentence(m.premise) : night ? `${night.hero.name}’s night, ${night.done.length} of ${LENGTH} done` : 'Champions heroes against street crime and worse, under HERO System rules.'}</p>
        </div>
        <div className="toolbar">
          {m && <button aria-pressed={session.sound} onClick={() => session.toggleSound()}>{session.sound ? '🔊 Sound' : '🔇 Muted'}</button>}
          {night ? <button title={m && !session.ended ? 'The night is kept as it was before this encounter' : 'The night is kept'} onClick={() => session.leave()}>Leave</button> : <a href="./">HERO Combat, the duel</a>}
        </div>
        {error && <p className="error">{error}</p>}
      </header>
      <main>
        {m ? <Scene session={session} m={m} />
          : night?.end ? <Morning session={session} night={night} onAgain={() => void session.start(night.hero, roster)} />
            : night ? <City session={session} night={night} />
              : session.seeking ? <p className="muted" role="status">Somewhere in the city, someone is planning something…</p>
              : <Title session={session} roster={roster} onPick={(h) => void session.start(h, roster)} />}
      </main>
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

function Title({ session, roster, onPick }: { session: Session; roster: Hero[]; onPick: (h: Hero) => void }) {
  const cards = useMemo(() => SUGGESTED.flatMap((name) => {
    const h = roster.find((r) => r.name === name)
    return h ? [new Figure(0, 'hero', h)] : []
  }), [roster])
  const saved = useMemo(() => session.saved(roster), [session, roster])
  const groups = useMemo(() => [...new Set(roster.map((h) => h.group))], [roster])
  if (!roster.length) return <p className="muted">Loading heroes…</p>
  return (
    <>
      <p className="premise">
        Four calls for help and then a supervillain, in one night. Muggers and burglars are no match for you, and that’s the trouble: a
        blow that would stagger the villain would kill them. Get there in time, catch them all, and see that nobody is badly
        hurt, you included. And crooks aren’t the only trouble: cars crash, houses burn, and people fall. Who’s on patrol tonight?
      </p>
      {saved && (
        <p className="premise">
          <button className="primary" onClick={() => session.resume(saved)}>Go on with {saved.hero.name}’s night</button>{' '}
          <span className="muted">{saved.done.length} of {LENGTH} done. Starting another night replaces it.</span>
        </p>
      )}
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

const TROUBLE: Record<TroubleKind | 'villain', string> = {
  mugging: 'Mugging', assault: 'Assault', burglary: 'Burglary', deal: 'Drug deal',
  wreck: 'Car on fire', fire: 'House fire', fall: 'Someone falling', villain: 'Supervillain',
}

/** What the police radio has to say. */
function report({ kind, gang }: Call): string {
  switch (kind) {
    case 'mugging': return `Armed muggers, ${gang === 1 ? 'one' : gang} of them, and someone walking home.`
    case 'assault': return `Somebody is in for a beating from ${gang === 1 ? 'one attacker' : `${gang} attackers`}.`
    case 'burglary': return `${gang === 1 ? 'A burglar' : `${gang} burglars`} behind a shop. Nobody else is in danger.`
    case 'deal': return `Drugs for cash. Expect ${gang <= 2 ? 'a pistol' : `${gang - 1} pistols`}.`
    case 'wreck': return gang === 1 ? 'A crash, with someone stuck in the car.' : `A crash: someone is stuck in the car, and ${gang - 1} more hurt.`
    case 'fire': return `${gang === 1 ? 'Someone is' : `${gang} people are`} trapped inside.`
    case 'fall': return `${gang === 1 ? 'Someone is' : `${gang} people are`} hanging from a building.`
  }
}

const ARRIVALS: [Arrival, string][] = [['early', 'early'], ['on time', 'in time'], ['late', 'late']]

/** Between encounters: what's been done, what shape the hero is in, and what's reported. */
function City({ session, night }: { session: Session; night: Night }) {
  const hero = night.figure()
  const { BODY } = hero
  const spent = hero.parsedPowers.filter((p) => p.charges >= 0 && p.charges < p.fullCharges)
  return (
    <div className="city">
      <section className="card">
        <h2>{night.villainNext ? 'One last report' : 'On the police radio'}</h2>
        {night.villainNext ? (
          <>
            <p>{night.villain.name} is tearing up the street, and someone is caught out there. No need to hold back as much this time.</p>
            <div className="others"><button className="primary" onClick={() => session.answer(null)}>Face {night.villain.name}</button></div>
          </>
        ) : (
          <>
            <p className="muted">There’s only time for one. The police and the firefighters will see to the other.</p>
            <ul className="calls">
              {night.calls.map((c) => {
                const odds = arrivalOdds(hero, c.blocks)
                return (
                  <li key={c.kind}>
                    <button onClick={() => session.answer(c)}>
                      <strong>{TROUBLE[c.kind]}, {c.blocks} block{c.blocks > 1 ? 's' : ''} away</strong>
                      <span>{report(c)}</span>
                      <span className="muted">You’d be {ARRIVALS.map(([a, word]) => `${word} ${percent(odds[a])}`).join(', ')}.</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </section>
      <section className="card">
        <h2>{hero.name}</h2>
        <p>BODY {BODY.value}/{hero.original.BODY.value}{night.wounds > 0 && <span className="danger"> wounded</span>}, rested and ready.</p>
        {spent.map((p, i) => <p key={i} className="muted">{p.name}: {p.charges} of {p.fullCharges} charges left.</p>)}
        <Tally night={night} />
        <div className="others"><button onClick={() => session.goHome()}>Call it a night</button></div>
      </section>
    </div>
  )
}

function Tally({ night }: { night: Night }) {
  if (!night.done.length) return null
  return (
    <>
      <ol className="tally">
        {night.done.map((d, i) => <li key={i}><b>{TROUBLE[d.kind]}</b> <span className="muted">{d.title}</span> <span>{d.points}/{d.best}</span></li>)}
      </ol>
      <p>{night.points} of a possible {night.best}{night.end ? '' : ' so far'}.</p>
    </>
  )
}

/** How the night went. */
function Morning({ session, night, onAgain }: { session: Session; night: Night; onAgain: () => void }) {
  const { end, hero, done } = night
  const share = night.best > 0 ? night.points / night.best : 0
  const verdict = !done.length ? 'A quiet night in.'
    : end === 'wounded' ? `${hero.name} is in the hospital.`
      : share >= 0.9 ? 'The city sleeps soundly.'
        : share >= 0.6 ? 'A good night’s work.'
          : share > 0.2 ? 'The city is still standing.' : 'The papers ask who needs heroes.'
  return (
    <section className="card ending morning">
      <h2>{verdict}</h2>
      {end === 'went home' && done.length > 0 && <p>{hero.name} went home after {done.length} of {LENGTH}.</p>}
      <Tally night={night} />
      <div className="others">
        <button className="primary" onClick={onAgain}>Another night</button>
        <button onClick={() => session.leave()}>Another hero</button>
      </div>
    </section>
  )
}

function Scene({ session, m }: { session: Session; m: Encounter }) {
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
            twice as far, at non-combat speed: that leaves you at half DCV until your next phase. Click a foe to aim at them.
          </p>
          <p>
            You may arrive a turn early, just in time, or a turn late: the nearer it is and the faster you are, the better. Early,
            they’ve usually done nothing yet, and if they see you they’ll give it up, which hurts nobody but catches nobody.
            Late, they’re already leaving.
          </p>
          <p>
            <b>Rescues</b> are against time, which runs by the segment. Get beside people to free them or pick them up, and carry
            them out of danger: it takes STR 15 to carry two, and the weight slows down all but the strong. In a
            burning house, smoke knocks people out, and then kills them. You have to find them first: look into the dark rooms, or
            listen for those who are awake, which tells you the room. N-Ray Vision and Spatial Awareness reach through walls. Click a wall beside you to
            break through it, if you’re strong enough. Someone falling can be caught in the air, or from
            right underneath: each 5 STR takes a die off the fall, and you both take the rest.
          </p>
          <p>
            STUN and END come back between encounters. BODY and spent charges don’t, all night.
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
            <kbd>1</kbd>–<kbd>9</kbd> attack carefully, with <kbd>Shift</kbd> all out; <kbd>t</kbd> next foe; <kbd>d</kbd> dodge;{' '}
            <kbd>r</kbd> recover; <kbd>Space</kbd> ends the phase.
          </p>
        </details>
      </div>
    </div>
  )
}

/** The Speed Chart: the turn's twelve segments, and the hero's phases among them. */
function Clock({ m, ended }: { m: Encounter; ended: boolean }) {
  return (
    <div className="clock">
      <strong aria-live="polite">
        {ended ? m.result!.title : m.yours ? `Your phase${m.halves === 1 ? ': half of it left' : ''}` : 'Meanwhile…'}
      </strong>
      <span className="muted">Turn {m.turn}, segment {m.segment}</span>
      {!ended && m.urgency && <span className={m.urgency.endsWith('!') ? 'danger' : ''}>{m.urgency}</span>}
      <ol aria-hidden="true" title="The twelve segments of a turn. The hero acts in the blue ones.">
        {Array.from({ length: 12 }, (_, i) => (
          <li key={i} className={`${m.hero.actsOnPhase(i + 1) ? 'phase' : ''} ${m.segment === i + 1 ? 'now' : ''}`}>{i + 1}</li>
        ))}
      </ol>
    </div>
  )
}

const percent = (p: number) => `${Math.round(p * 100)}%`

function Actions({ session, m }: { session: Session; m: Encounter }) {
  const [all, setAll] = useState(false)
  const { target } = session
  const options = target ? m.attacksOn(target) : []
  const behind = target && options.length > 0 ? m.behind(target) : null
  const { yours, hero } = m
  const tasks = m.tasks()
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
      {m instanceof Rescue && <People m={m} />}
      {m.thugs.length > 0 && <div className="foes" role="group" aria-label="Foe to aim at">
        {session.foes.map((t) => (
          <button key={t.id} aria-pressed={t === target} onClick={() => session.aim(t.id)}>
            <b>{sentence(t.name)}</b> <span className="muted">{t.weapon ? `${t.weapon.name}, ` : ''}{apart(t, hero)}" away{t.carries ? `, has ${t.carries}` : ''}{t.stunned ? ', stunned' : ''}</span>
          </button>
        ))}
      </div>}
      {!yours ? <p className="muted">Waiting for the others…</p> : (
        <>
          {tasks.length > 0 && (
            <div className="others">
              {tasks.map((t, i) => <TaskButton key={i} task={t} onClick={() => session.perform(t)} />)}
            </div>
          )}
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
            {m.thugs.length > 0 && <button onClick={() => session.dodge()}>{dodge.name} <small className="muted">+{dodge.DCV} DCV</small></button>}
            <button disabled={!m.canRecover} onClick={() => session.rest()} title="Takes the whole phase, at half DCV">Recover <small className="muted">{hero.REC.value} STUN and END</small></button>
            <button onClick={() => session.wait()}>End phase</button>
          </div>
        </>
      )}
    </section>
  )
}

/** Those who need rescuing, and how they are. */
function People({ m }: { m: Rescue }) {
  return (
    <ul className="people">
      {m.victims.map((v) => <li key={v.id}><b>{sentence(v.name)}</b> <span className="muted">{m.stateOf(v)}</span></li>)}
    </ul>
  )
}

function TaskButton({ task, onClick }: { task: Task; onClick: () => void }) {
  return (
    <button className="blow" onClick={onClick}>
      <b>{task.name}</b>
      <small>{[task.note, task.chance !== undefined && `${percent(Math.min(0.99, task.chance))} likely`, task.halves === 1 ? 'half a phase' : 'the whole phase'].filter(Boolean).join(', ')}</small>
    </button>
  )
}

function Ending({ session, m }: { session: Session; m: Encounter }) {
  const { title, points, best, lines } = m.result!
  return (
    <section className="card ending" aria-live="polite">
      <h2>{title}</h2>
      <ul>
        {lines.map((l) => <li key={l.text}><b className={l.points < 0 ? 'danger' : ''}>{l.points > 0 ? '+' : ''}{l.points}</b> {l.text}</li>)}
      </ul>
      <p>{points} of a possible {best}.</p>
      <div className="others">
        <button className="primary" onClick={() => session.moveOn()}>{session.night!.end ? 'The morning after' : 'Back on patrol'}</button>
      </div>
    </section>
  )
}

function Vitals({ m }: { m: Encounter }) {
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

function Log({ m }: { m: Encounter }) {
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
