import type { createAgent } from '@ui-sdk/solid/agent'
import { expect } from 'vitest'
import { agentNameKey } from '../../web/src/sdk/agent.ts'

type Agent = ReturnType<typeof createAgent>
type Component = ReturnType<Agent['snapshot']>[number]

/**
 * Checks exact live labels, as Ultimate's agent bridge does. Snapshot lists a page's controls only up to 100 and hides a
 * closed tooltip that echoes its trigger; asking once per kind, tooltips included, sees what each kind lists without
 * rescanning the whole page for every label.
 */
export async function expectDistinctAgentNames(agent: Agent, allowed = new Set<string>()) {
  const live = new Map<string, Component>()
  const add = (components: Component[]) => {
    for (const component of components)
      if (!component.offPage && component.component !== 'more' && component.label)
        live.set(component.ref, component)
  }
  const snapshot = agent.snapshot()
  add(snapshot)
  const clashes: string[] = []
  const kinds = new Set(snapshot.map((component) => component.component))
  kinds.delete('more')
  kinds.add('tooltip')
  for (const kind of kinds) {
    const found = await agent.query({ kind })
    if (Array.isArray(found)) add(found)
    else clashes.push(found.error)
  }
  const labelled = new Map<string, { label: string; refs: string[] }>()
  for (const component of live.values()) {
    const key = agentNameKey(component.label!)
    const group = labelled.get(key) ?? { label: component.label!, refs: [] }
    group.refs.push(component.ref)
    labelled.set(key, group)
  }
  for (const [key, { label, refs }] of labelled) {
    if (allowed.has(key) || refs.length < 2) continue
    clashes.push(`"${label}" names ${refs.length} controls: ${refs.join(', ')}`)
  }
  expect(clashes).toEqual([])
}
