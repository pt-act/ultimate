import { expect, it } from 'vitest'
import config from '../vite.config.ts'

// An inline project with `extends: false` drops the root test options. When the solid-dom project dropped them it ran
// under Vitest's 5 s test timeout and 10 s hook timeout, failing its slower tests whenever the suite was busy.
it('gives a project that does not extend the root config the root test timeouts', () => {
  const { projects, testTimeout, hookTimeout, teardownTimeout } = config.test!
  const timeouts = { testTimeout, hookTimeout, teardownTimeout }
  const standalone = (projects ?? []).filter(
    (project) => (project as { extends?: boolean }).extends === false,
  )
  expect(standalone.length).toBeGreaterThan(0)
  for (const project of standalone)
    expect((project as { test?: Record<string, unknown> }).test).toMatchObject(timeouts)
})
