import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

export interface DiscoveredApplication {
  name: string
  executablePath: string | null
  uri: string | null
  publisher: string | null
  description: string
  category: string
  arguments: string
  workingDirectory: string | null
  source: 'start-menu' | 'desktop' | 'registry'
  iconDataUrl: string | null
}

function cleanApplicationName(fileName: string) {
  return fileName.replace(/\.(lnk|url)$/i, '').trim()
}

async function resolveShortcut(shortcutPath: string) {
  const escapedPath = shortcutPath.replace(/'/g, "''")
  const script = [
    '$shell = New-Object -ComObject WScript.Shell',
    `$shortcut = $shell.CreateShortcut('${escapedPath}')`,
    '$result = [PSCustomObject]@{',
    '  TargetPath = $shortcut.TargetPath;',
    '  Arguments = $shortcut.Arguments;',
    '  WorkingDirectory = $shortcut.WorkingDirectory',
    '}',
    '$result | ConvertTo-Json -Compress',
  ].join(';')

  try {
    const { stdout } = await execFileAsync('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      script,
    ], { windowsHide: true, timeout: 10_000 })
    const result = JSON.parse(stdout.trim()) as {
      TargetPath?: string
      Arguments?: string
      WorkingDirectory?: string
    }
    return {
      targetPath: result.TargetPath?.trim() || null,
      arguments: result.Arguments?.trim() || '',
      workingDirectory: result.WorkingDirectory?.trim() || null,
    }
  } catch {
    return { targetPath: null, arguments: '', workingDirectory: null }
  }
}

async function scanShortcutDirectory(directory: string, source: 'start-menu' | 'desktop') {
  if (!fs.existsSync(directory)) return []

  const discovered: DiscoveredApplication[] = []
  const pendingDirectories = [directory]

  while (pendingDirectories.length > 0 && pendingDirectories.length < 200) {
    const current = pendingDirectories.shift()!
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(current, { withFileTypes: true })
    } catch {
      continue
    }

    for (const entry of entries) {
      const fullPath = path.join(current, entry.name)
      if (entry.isDirectory()) {
        pendingDirectories.push(fullPath)
      } else if (/\.lnk$/i.test(entry.name)) {
        const shortcut = await resolveShortcut(fullPath)
        if (shortcut.targetPath) {
          const executablePath = shortcut.targetPath
          if (/\.(exe|com|bat|cmd)$/i.test(executablePath) || fs.existsSync(executablePath)) {
            discovered.push({
              name: cleanApplicationName(entry.name),
              executablePath,
              uri: null,
              publisher: null,
              description: '',
              category: 'Discovered',
              arguments: shortcut.arguments,
              workingDirectory: shortcut.workingDirectory,
              source,
              iconDataUrl: null,
            })
          }
        }
      }
    }
  }

  return discovered
}

async function readRegistryApplications() {
  const roots = [
    ['HKLM', 'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall'],
    ['HKLM', 'HKLM\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall'],
    ['HKCU', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall'],
  ] as const
  const discovered: DiscoveredApplication[] = []

  for (const [, registryKey] of roots) {
    try {
      const { stdout } = await execFileAsync('reg.exe', [
        'query',
        registryKey,
        '/s',
      ], { windowsHide: true, timeout: 20_000 })

      const entries = stdout.split(/(?=HKEY)/g)
      for (const entry of entries) {
        const displayName = entry.match(/^\s*DisplayName\s+REG_(?:SZ|EXPAND_SZ)\s+(.+)$/m)?.[1]?.trim()
        const installLocation = entry.match(/^\s*InstallLocation\s+REG_(?:SZ|EXPAND_SZ)\s+(.+)$/m)?.[1]?.trim()
        const displayIcon = entry.match(/^\s*DisplayIcon\s+REG_(?:SZ|EXPAND_SZ)\s+(.+)$/m)?.[1]?.trim()
        const publisher = entry.match(/^\s*Publisher\s+REG_(?:SZ|EXPAND_SZ)\s+(.+)$/m)?.[1]?.trim() || null
        if (!displayName) continue

        let executablePath: string | null = null
        if (displayIcon) {
          const iconPath = displayIcon.replace(/,\s*-?\d+$/, '').replace(/^"(.*)"$/, '$1')
          if (/\.(exe|com)$/i.test(iconPath)) executablePath = iconPath
        }
        if (!executablePath && installLocation) {
          const candidates = fs.existsSync(installLocation)
            ? fs.readdirSync(installLocation, { withFileTypes: true })
              .filter((item) => item.isFile() && /\.(exe|com)$/i.test(item.name))
              .slice(0, 1)
            : []
          if (candidates[0]) executablePath = path.join(installLocation, candidates[0].name)
        }
        if (!executablePath) continue

        discovered.push({
          name: displayName,
          executablePath,
          uri: null,
          publisher,
          description: '',
          category: 'Installed',
          arguments: '',
          workingDirectory: installLocation || null,
          source: 'registry',
          iconDataUrl: null,
        })
      }
    } catch {
      // Registry roots may be unavailable depending on Windows permissions.
    }
  }

  return discovered
}

export async function discoverApplications() {
  const startMenuDirectories = [
    path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
  ]
  const desktopDirectories = [
    app.getPath('desktop'),
    path.join(app.getPath('home'), 'Desktop'),
  ]

  const [startMenuResults, desktopResults, registryResults] = await Promise.all([
    Promise.all(startMenuDirectories.map((directory) => scanShortcutDirectory(directory, 'start-menu'))),
    Promise.all(desktopDirectories.map((directory) => scanShortcutDirectory(directory, 'desktop'))),
    readRegistryApplications(),
  ])

  const discovered = [
    ...startMenuResults.flat(),
    ...desktopResults.flat(),
    ...registryResults,
  ]

  const deduplicated = new Map<string, DiscoveredApplication>()
  for (const application of discovered) {
    const key = application.executablePath
      ? path.normalize(application.executablePath).toLowerCase()
      : application.name.toLowerCase()
    if (!deduplicated.has(key)) deduplicated.set(key, application)
  }

  return [...deduplicated.values()].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  )
}
