// Every number worth changing while playing lives in a group made with define().
// The debug menu builds itself from these groups, so a new entry shows up there by itself.
//
//   export const T = define('Balls', { gravity: num(2100, 500, 5000, 50, 'Gravity', 'Pull while falling') })
//   ... T.gravity is a plain number that the debug menu may change at any moment, so never cache it.

export interface Num { kind: 'num'; value: number; min: number; max: number; step: number; label: string; tip: string }
export interface Flag { kind: 'flag'; value: boolean; label: string; tip: string }
export interface Choice<K extends string = string> { kind: 'choice'; value: K; options: Record<K, string>; label: string; tip: string }
export type Spec = Num | Flag | Choice

type ValueOf<S> = S extends Num ? number : S extends Flag ? boolean : S extends Choice<infer K> ? K : never
export type Values<S extends Record<string, Spec>> = { [K in keyof S]: ValueOf<S[K]> }

export interface Group {
  name: string
  specs: Record<string, Spec>
  values: Record<string, number | boolean | string>
}

export const num = (value: number, min: number, max: number, step: number, label: string, tip = ''): Num =>
  ({ kind: 'num', value, min, max, step, label, tip })
export const flag = (value: boolean, label: string, tip = ''): Flag => ({ kind: 'flag', value, label, tip })
/** options: what is stored -> what the menu shows. */
export const choice = <K extends string>(value: NoInfer<K>, options: Record<K, string>, label: string, tip = ''): Choice<K> =>
  ({ kind: 'choice', value, options, label, tip })

export const groups: Group[] = []

export function define<S extends Record<string, Spec>>(name: string, specs: S): Values<S> {
  const values: Record<string, number | boolean | string> = {}
  for (const k in specs) values[k] = specs[k]!.value
  groups.push({ name, specs, values })
  return values as Values<S>
}

/** Only what differs from the defaults, as "Group.key": value. */
export function changedValues(): Record<string, number | boolean | string> {
  const out: Record<string, number | boolean | string> = {}
  for (const g of groups) for (const k in g.specs) if (g.values[k] !== g.specs[k]!.value) out[`${g.name}.${k}`] = g.values[k]!
  return out
}

/** Puts saved values back. Anything unknown or of the wrong kind is ignored. */
export function applyValues(saved: Record<string, unknown>): void {
  for (const g of groups) {
    for (const k in g.specs) {
      const v = saved[`${g.name}.${k}`], s = g.specs[k]!
      if (s.kind === 'num' && typeof v === 'number' && Number.isFinite(v)) g.values[k] = v
      else if (s.kind === 'flag' && typeof v === 'boolean') g.values[k] = v
      else if (s.kind === 'choice' && typeof v === 'string' && v in s.options) g.values[k] = v
    }
  }
}

export function resetValues(group?: string): void {
  for (const g of groups) if (!group || g.name === group) for (const k in g.specs) g.values[k] = g.specs[k]!.value
}
