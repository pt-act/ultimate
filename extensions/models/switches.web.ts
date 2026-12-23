import type { AssistantMessage } from '@earendil-works/pi-ai'
import type { EntryRecord } from '@earendil-works/pi-durable'

export interface Switch {
  model?: { from: string; to: string }
  thinking?: { from: string; to: string }
}

const responseOf = (entry: EntryRecord): AssistantMessage | undefined => {
  const message = entry.model?.[0]
  return entry.kind === 'pi.assistant' && message?.role === 'assistant' ? message : undefined
}

function levels(before: AssistantMessage, after: AssistantMessage) {
  if (before.thinkingLevel && after.thinkingLevel)
    return { from: before.thinkingLevel, to: after.thinkingLevel }
  if (before.providerThinkingLevel && after.providerThinkingLevel)
    return { from: before.providerThinkingLevel, to: after.providerThinkingLevel }
  return undefined
}

export function switchAt(entries: readonly EntryRecord[], entry: EntryRecord): Switch | undefined {
  const response = responseOf(entry)
  if (!response) return undefined
  const leveled = !!(response.thinkingLevel || response.providerThinkingLevel)
  let previous: AssistantMessage | undefined
  let thinking: Switch['thinking']
  for (let index = entries.indexOf(entry) - 1; index >= 0; index--) {
    const message = responseOf(entries[index])
    if (!message) continue
    previous ??= message
    thinking = levels(message, response)
    if (thinking || !leveled) break
  }
  if (!previous) return undefined
  const change: Switch = {}
  if (previous.provider !== response.provider || previous.model !== response.model) {
    const named = (message: AssistantMessage) =>
      previous?.provider === response.provider
        ? message.model
        : `${message.provider}/${message.model}`
    change.model = { from: named(previous), to: named(response) }
  }
  if (thinking && thinking.from !== thinking.to) change.thinking = thinking
  return change.model || change.thinking ? change : undefined
}

const modelStem = (id: string) => {
  const lower = id.toLowerCase()
  return lower.slice(lower.lastIndexOf('/') + 1)
}

const differentModel = (requested: string, served: string) => {
  const stem = modelStem(requested)
  const other = modelStem(served)
  return !stem.includes(other) && !other.includes(stem)
}

export function servedAs(entries: readonly EntryRecord[], entry: EntryRecord): string | undefined {
  const response = responseOf(entry)
  const served = response?.responseModel
  if (!response || !served || !differentModel(response.model, served)) return undefined
  const stem = modelStem(served)
  for (let index = entries.indexOf(entry) - 1; index >= 0; index--) {
    const earlier = responseOf(entries[index])
    const earlierServed = earlier?.responseModel
    if (
      earlier &&
      earlierServed &&
      differentModel(earlier.model, earlierServed) &&
      modelStem(earlierServed) === stem
    )
      return undefined
  }
  return served
}
