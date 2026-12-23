import { keepLast } from '../../lib/errors.shared.ts'
import {
  FORGOTTEN_LIMIT,
  hashOf,
  merge,
  parse,
  parseForgotten,
  sameHistory,
  without,
} from './history.web.ts'
import type { Forgotten, Prompt } from './history.web.ts'

export type Store = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export const MAX_CHARS = 1_000_000

export const forgottenKey = (key: string) => `${key}.forgotten`

const raw = (store: Store, key: string) => {
  const value = store.getItem(key)
  return value && value.length <= MAX_CHARS ? value : null
}

export function read(store: Store | undefined, key: string): Prompt[] | undefined {
  try {
    return store ? parse(raw(store, key)) : undefined
  } catch {
    return undefined
  }
}

function readForgotten(store: Store | undefined, key: string): Forgotten[] | undefined {
  try {
    return store ? parseForgotten(raw(store, forgottenKey(key))) : undefined
  } catch (error) {
    return keepLast(error)
  }
}

export function fit(history: readonly Prompt[], max = MAX_CHARS): Prompt[] {
  const kept: Prompt[] = []
  let size = 2
  for (const prompt of history) {
    const length = JSON.stringify(prompt).length
    if (2 + length > max) continue
    const next = size + length + (kept.length ? 1 : 0)
    if (next > max) break
    size = next
    kept.push(prompt)
  }
  return kept
}

export function remember(
  store: Store | undefined,
  key: string,
  memory: readonly Prompt[],
  added: readonly Prompt[],
  forgotten: readonly Forgotten[],
): Prompt[] {
  const stored = read(store, key)
  const next = fit(
    without(merge(merge(stored ?? [], memory), added), [
      ...forgotten,
      ...(readForgotten(store, key) ?? []),
    ]),
  )
  if (stored && !sameHistory(next, stored)) {
    try {
      store?.setItem(key, JSON.stringify(next))
    } catch (error) {
      keepLast(error)
    }
  }
  return next
}

function keepForgotten(entries: readonly Forgotten[]): Forgotten[] {
  const byHash = new Map<string, number>()
  for (const { hash, at } of entries) byHash.set(hash, Math.max(byHash.get(hash) ?? at, at))
  return [...byHash].slice(0, FORGOTTEN_LIMIT).map(([hash, at]) => ({ hash, at }))
}

export function forget(
  store: Store | undefined,
  key: string,
  memory: readonly Prompt[],
  prompt: Prompt,
  forgotten: readonly Forgotten[],
): Prompt[] {
  const deletion = { hash: hashOf(prompt.text), at: prompt.at }
  const all = keepForgotten([deletion, ...forgotten, ...(readForgotten(store, key) ?? [])])
  try {
    store?.setItem(forgottenKey(key), JSON.stringify(all))
  } catch (error) {
    keepLast(error)
  }
  return remember(store, key, without(memory, [deletion]), [], all)
}
