export const sortModes = ['title-asc', 'title-desc', 'date-desc', 'date-asc'] as const
export type SortMode = typeof sortModes[number]

export function sortPath(base: string, mode: SortMode) {
  return mode === 'title-asc' ? base : base + '/' + mode
}

const sortedList = /\/(?:blog|tags)\/[^/]+\/(title-desc|date-asc|date-desc)(?=\/|$)/

/** Sorted lists share the original page's canonical address. */
export function canonicalPath(path: string) {
  return path.replace(sortedList, (match, mode) => match.slice(0, -mode.length - 1))
}
