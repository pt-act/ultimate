import { appendFileSync, renameSync, statSync } from 'node:fs'
import { stripVTControlCharacters } from 'node:util'
import { createLogUpdate } from 'log-update'
import { meansNone } from '../lib/errors.shared.ts'
import type { CoreReport } from '../server/supervisor-protocol.ts'

const terminalSafeText = (text: string) =>
  stripVTControlCharacters(text).replace(/(?![\t\n\u0080-\u009f])\p{Cc}/gu, '')
const row = (text: string) => terminalSafeText(text).replaceAll('\n', ' ').slice(0, 240)

const maxLogBytes = 8 * 1024 * 1024
const checkEveryBytes = 256 * 1024

export function dashboard(logPath: string, output: NodeJS.WriteStream = process.stdout) {
  const tty = output.isTTY
  const render = tty ? createLogUpdate(output, { showCursor: true }) : undefined
  const size = () => statSync(logPath).size
  let written = 0
  let checkedAt = 0
  const rotate = () => {
    try {
      if (size() < maxLogBytes) return
      renameSync(logPath, `${logPath}.1`)
      written = 0
      checkedAt = 0
    } catch (error) {
      meansNone(error)
    }
  }
  let phase = 'starting'
  let url = ''
  let core: { generation: number; pid?: number } | undefined
  let web = 'waiting'
  let origins: string[] = []
  let last = ''
  let logFailed = false
  let closed = false
  const draw = () => {
    if (closed || !render) return
    render(
      [
        `Ultimate: ${row(origins[0] ?? url) || 'starting'}`,
        ...(origins.length
          ? [
              `  local       ${url}`,
              ...origins.slice(1).map((origin) => `  remote      ${row(origin)}`),
            ]
          : []),
        `  supervisor  ${phase}`,
        `  core        ${core ? `generation ${core.generation} · PID ${core.pid ?? '?'} ` : ''}${core ? (phase === 'checking' ? 'ready' : phase) : 'waiting'}`,
        `  web         ${web} · embedded Vite`,
        `  last        ${row(last) || '—'}`,
        `  log         ${logPath}`,
      ].join('\n'),
    )
  }
  const log = (level: 'info' | 'warn' | 'error', source: string, text: string) => {
    if (closed) return
    text = terminalSafeText(text)
    if (written - checkedAt >= checkEveryBytes || checkedAt === 0) {
      checkedAt = written
      rotate()
    }
    const line = JSON.stringify({ at: new Date().toISOString(), level, source, text }) + '\n'
    try {
      appendFileSync(logPath, line)
      written += Buffer.byteLength(line)
    } catch (error) {
      if (!logFailed) {
        logFailed = true
        render?.clear()
        output.write(`Warning: cannot write detailed log ${logPath}: ${row(String(error))}\n`)
      }
    }
    last = row(`${source}: ${text}`)
    if (!tty || level !== 'info') {
      render?.clear()
      output.write(`[${level}] ${source}: ${text.trimEnd()}\n`)
    }
    draw()
  }
  return {
    log,
    url(value: string) {
      url = value
      draw()
    },
    lifecycle(value: string, child?: { generation: number; pid?: number }) {
      phase = value
      if (child?.generation !== core?.generation || !child) {
        web = 'waiting'
        origins = []
      }
      core = child
      log('info', 'supervisor', value)
    },
    report(message: Exclude<CoreReport, { type: 'teardown' }>) {
      if (message.type === 'log') log(message.level, message.source, message.text)
      else if (message.type === 'web') {
        web = message.state
        log('info', 'web', message.state)
      } else {
        origins = message.origins
        draw()
      }
    },
    close() {
      if (closed) return
      draw()
      render?.done()
      closed = true
    },
  }
}
