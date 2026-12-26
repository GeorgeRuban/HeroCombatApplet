/** Net Book sheets, as typed and as exported from Creation Workshop. The
 * heroes here are made up, to test the format. */
import { expect, it } from 'vitest'
import { Arena } from '../app/arena'
import type { Attack } from './combat/actions'
import { CombatHero } from './combat/combatHero'
import { ENERGY_DEFENSE, FLASH_DEFENSE, PHYSICAL_DEFENSE, RESISTANT_PHYSICAL_DEFENSE } from './combat/defense'
import { MovementPower } from './combat/powers'
import { isNetBook, readNetBook, samBellWording, sheetMarker } from './parser/netBook'

const workshop = `Name: Test Pattern (Pat Turner)

Val\tChar\tCost
20\tSTR\t10
20\tDEX\t30
20\tCON\t20
10\tBODY\t0
10\tINT\t0
10\tEGO\t0
10\tPRE\t0
10\tCOM\t0
10\tPD\t6
10\tED\t6
5\tSPD\t20
8\tREC\t0
40\tEND\t0
30\tSTUN\t0

Characteristic Rolls: STR: 13-, DEX: 13-, CON: 13-, INT: 11-, EGO: 11-, PER: 11-
Run: 6", Swim: 2", Jump: 4", Lift: 400kg

Cost\tPowers\tEND/Roll
50\tMultipower (50-pt reserve)
u-5\t10d6 Energy Blast: Color Bars; Range: 250; Versus: ED; Reduced
\tEND: Half, +¼\t2
u-4\t20" Flight (NC: 40"); Non-Combat Multiplier: ×2, +0; Non-Combat (MPH):
        149; Foulable: -½\t4
30\tArmor (10 PD/10 ED)
5\tFlash Defense (Sight, 5 pts)

Cost\tSkills, Talents, Perks\tRoll
9\tBoxing
(5)\tCross (OCV -2, DCV +1, 8d6)
(4)\tDodge (OCV --, DCV +5)
3\tStealth\t13-

100+\tDisadvantages
15\tSecret Identity (Pat Turner, who has worn many
\thats)

OCV: 7; DCV: 7; ECV: 3; Mental Def.: 0; Phases: 3, 5, 8, 10, 12
PD/rPD: 20/10; ED/rED: 20/10

Costs:\tChar.:\t92\tDisad.:\t15
\tPowers:\t+ 106\tBase:\t+ 100
\tTotal:\t= 198\tTotal:\t= 198

Background: Seen late at night.

Write-up copyright © 1999 by Jo Example (jo@example.com)
`

it('reads a sheet', () => {
  expect(isNetBook(workshop)).toBe(true)
  const { heroes: [h], error } = readNetBook(workshop)
  expect(error).toBeNull()
  expect([h.name, h.secretId, h.player, h.email]).toEqual(['Test Pattern', 'Pat Turner', 'Jo Example', 'jo@example.com'])
  expect([h.COM.value, h.CON.value, h.STUN.value, h.errors]).toEqual([10, 20, 30, null])
  expect([h.characteristicsCost, h.powersCost, h.disadvantagesCost]).toEqual([92, 106, 15]) // as the sheet says
  expect(h.disadvantages.map((d) => d.text)).toEqual(['Secret Identity (Pat Turner, who has worn many hats)'])
  expect(h.notes).toBe('Background: Seen late at night.')
})

it('its powers work in combat', () => {
  const h = new CombatHero(readNetBook(workshop).heroes[0])
  const attack = (name: string) => h.actionsVector.find((a) => a.name?.includes(name)) as Attack
  expect([attack('Color Bars').damageClass, attack('Color Bars').enduranceCost]).toEqual([10, 2])
  expect([attack('Cross').damageClass, attack('Cross').OCV, attack('Cross').DCV]).toEqual([8, -2, 1])
  const flight = h.parsedPowers.find((p) => p.name === 'Flight') as MovementPower
  expect([flight.distance, flight.enduranceCost]).toEqual([20, 4]) // not the non-combat 40"
  expect([PHYSICAL_DEFENSE, RESISTANT_PHYSICAL_DEFENSE, ENERGY_DEFENSE, FLASH_DEFENSE].map((d) => h.defenses[d]))
    .toEqual([20, 10, 20, 5])
})

it.each([
  ['Hand-to-Hand Attack (4d6, Total 8d6); Range: 0', '4d6 Hand Attack; No Range'],
  ['2d6 Killing Attack (HTH) (Total 2½d6); Range: 0', '2d6 HKA (2 1/2d6 w/STR); No Range'],
  ['4d6 Killing Attack (RKA) (Laser); Range: 300', '4d6 RKA "Laser"; Range: 300'],
  ['Telekinesis (STR 30); Range: 280', '30 STR Telekinesis; Range: 280'],
  ['Force Field (25 PD/20 ED)', '25/20 Force Field'],
  ['Armor 6PD/6ED, -1/2 limit OIF Costume', '6/6 Armor, -1/2 limit OIF Costume'],
  ['Damage Reduction (Physical, 50% Resistant)', '50% Resistant Physical Damage Reduction'],
  ['Mental Defense (9 pts); Add to Total', '9 pts Mental Defense; Add to Total'],
  ['2d6 RKA; Charges: 12, +¼', '2d6 RKA; 12 Charges, +1/4'],
  ['+1 level w/Overall Level', '+1 Overall levels'],
  ['Hold (OCV -1, DCV -1, STR 45)', 'Hold -1 / -1 Hold, STR 45'],
  ['Kick (Offensive Strike), -2 OCV, +1 DCV, STR+4D6, Strike', 'Offensive Strike -2 / +1 STR+4D6, Strike "Kick"'],
  ['20 STR Telekinesis, 0 End', '20 STR Telekinesis, 0 End'], // already the usual way
])('rewords %s', (written, reworded) => {
  expect(samBellWording(written)).toBe(reworded)
})

it('copes with other ways of typing a sheet', () => {
  const typed = workshop
    .replace('Val\tChar', 'Value\tStat').replace('30\tSTUN\t0', '30 \tSTN\t - ').replace('20\tSTR', '20*\tSTR')
    .replace('10\tBODY', '10\tBOYD').replace('8\tREC', '4/ 8\tREC')
    .replace('u-5\t', ' 5u \t').replace('u-4\t', '4-u    ').replace('30\tArmor', '30a)   Armor')
  const [h] = readNetBook(typed).heroes
  expect([h.STR.value, h.BODY.value, h.REC.boughtValue, h.REC.value, h.STUN.value, h.powersCost])
    .toEqual([20, 10, 4, 8, 30, 106])
  expect(h.powers.map((p) => p.multipowerSlot).join('')).toBe('uu')
})

it.each([
  ['Character write-up by Sam Bell.  Permission granted to duplicate', 'Sam Bell'],
  ['Character created by Marvel Comics.\nChampions rules conversion by Mathew R. Ignash - m@example.com', 'Mathew R. Ignash'],
])('finds the author in %s', (credit, author) => {
  expect(readNetBook(workshop.replace(/Write-up.*/, credit)).heroes[0].player).toBe(author)
})

it('reads a sheet straight from Heromaker', () => {
  const stats = workshop.split('\n').slice(3, 17).map((line) => line.split('\t').map((s) => s.padStart(5)).join(' '))
  const text = ['      Test Pattern for Champions', '', 'Real name: Pat Turner', 'Occupation: Late night television',
    '', 'Characteristics', '', ...stats, 'Characteristics Cost: 92', '', 'Powers, Skills and Equipment', '',
    '75     MP (Light) (75)', ' 6u    8D6 EB (Light),Damage Shield(+1/2)                     6',
    ' 8m    20" Flight,Requires a piece of metal.(-1/4),1/2', '        END(+1/4)                                 2',
    ' 3     Stealth 13-', 'Powers Cost: 92', '', 'Disadvantages', '', 'Base Points: 100',
    '20     Normal Stats', 'Disadvantages Total: 120', '', 'Experience Spent: 64', 'Total Points: 184', '',
    'History: Long.'].join('\n')
  const { heroes: [h], error } = readNetBook(text)
  expect(error).toBeNull()
  expect([h.name, h.secretId, h.STR.value, h.STUN.value]).toEqual(['Test Pattern', 'Pat Turner', 20, 30])
  expect([h.characteristicsCost, h.powersCost, h.disadvantagesCost]).toEqual([92, 92, 20])
  expect(h.powers.map((p) => p.multipowerSlot)).toEqual(['', 'u', 'm', ''])
  expect(h.powers[2].text).toMatch(/\[2\]$/)
  expect(h.notes).toBe('Real name: Pat Turner\nOccupation: Late night television\n\nHistory: Long.')
})

it('says what is missing', () => {
  const { heroes, error } = readNetBook(workshop.replace('40\tEND\t0\n', ''))
  expect(heroes).toEqual([])
  expect(error?.message).toBe('Test Pattern: no END')
})

it('reads many sheets combined into a roster, grouped by creator', () => {
  const sheet = (name: string, creator: string) => `${sheetMarker(`${name}.txt`, creator, 'Test')}\n${workshop.replace('Test Pattern', name)}`
  const arena = new Arena()
  arena.loadRoster([sheet('One', 'Ann A.'), sheet('Two', 'Ann A.'), sheet('Three', 'Bob')].join('\n'))
  expect(arena.loadError).toBeNull()
  expect(arena.roster.map((h) => [h.name, h.group, h.player, h.powersCost]))
    .toEqual([['One', 'Ann A.', 'Ann A.', 106], ['Two', 'Ann A.', 'Ann A.', 106], ['Three', 'Bob', 'Bob', 106]])
  expect(arena.roster[0].notes).toBe('Background: Seen late at night.')
  expect(arena.roster[0].text).toMatch(/^Name: One/)
  expect(arena.roster.map((h) => h.text).join('')).not.toContain('####')
})

it('files of either kind can be added, and edited', () => {
  const arena = new Arena()
  expect(arena.appendFiles([{ name: 'pat.txt', text: workshop }, { name: 'junk.txt', text: 'junk' }])).toBe(1)
  expect(arena.loadError).toContain('junk.txt')
  arena.selectHero(0, arena.roster[0])
  arena.setView(0, 'edit')
  arena.setEditText(0, workshop.replace('20\tSTR\t10', '30\tSTR\t20'))
  expect(arena.applyEdit(0, false)).toBe(true)
  expect(arena.sides[0].hero!.STR.value).toBe(30)
})
