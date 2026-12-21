/** The valid indexes of a fixed-length tuple: 0 | 1 | ... | length - 1.
 * Used to type "index into this names list" values so the compiler checks
 * their range, e.g. IndexOf<typeof NAMES> where NAMES is declared `as const`. */
export type IndexOf<T extends readonly unknown[]> = Exclude<Partial<T>['length'], T['length']>
