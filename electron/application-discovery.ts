import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { WINDOWS_PACKAGED_APP_URI_PREFIX } from './validation'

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
  source: 'start-menu' | 'desktop' | 'registry' | 'packaged'
  iconDataUrl: string | null
}

function isRegistryComponent(displayName: string) {
  return /\b(redistributable|runtime|targeting pack|service pack|hotfix|sdk|driver|update|uninstall|setup|installer)\b/i
    .test(displayName)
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
        if (!displayName || isRegistryComponent(displayName)) continue

        let executablePath: string | null = null
        if (displayIcon) {
          const iconPath = displayIcon.replace(/,\s*-?\d+$/, '').replace(/^"(.*)"$/, '$1')
          if (/\.(exe|com)$/i.test(iconPath) && fs.existsSync(iconPath)) executablePath = iconPath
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

export async function discoverPackagedApplications(): Promise<DiscoveredApplication[]> {
  const script = String.raw`
$ErrorActionPreference = 'Stop'
$startApps = @(Get-StartApps | Where-Object { $_.AppID -match '^[^!]+![^!]+$' })
$packages = @(Get-AppxPackage)
$results = @(
  foreach ($startApp in $startApps) {
    if ($startApp.Name -match '(?i)\b(redistributable|targeting pack|service pack|hotfix)\b') {
      continue
    }

    $identity = $startApp.AppID -split '!', 2
    if ($identity.Length -ne 2) { continue }
    $package = $packages | Where-Object {
      $_.PackageFamilyName -eq $identity[0]
    } | Select-Object -First 1
    if (!$package) { continue }

    $iconDataUrl = $null
    try {
      [xml]$manifest = Get-Content -LiteralPath (
        Join-Path $package.InstallLocation 'AppxManifest.xml'
      ) -Raw
      $application = $manifest.SelectNodes('//*[local-name()="Application"]') |
        Where-Object { $_.GetAttribute('Id') -eq $identity[1] } |
        Select-Object -First 1
      $visualElements = $application.SelectSingleNode('./*[local-name()="VisualElements"]')
      if ($visualElements) {
        $logo = $visualElements.GetAttribute('Square44x44Logo')
        if (!$logo) { $logo = $visualElements.GetAttribute('Square150x150Logo') }
        if ($logo) {
          $logoPath = Join-Path $package.InstallLocation $logo
          $logoBase = [System.IO.Path]::Combine(
            [System.IO.Path]::GetDirectoryName($logoPath),
            [System.IO.Path]::GetFileNameWithoutExtension($logoPath)
          )
          $logoCandidates = @(
            $logoPath,
            ($logoBase + '.scale-200.png'),
            ($logoBase + '.scale-150.png'),
            ($logoBase + '.scale-125.png'),
            ($logoBase + '.scale-100.png'),
            ($logoBase + '.targetsize-48.png'),
            ($logoBase + '.targetsize-32.png'),
            ($logoBase + '.targetsize-16.png')
          )
          $resolvedLogo = $logoCandidates |
            Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } |
            Select-Object -First 1
          if ($resolvedLogo) {
            $iconDataUrl = 'data:image/png;base64,' +
              [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($resolvedLogo))
          }
        }
      }
    } catch {
      $iconDataUrl = $null
    }

    [PSCustomObject]@{
      Name = $startApp.Name
      AppId = $startApp.AppID
      Publisher = $package.Publisher
      IconDataUrl = $iconDataUrl
    }
  }
)
ConvertTo-Json -InputObject $results -Compress -Depth 3
`

  const { stdout } = await execFileAsync('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy',
    'Bypass',
    '-Command',
    script,
  ], { windowsHide: true, timeout: 20_000, maxBuffer: 8 * 1024 * 1024 })

  const trimmed = stdout.trim()
  if (!trimmed) return []
  const parsed = JSON.parse(trimmed) as Array<{
    Name?: string
    AppId?: string
    Publisher?: string
    IconDataUrl?: string | null
  }> | {
    Name?: string
    AppId?: string
    Publisher?: string
    IconDataUrl?: string | null
  }
  const rows = Array.isArray(parsed) ? parsed : [parsed]

  return rows.flatMap((row) => {
    const name = row.Name?.trim()
    const appId = row.AppId?.trim()
    if (!name || !appId || !/^[a-z0-9._-]+![a-z0-9._-]+$/i.test(appId)) return []
    return [{
      name,
      executablePath: null,
      uri: `${WINDOWS_PACKAGED_APP_URI_PREFIX}${appId}`,
      publisher: row.Publisher?.trim() || null,
      description: 'Installed Windows app',
      category: 'Installed',
      arguments: '',
      workingDirectory: null,
      source: 'packaged' as const,
      iconDataUrl: row.IconDataUrl?.startsWith('data:image/') ? row.IconDataUrl : null,
    }]
  })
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

  const [startMenuResults, desktopResults, registryResults, packagedResults] = await Promise.all([
    Promise.all(startMenuDirectories.map((directory) => scanShortcutDirectory(directory, 'start-menu'))),
    Promise.all(desktopDirectories.map((directory) => scanShortcutDirectory(directory, 'desktop'))),
    readRegistryApplications(),
    process.platform === 'win32' ? discoverPackagedApplications() : Promise.resolve([]),
  ])

  const discovered = [
    ...startMenuResults.flat(),
    ...desktopResults.flat(),
    ...registryResults,
    ...packagedResults,
  ]

  const deduplicated = new Map<string, DiscoveredApplication>()
  for (const application of discovered) {
    const key = application.executablePath
      ? path.normalize(application.executablePath).toLowerCase()
      : application.uri?.toLowerCase() ?? application.name.toLowerCase()
    if (!deduplicated.has(key)) deduplicated.set(key, application)
  }

  return [...deduplicated.values()].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  )
}
