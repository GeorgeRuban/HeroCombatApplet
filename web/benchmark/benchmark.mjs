/** Measures how much Optimal Attack helps. From web/:
 *
 *   npm run benchmark                       against each other strategy
 *   npm run benchmark -- --against HEAD     against optimal.ts as of a commit instead
 *   npm run benchmark -- --learned          Learned Attack instead, also against Optimal Attack
 *   npm run benchmark -- --fights 40        more fights per pair and side (default 20,
 *                                           or 10 with --against, which is slower)
 *   npm run benchmark -- --apart           start fights by perception, not side by side
 *   npm run benchmark -- --pick             choose the pairs again (see below)
 *
 * It uses the pairs of heroes saved in pairs.json, because random pairs are
 * mostly so lopsided that the same hero wins whatever the strategy. Every
 * pair fights from both sides with the same dice, so 50% means no benefit.
 * The same code always gives the same results.
 *
 * Pairs are chosen with both heroes using Random Attack, so a change to the
 * rules can make them less even. --pick then chooses new ones; results from
 * different lists of pairs can't be compared. */
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'

const here = dirname(fileURLToPath(import.meta.url))
const web = dirname(here)
const PAIRS = join(here, 'pairs.json')
const ROSTER = join(web, 'public/data/characters2.txt')
/** Fights usually take about 25 actions; ones still going by now are mostly
 * stalemates, where neither hero can hurt the other. */
const MAX_ACTIONS = 120
const PAIRS_PER_GROUP = 100
/** Fights used to judge whether a pair is even, and the win share allowed. */
const TRIAL_FIGHTS = 60
const EVEN = [0.3, 0.7]

const STRATEGIES = { 'Random Attack': 0, 'Biggest Attack': 1, 'Optimal Attack': 2, 'Learned Attack': 3, 'Random Action': 4 }
const EARLIER = 'Earlier Optimal'

// ---- fighting (in the worker threads) -----------------------------------

async function fighter(bundle, apart) {
  const e = await import(pathToFileURL(bundle).href)
  const heroes = e.readRoster(readFileSync(ROSTER, 'latin1'))

  function ready(index, strategy) {
    const hero = new e.CombatHero(heroes[index])
    const optimal = e.SPECIAL_ACTIONS[STRATEGIES['Optimal Attack']]
    hero.actionChoice = strategy === EARLIER ? optimal : e.SPECIAL_ACTIONS[STRATEGIES[strategy]]
    hero.useEarlierOptimal = strategy === EARLIER
    return hero
  }

  /** 1 if the first hero wins, 0 if the second does, 0.5 for a draw, null if undecided. */
  function fight(first, second, strategy1, strategy2, seed) {
    const a = ready(first, strategy1)
    const b = ready(second, strategy2)
    e.setRandomSource(e.mulberry32(seed))
    // take turns at being named first, which settles who acts first at equal DEX
    const combat = seed % 2 === 0 ? new e.Combat(a, b) : new e.Combat(b, a)
    if (apart) combat.meet()
    combat.run(MAX_ACTIONS)
    return combat.draw ? 0.5 : combat.victor === a ? 1 : combat.victor === b ? 0 : null
  }

  return {
    /** The first hero's win share with both using Random Attack, or null if often undecided. */
    evenness({ first, second, seed }) {
      let score = 0
      let decided = 0
      for (let k = 0; k < TRIAL_FIGHTS; k++) {
        const s = fight(first, second, 'Random Attack', 'Random Attack', seed + k)
        if (s != null) {
          score += s
          decided++
        }
      }
      return decided >= TRIAL_FIGHTS * 0.75 ? score / decided : null
    },
    /** Optimal Attack (or the strategy given) against another strategy, from both sides. */
    match({ first, second, opponent, fights, seed, strategy = 'Optimal Attack' }) {
      const r = { score: 0, decided: 0, undecided: 0, changed: 0 }
      for (let k = 0; k < fights; k++) {
        const one = fight(first, second, strategy, opponent, seed + k)
        const two = fight(first, second, opponent, strategy, seed + k)
        for (const s of [one, two == null ? null : 1 - two]) {
          if (s == null) r.undecided++
          else {
            r.score += s
            r.decided++
          }
        }
        if (one !== two) r.changed++
      }
      return r
    },
  }
}

if (!isMainThread) {
  const f = await fighter(workerData.bundle, workerData.apart)
  parentPort.on('message', ({ id, task, job }) => parentPort.postMessage({ id, result: f[task](job) }))
}

/** Runs jobs on every core but one; results come back in the jobs' order. */
function pool(bundle, apart) {
  const workers = Array.from({ length: Math.max(1, availableParallelism() - 1) },
    () => new Worker(fileURLToPath(import.meta.url), { workerData: { bundle, apart } }))
  return {
    run: (task, jobs) => new Promise((resolve, reject) => {
      const results = []
      let next = 0
      let done = 0
      const send = (w) => next < jobs.length && w.postMessage({ id: next, task, job: jobs[next++] })
      if (jobs.length === 0) resolve(results)
      for (const w of workers) {
        w.removeAllListeners()
        w.on('error', reject)
        w.on('message', ({ id, result }) => {
          results[id] = result
          if (++done === jobs.length) resolve(results)
          else send(w)
        })
        send(w)
      }
    }),
    close: () => Promise.all(workers.map((w) => w.terminate())),
  }
}

// ---- setting up ---------------------------------------------------------

/** Bundles a copy of the engine, with another commit's optimal.ts beside it if asked. */
async function bundleEngine(dir, against) {
  cpSync(join(web, 'src/engine'), join(dir, 'engine'), { recursive: true })
  writeFileSync(join(dir, 'entry.ts'), `
    import { SamBellParser } from './engine/parser/samBell'
    export { Combat } from './engine/combat/combat'
    export { CombatHero, SPECIAL_ACTIONS } from './engine/combat/combatHero'
    export { mulberry32, setRandomSource } from './engine/rng'
    export const readRoster = (text) => new SamBellParser().readAll(text).heroes\n`)
  if (against) {
    const source = execFileSync('git', ['show', `${against}:./src/engine/combat/optimal.ts`], { cwd: web })
    writeFileSync(join(dir, 'engine/combat/earlierOptimal.ts'), source)
    // in this copy of the engine, let a hero be told to use the earlier version
    const file = join(dir, 'engine/combat/combatHero.ts')
    const engine = readFileSync(file, 'utf8')
    const call = 'optimalAttack(this, '
    if (engine.split(call).length !== 2) throw new Error(`Expected one "${call}" in combatHero.ts`)
    writeFileSync(file, "import { optimalAttack as earlierOptimalAttack } from './earlierOptimal'\n"
      + engine.replace(call, `((this as any).useEarlierOptimal ? earlierOptimalAttack : optimalAttack)(this, `))
  }
  const { build } = await import('vite')
  await build({
    root: dir, configFile: false, logLevel: 'error',
    build: { ssr: join(dir, 'entry.ts'), outDir: join(dir, 'out'), rollupOptions: { output: { entryFileNames: 'engine.mjs' } } },
  })
  return join(dir, 'out/engine.mjs')
}

/** Chooses evenly matched pairs, and heroes to fight themselves. */
async function pick(bundle, workers) {
  const e = await import(pathToFileURL(bundle).href)
  const heroes = e.readRoster(readFileSync(ROSTER, 'latin1'))
  const random = e.mulberry32(1)
  const names = heroes.map((h) => h.name)
  const usable = names.map((_, i) => i).filter((i) => names.indexOf(names[i]) === names.lastIndexOf(names[i]))
  const any = () => usable[Math.floor(random() * usable.length)]
  const stats = heroes.map((h) => {
    const c = new e.CombatHero(h)
    return { DEF: (c.defenses[0] + c.defenses[1]) / 2, DCV: c.DCV }
  })
  const kinds = {
    // one hero harder to hurt, the other harder to hit
    opposite: () => {
      const [a, b] = [any(), any()]
      const DEF = stats[a].DEF - stats[b].DEF
      const DCV = stats[a].DCV - stats[b].DCV
      return DEF * DCV < 0 && Math.abs(DEF) >= 8 && Math.abs(DCV) >= 2 ? [a, b] : null
    },
    similar: () => {
      const [a, b] = [any(), any()]
      return a !== b && Math.abs(stats[a].DEF - stats[b].DEF) <= 5 && Math.abs(stats[a].DCV - stats[b].DCV) <= 1 ? [a, b] : null
    },
    identical: () => {
      const a = any()
      return [a, a]
    },
  }
  const groups = {}
  for (const [kind, candidate] of Object.entries(kinds)) {
    const found = new Map()
    for (let batch = 0; found.size < PAIRS_PER_GROUP; batch++) {
      if (batch === 100) throw new Error(`Not enough ${kind} pairs`)
      const jobs = []
      while (jobs.length < 200) {
        const pair = candidate()
        if (pair) jobs.push({ first: pair[0], second: pair[1], seed: Math.floor(random() * 1e9) })
      }
      const shares = await workers.run('evenness', jobs)
      jobs.forEach(({ first, second }, i) => {
        const key = [first, second].sort((x, y) => x - y).join()
        const even = shares[i] != null && (kind === 'identical' || (shares[i] >= EVEN[0] && shares[i] <= EVEN[1]))
        if (even && found.size < PAIRS_PER_GROUP && !found.has(key)) found.set(key, [names[first], names[second]])
      })
    }
    groups[kind] = [...found.values()]
    console.log(`${kind}: ${groups[kind].length} pairs`)
  }
  const lists = Object.entries(groups).map(([k, pairs]) =>
    `  ${JSON.stringify(k)}: [\n${pairs.map((p) => '    ' + JSON.stringify(p)).join(',\n')}\n  ]`)
  writeFileSync(PAIRS, `{\n${lists.join(',\n')}\n}\n`)
}

// ---- the benchmark ------------------------------------------------------

const LABELS = {
  opposite: 'Even, opposite strengths', similar: 'Even, similar strengths', identical: 'Identical heroes',
}

/** Average win share over pairs, with twice the standard error as the margin. */
function summary(results) {
  const shares = results.filter((r) => r.decided > 0).map((r) => (100 * r.score) / r.decided)
  const mean = shares.reduce((a, b) => a + b, 0) / shares.length
  const variance = shares.reduce((a, s) => a + (s - mean) ** 2, 0) / (shares.length - 1)
  return `${mean.toFixed(1)}% ±${(2 * Math.sqrt(variance / shares.length)).toFixed(1)}`
}

async function benchmark(bundle, workers, fights, against, learned) {
  const e = await import(pathToFileURL(bundle).href)
  const names = e.readRoster(readFileSync(ROSTER, 'latin1')).map((h) => h.name)
  const groups = JSON.parse(readFileSync(PAIRS, 'utf8'))
  const strategy = learned ? 'Learned Attack' : 'Optimal Attack'
  const opponents = against ? [EARLIER] : ['Random Attack', 'Biggest Attack', 'Random Action', ...(learned ? ['Optimal Attack'] : [])]
  const jobs = []
  let seed = 1
  for (const [kind, pairs] of Object.entries(groups)) {
    for (const pair of pairs) {
      const [first, second] = pair.map((name) => names.indexOf(name))
      if (first < 0 || second < 0) throw new Error(`${pair.join(' or ')} isn't in the roster: run with --pick`)
      for (const opponent of opponents) jobs.push({ kind, first, second, opponent, fights, seed, strategy })
      seed += 1000
    }
  }
  const results = await workers.run('match', jobs)
  const of = (kind, opponent) => results.filter((_, i) => jobs[i].kind === kind && jobs[i].opponent === opponent)

  const title = (o) => (o === EARLIER ? `vs. ${against}` : `vs. ${o}`)
  console.log(`\nFights won by ${strategy} (50% = no benefit)\n`)
  console.log(''.padEnd(28) + opponents.map((o) => title(o).padEnd(20)).join(''))
  for (const kind of Object.keys(groups)) {
    console.log((LABELS[kind] ?? kind).padEnd(28) + opponents.map((o) => summary(of(kind, o)).padEnd(20)).join(''))
  }
  const undecided = results.reduce((n, r) => n + r.undecided, 0)
  console.log(`\n${jobs.length * fights * 2} fights, ${undecided} undecided and left out.`)
  if (against) {
    const changed = results.reduce((n, r) => n + r.changed, 0)
    console.log(`Swapping optimal.ts for the version in ${against} changed the result of ${changed} of ${jobs.length * fights} fights.`)
  }
}

if (isMainThread) {
  const { values } = parseArgs({
    options: { against: { type: 'string' }, fights: { type: 'string' }, pick: { type: 'boolean' }, apart: { type: 'boolean' }, learned: { type: 'boolean' } },
  })
  const fights = Number(values.fights ?? (values.against ? 10 : 20))
  if (!Number.isInteger(fights) || fights < 1 || fights > 1000) throw new Error('--fights must be from 1 to 1000')
  const dir = mkdtempSync(join(tmpdir(), 'hero-benchmark-'))
  let workers
  try {
    const bundle = await bundleEngine(dir, values.against)
    workers = pool(bundle, values.apart)
    if (values.pick) await pick(bundle, workers)
    await benchmark(bundle, workers, fights, values.against, values.learned)
  } finally {
    await workers?.close()
    rmSync(dir, { recursive: true, force: true })
  }
}
