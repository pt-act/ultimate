import { createAgent } from '@ui-sdk/solid/agent'
import { expect, it } from 'vitest'
import { Button } from '../../web/src/components/ui/button.solid.tsx'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '../../web/src/components/ui/tooltip.solid.tsx'
import { allowAgentNameCollisions, renderSolid } from './solid-dom-setup.ts'

function CollidingControls() {
  return (
    <>
      <Button>Repeated action</Button>
      <Button>Repeated action</Button>
    </>
  )
}

it.fails('rejects duplicate names in teardown, without an agent of its own', () => {
  const view = renderSolid(() => <CollidingControls />)
  expect(view.querySelectorAll('button')).toHaveLength(2)
})

it.fails('rejects a closed tooltip whose label repeats a control that snapshot lists', () => {
  const view = renderSolid(() => (
    <Tooltip>
      <TooltipTrigger>
        <Button aria-label="Archive">Archive</Button>
      </TooltipTrigger>
      <TooltipContent>Archive</TooltipContent>
    </Tooltip>
  ))
  expect(view.querySelector('button')?.getAttribute('aria-label')).toBe('Archive')
})

it('allows a fixture intentionally exercising ambiguous names', async () => {
  const agent = createAgent()
  allowAgentNameCollisions(
    'This fixture intentionally renders two controls with the same name',
    'Repeated action',
  )
  renderSolid(() => <CollidingControls />)
  expect(await agent.query({ within: 'Repeated action' })).toMatchObject({
    error: expect.stringContaining('names 2 components'),
  })
})
