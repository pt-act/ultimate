import type { EntryRecord } from '@earendil-works/pi-durable'
import { expect, it } from 'vitest'
import { createTranscriptFrame, Transcript } from '@/sdk/solid'
import { parseConversationId } from '../../../../lib/ids.shared.ts'
import { renderSolid } from '../../../../test/web/solid-dom-setup.ts'
import { Switched } from '../../switched.solid.tsx'

const assistant = (id: number, model: string, responseModel?: string): EntryRecord =>
  ({
    id,
    conversationId: parseConversationId(1),
    kind: 'pi.assistant',
    model: [
      {
        role: 'assistant',
        content: [],
        api: 'openai-completions',
        provider: 'dl',
        model,
        ...(responseModel === undefined ? {} : { responseModel }),
        usage: {
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          totalTokens: 0,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        stopReason: 'stop',
        timestamp: 0,
      },
    ],
  }) as unknown as EntryRecord

it('shows the served model only when its family differs, once per conversation', () => {
  const matched = assistant(1, 'deepseek/deepseek-v4.1-flash-1214', 'deepseek-v4.1-flash-1214')
  const respelled = assistant(2, 'z-ai/glm-5.3-flash', 'zai-org/GLM-5.3-Flash')
  const mismatched = assistant(3, 'z-ai/glm-5.3-flash', 'openrelay/deepseek-v4.1-flash')
  const repeated = assistant(4, 'z-ai/glm-5.3-flash', 'openrelay/deepseek-v4.1-flash')
  const entries = [matched, respelled, mismatched, repeated]
  const view = (entry: EntryRecord) => {
    const { frame } = createTranscriptFrame(() => entries)
    return renderSolid(() => (
      <Transcript value={frame}>
        <Switched entry={entry} core={<div data-core>answered</div>} />
      </Transcript>
    ))
  }
  for (const quiet of [matched, respelled, repeated]) {
    const container = view(quiet)
    expect(container.querySelector('[data-models-served]')).toBeNull()
    expect(container.textContent).not.toContain('served as')
    expect(container.textContent).toContain('answered')
  }
  const shown = view(mismatched)
  expect(shown.querySelector('[data-models-served]')?.textContent).toContain(
    'served as openrelay/deepseek-v4.1-flash',
  )
  expect(shown.textContent).toContain('answered')
})
