/** The character files that come with the app. */
export const DATASETS = [
  { file: 'characters.txt', label: 'Classic roster (46 heroes)' },
  { file: 'characters2.txt', label: 'Big roster (321 heroes)' },
  { file: 'netbook.txt', label: 'Net Book (826 heroes)' },
]

export async function fetchText(file: string): Promise<string> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/${file}`)
  if (!res.ok) throw new Error(`${file}: ${res.status} ${res.statusText}`)
  return new TextDecoder('iso-8859-1').decode(await res.arrayBuffer())
}
