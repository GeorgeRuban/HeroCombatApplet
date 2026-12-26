/** Combines the Great Net Book of Real HEROs' text sheets into the roster the
 * app loads, public/data/netbook.txt. From web/:
 *
 *   npm run netbook
 *
 * sheets/ holds the sheets as downloaded from
 * http://www.sysabend.org/champions/gnborh/ and index.tsv the site's own index
 * of them. To correct a sheet, edit it there and build again. Sheets that the
 * parser can't read are listed and left out. */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runnerImport } from 'vite'

/** Creators whose sheets to leave out, e.g. ['Sam Bell']. */
const LEAVE_OUT = []

/** Creators by the end of the file name, for sheets missing from the index. */
const INITIALS = {
  cr: 'Chad Riley', gs: 'Gerry Saracco', jd: 'John Desmarais', ks: 'Kevin Scrivner', mi: 'Mathew R. Ignash',
  mo: 'Mike Orsoe', sb: 'Sam Bell', tl: 'Tim Larson',
}
/** Other ways the index spells a creator. */
const SPELLINGS = {
  'Mathew Ignash': 'Mathew R. Ignash', 'Mather R. Ignash': 'Mathew R. Ignash', 'Same Bell': 'Sam Bell',
  'Kevin S. Scrivner': 'Kevin Scrivner', 'Kevin S Scrivner': 'Kevin Scrivner', 'Tim "Spock" Larson': 'Tim Larson',
  'Geroge Ruban': 'George Ruban', 'Geroge Ruban/Russ Allbery': 'George Ruban, Russ Allbery',
  'S. Bell, G. Ruban, T. Larson': 'Sam Bell, George Ruban, Tim Larson', 'R. Russell Allbery': 'Russ Allbery',
}
const UNKNOWN = 'Unknown Contributor'

const here = dirname(fileURLToPath(import.meta.url))
const { module: { isNetBook, readNetBook, sheetMarker } } = await runnerImport(
  join(here, '../src/engine/parser/netBook.ts'), { configFile: false, logLevel: 'error' })

const index = new Map(readFileSync(join(here, 'index.tsv'), 'utf8').trim().split(/\r?\n/).slice(1).map((line) => {
  const [file, , creator, source] = line.split('\t')
  return [file, { creator, source }]
}))

const sheets = []
const unreadable = []
for (const file of readdirSync(join(here, 'sheets'))) {
  // latin1 keeps every byte as it is: the app decodes the result as Windows-1252
  const text = readFileSync(join(here, 'sheets', file), 'latin1').replace(/\r\n?/g, '\n').trimEnd()
  const { creator: listed, source = '' } = index.get(file) ?? {}
  const initials = /-([a-z]+)\.txt$/i.exec(file)?.[1].toLowerCase()
  const creator = SPELLINGS[listed] ?? (listed || INITIALS[initials] || UNKNOWN)
  if (LEAVE_OUT.includes(creator)) continue
  const { heroes, error } = isNetBook(text) ? readNetBook(text) : { heroes: [], error: null }
  if (heroes.length === 0) unreadable.push(`${file}: ${error?.message ?? 'no table of characteristics'}`)
  else sheets.push({ file, creator, source, text, name: heroes[0].name, count: heroes.length })
}

const count = (creator) => sheets.reduce((n, s) => n + (s.creator === creator ? s.count : 0), 0)
const counts = new Map([...new Set(sheets.map((s) => s.creator))].map((c) => [c, count(c)]))
/** The most prolific first, as the picker shows them in this order. */
const byCreator = (a, b) => (a === UNKNOWN) - (b === UNKNOWN) || counts.get(b) - counts.get(a) || a.localeCompare(b)
const byName = (a, b) => a.name.replace(/^the /i, '').localeCompare(b.name.replace(/^the /i, ''))
sheets.sort((a, b) => byCreator(a.creator, b.creator) || byName(a, b))

writeFileSync(join(here, '../public/data/netbook.txt'),
  sheets.map((s) => `${sheetMarker(s.file, s.creator, s.source)}\n${s.text}\n`).join('\n'), 'latin1')

console.log([...counts].sort((a, b) => byCreator(a[0], b[0])).map(([c, n]) => `${String(n).padStart(4)}  ${c}`).join('\n'))
console.log(`\n${sheets.reduce((n, s) => n + s.count, 0)} heroes from ${sheets.length} sheets.`)
if (unreadable.length > 0) console.log(`\n${unreadable.length} unreadable:\n  ${unreadable.join('\n  ')}`)
