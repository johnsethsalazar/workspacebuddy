import { execFile } from 'node:child_process'
import path from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

export interface OpenApplication {
  name: string
  executablePath: string
  windowTitle: string
  processId: number
}

type PowerShellApplication = {
  Name?: unknown
  ProcessName?: unknown
  ExecutablePath?: unknown
  Path?: unknown
  WindowTitle?: unknown
  MainWindowTitle?: unknown
  ProcessId?: unknown
  Id?: unknown
  name?: unknown
  executablePath?: unknown
  windowTitle?: unknown
  processId?: unknown
}

export function normalizeOpenApplications(
  output: unknown,
  currentProcessId = process.pid,
): OpenApplication[] {
  const rows = Array.isArray(output) ? output : output ? [output] : []
  const deduplicated = new Map<string, OpenApplication>()

  for (const value of rows) {
    if (!value || typeof value !== 'object') continue
    const row = value as PowerShellApplication
    const nameValue = row.Name ?? row.ProcessName ?? row.name
    const pathValue = row.ExecutablePath ?? row.Path ?? row.executablePath
    const titleValue = row.WindowTitle ?? row.MainWindowTitle ?? row.windowTitle
    const pidValue = row.ProcessId ?? row.Id ?? row.processId
    const name = typeof nameValue === 'string' ? nameValue.trim() : ''
    const executablePath = typeof pathValue === 'string' ? pathValue.trim() : ''
    const windowTitle = typeof titleValue === 'string' ? titleValue.trim() : ''
    const processId = typeof pidValue === 'number' ? pidValue : Number(pidValue)

    if (!name || !Number.isInteger(processId) || processId === currentProcessId) continue

    const key = executablePath
      ? path.normalize(executablePath).toLowerCase()
      : name.toLowerCase()
    if (!deduplicated.has(key)) {
      deduplicated.set(key, {
        name,
        executablePath,
        windowTitle: windowTitle || name,
        processId,
      })
    }
  }

  return [...deduplicated.values()].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  )
}

export async function captureOpenApplications(): Promise<OpenApplication[]> {
  const script = [
    "$ErrorActionPreference = 'Stop'",
    '$processes = Get-Process -ErrorAction Stop',
    '$apps = foreach ($process in $processes) {',
    '  if ($process.MainWindowHandle -ne 0 -and $process.MainWindowTitle) {',
    '    [PSCustomObject]@{',
    '      Name = $process.ProcessName',
    '      ExecutablePath = $process.Path',
    '      WindowTitle = $process.MainWindowTitle',
    '      ProcessId = $process.Id',
    '    }',
    '  }',
    '}',
    '$apps | ConvertTo-Json -Compress',
  ].join('\n')

  try {
    const { stdout } = await execFileAsync('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      script,
    ], { windowsHide: true, timeout: 15_000, maxBuffer: 1024 * 1024 })

    const trimmed = stdout.trim()
    if (!trimmed) return []
    return normalizeOpenApplications(JSON.parse(trimmed))
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new Error(`Unable to capture open applications: ${detail}`)
  }
}
