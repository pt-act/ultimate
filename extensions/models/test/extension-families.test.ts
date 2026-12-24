import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fauxProvider } from '@earendil-works/pi-ai/providers/faux'
import { beforeAll, expect, it } from 'vitest'
import { familiesPath, projectKey } from '../../../lib/families-settings.ts'
import type { FamiliesView } from '../refs.ts'
import { fauxServer, post, removeTemp, sourceCopy, temp } from '../../../test/helpers.ts'

async function readStoredFamilies(userHome: string, projectRoot: string) {
  const raw = JSON.parse(await readFile(familiesPath(userHome), 'utf8')) as {
    projects?: Record<string, { families?: Record<string, unknown> }>
  }
  return raw.projects?.[projectKey(projectRoot)]?.families ?? {}
}

let ultimateRoot: string
beforeAll(async () => {
  ultimateRoot = await sourceCopy(await temp('ultimate-ext-families-source-'))
})

async function fixture() {
  const home = await temp('ultimate-ext-families-server-')
  const projectRoot = join(home, 'project')
  const extDir = join(home, '.ultimate/extensions/local-models')
  await mkdir(join(extDir, 'agents'), { recursive: true })
  await mkdir(projectRoot, { recursive: true })
  const faux = fauxProvider({
    models: [
      { id: 'base', reasoning: true },
      { id: 'local', reasoning: true },
      { id: 'alt', reasoning: true },
    ],
  })
  const provider = faux.getModel().provider
  const extensionSpec = {
    model: `${provider}/local`,
    thinking: 'high' as const,
    color: 'teal',
  }
  await writeFile(join(extDir, 'families.json'), JSON.stringify({ local: extensionSpec }))
  await writeFile(
    join(extDir, 'agents/local-helper.md'),
    '---\nname: local-helper\ndescription: Local helper\nfamily: local\n---\nHelp locally.\n',
  )
  const server = await fauxServer({
    ultimateRoot,
    projectRoot,
    userHome: home,
    home: join(home, 'state'),
    faux,
  })
  const action = (extension: string, name: string, args: unknown) =>
    post(server, `/api/extensions/${extension}/actions/${name}`, { args })
  const getFamilies = async () =>
    (await action('models', 'families', null)).data.result as FamiliesView
  const save = async (
    edit: (
      specs: Record<string, { model?: string; thinking?: string; color?: string; fast?: boolean }>,
    ) => void,
  ) => {
    const view = await getFamilies()
    const specs = Object.fromEntries(
      view.families.map(({ name, model, thinking, color, fast }) => [
        name,
        { model, thinking, color, fast },
      ]),
    )
    edit(specs)
    expect(
      (await action('models', 'saveFamilies', { families: specs, assign: {}, unpin: [] })).status,
    ).toBe(200)
  }
  const setDisabled = (disable: string[]) =>
    writeFile(
      join(home, '.ultimate/settings.json'),
      JSON.stringify(disable.length ? { extensions: { disable } } : {}),
    )
  const close = async () => {
    await server.close()
    await removeTemp(home)
  }
  return {
    home,
    projectRoot,
    extDir,
    provider,
    extensionSpec,
    action,
    getFamilies,
    save,
    setDisabled,
    close,
  }
}

it('contributes an enabled trusted extension family and its agent definition', async () => {
  const f = await fixture()
  try {
    const initial = await f.getFamilies()
    expect(initial.families.find((item) => item.name === 'local')).toMatchObject({
      name: 'local',
      ...f.extensionSpec,
      builtin: false,
      extension: 'local-models',
      defaultThinking: true,
    })
    expect(initial.families.find((item) => item.name === 'local')?.customized).toBeUndefined()
    expect(initial.users.find((item) => item.id === 'agent/local-helper')).toMatchObject({
      family: 'local',
      natural: 'local',
    })
  } finally {
    await f.close()
  }
})

it('keeps untouched extension families out of saved families and removes them when disabled', async () => {
  const f = await fixture()
  try {
    await f.save((specs) => {
      specs.fast = { ...specs.fast, model: `${f.provider}/base` }
    })
    expect(await readStoredFamilies(f.home, f.projectRoot)).not.toHaveProperty('local')
    await f.setDisabled(['local-models'])
    expect((await f.getFamilies()).families.find((item) => item.name === 'local')).toBeUndefined()
  } finally {
    await f.close()
  }
})

it('preserves a pre-existing user-saved family of the same name and resets it to the extension default', async () => {
  const f = await fixture()
  try {
    await f.setDisabled(['local-models'])
    await f.save((specs) => {
      specs.local = { ...f.extensionSpec }
    })
    expect(await readStoredFamilies(f.home, f.projectRoot)).toHaveProperty('local')
    await f.setDisabled([])
    expect((await f.getFamilies()).families.find((item) => item.name === 'local')?.customized).toBe(
      true,
    )
    await f.save((specs) => {
      specs.fast = { ...specs.fast, model: `${f.provider}/alt` }
    })
    expect(await readStoredFamilies(f.home, f.projectRoot)).toHaveProperty('local')
    await f.setDisabled(['local-models'])
    expect((await f.getFamilies()).families.find((item) => item.name === 'local')).toMatchObject(
      f.extensionSpec,
    )
    await f.setDisabled([])
    expect((await f.getFamilies()).families.find((item) => item.name === 'local')?.customized).toBe(
      true,
    )
    await f.save((specs) => {
      delete specs.local
    })
    expect(await readStoredFamilies(f.home, f.projectRoot)).not.toHaveProperty('local')
    expect(
      (await f.getFamilies()).families.find((item) => item.name === 'local')?.customized,
    ).toBeUndefined()
  } finally {
    await f.close()
  }
})

it('marks a customized extension family and strips overrides edited back to its defaults', async () => {
  const f = await fixture()
  try {
    await f.save((specs) => {
      specs.local = { ...specs.local, model: `${f.provider}/alt`, color: 'rose' }
    })
    expect((await f.getFamilies()).families.find((item) => item.name === 'local')).toMatchObject({
      model: `${f.provider}/alt`,
      color: 'rose',
      extension: 'local-models',
      customized: true,
    })
    await f.save((specs) => {
      delete specs.local
    })
    expect((await f.getFamilies()).families.find((item) => item.name === 'local')).toMatchObject({
      ...f.extensionSpec,
      extension: 'local-models',
    })
    expect(
      (await f.getFamilies()).families.find((item) => item.name === 'local')?.customized,
    ).toBeUndefined()
    await f.save((specs) => {
      specs.local = { ...specs.local, thinking: 'low' }
    })
    expect(await readStoredFamilies(f.home, f.projectRoot)).toMatchObject({
      local: { thinking: 'low' },
    })
    await f.save((specs) => {
      specs.local = { ...specs.local, thinking: 'high' }
    })
    expect(await readStoredFamilies(f.home, f.projectRoot)).not.toHaveProperty('local')
  } finally {
    await f.close()
  }
})

it('preserves a pre-existing empty saved family while an extension shares its name', async () => {
  const f = await fixture()
  try {
    await f.setDisabled(['local-models'])
    await f.save((specs) => {
      specs.local = {}
    })
    expect(await readStoredFamilies(f.home, f.projectRoot)).toMatchObject({ local: {} })
    await f.setDisabled([])
    await f.save((specs) => {
      specs.fast = { ...specs.fast, model: `${f.provider}/base` }
    })
    expect(await readStoredFamilies(f.home, f.projectRoot)).toMatchObject({ local: {} })
    await f.setDisabled(['local-models'])
    expect((await f.getFamilies()).families.find((item) => item.name === 'local')).toBeDefined()
    await f.setDisabled([])
    await f.save((specs) => {
      delete specs.local
    })
  } finally {
    await f.close()
  }
})

it('invalidates agent definitions cache on families.json edit', async () => {
  const f = await fixture()
  try {
    const before = (await f.action('subagents', 'definitions', null)).data.result as {
      definitions: { name: string; runs?: { family?: string; model?: { modelId: string } } }[]
    }
    expect(before.definitions.find((item) => item.name === 'local-helper')?.runs).toMatchObject({
      family: 'local',
      model: { modelId: 'local' },
    })
    await writeFile(
      join(f.extDir, 'families.json'),
      JSON.stringify({ local: { ...f.extensionSpec, model: `${f.provider}/alt` } }),
    )
    const after = (await f.action('subagents', 'definitions', null)).data.result as {
      definitions: { name: string; runs?: { family?: string; model?: { modelId: string } } }[]
    }
    expect(after.definitions.find((item) => item.name === 'local-helper')?.runs).toMatchObject({
      family: 'local',
      model: { modelId: 'alt' },
    })
  } finally {
    await f.close()
  }
})
