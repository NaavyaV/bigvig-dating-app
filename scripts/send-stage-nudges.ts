import { readFileSync } from 'node:fs'
import { notifyByStage, type NudgeStage } from '../worker/stage-nudge'

function loadDevVars() {
  const env: Record<string, string> = {}
  for (const line of readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8').split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue
    const idx = trimmed.indexOf('=')
    env[trimmed.slice(0, idx)] = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, '')
  }
  return env
}

const onlyArg = process.argv.find((a) => a.startsWith('--only='))
const only = onlyArg
  ? (onlyArg.slice('--only='.length).split(',').filter(Boolean) as NudgeStage[])
  : undefined
const dryRun = process.argv.includes('--dry-run')

const env = loadDevVars()
const summary = await notifyByStage(
  env as unknown as Parameters<typeof notifyByStage>[0],
  { dryRun, only },
)
console.log(JSON.stringify(summary, null, 2))
if (summary.errors.length) process.exitCode = 1
