import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { getWindowsPackagedApplicationId, WINDOWS_PACKAGED_APP_URI_PREFIX } from './validation'

const execFileAsync = promisify(execFile)

const accessibilityTabHelpers = String.raw`
function Normalize-TabTitle([string]$title) {
  $normalized = [regex]::Replace($title, '\s+', ' ').Trim()
  return [regex]::Replace(
    $normalized,
    '\s+-\s+(?:high\s+)?memory usage\s+-\s+[\d.]+\s*(?:kb|mb|gb)\s*$',
    '',
    [System.Text.RegularExpressions.RegexOptions]::IgnoreCase
  ).Trim()
}
function Get-ApplicationTabItems($windowElement, [string]$processName) {
  $tabCondition = [System.Windows.Automation.PropertyCondition]::new(
    [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
    [System.Windows.Automation.ControlType]::TabItem
  )
  $items = $windowElement.FindAll(
    [System.Windows.Automation.TreeScope]::Descendants,
    $tabCondition
  )
  $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
  $actualTabs = @(
    for ($index = 0; $index -lt $items.Count; $index++) {
      $item = $items[$index]
      $parent = $walker.GetParent($item)
      if ($processName -in @('chrome', 'msedge', 'brave', 'vivaldi', 'opera')) {
        if ($parent.Current.ControlType -eq [System.Windows.Automation.ControlType]::Tab -and
          $parent.Current.ClassName -eq 'TabContainer') { $item }
      } elseif ($processName -eq 'notepad') {
        if ($parent.Current.AutomationId -eq 'TabListView') { $item }
      } else {
        $item
      }
    }
  )
  return $actualTabs
}
`

function cleanDisplayText(value: unknown): string {
  return typeof value === 'string'
    ? value.replace(/[\u0000-\u001F]/g, ' ').replace(/\s+/g, ' ').trim()
    : ''
}

function normalizeAccessibleTabTitle(value: unknown): string {
  return cleanDisplayText(value)
    .replace(/\s+-\s+(?:high\s+)?memory usage\s+-\s+[\d.]+\s*(?:kb|mb|gb)\s*$/i, '')
    .trim()
}

function escapeRawJsonControlCharacters(json: string): string {
  let insideString = false
  let escaped = false
  let output = ''

  for (const character of json) {
    if (insideString && escaped) {
      output += character
      escaped = false
      continue
    }
    if (insideString && character === '\\') {
      output += character
      escaped = true
      continue
    }
    if (character === '"') {
      insideString = !insideString
      output += character
      continue
    }
    if (insideString && character.charCodeAt(0) < 0x20) {
      output += `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`
      continue
    }
    output += character
  }

  return output
}

export interface OpenApplication {
  name: string
  executablePath: string
  uri: string | null
  windowTitle: string
  processId: number
  windowHandle: string
  iconDataUrl: string | null
  tabTitles: string[]
  tabCaptureError: string | null
}

export interface OpenApplicationActivation {
  success: boolean
  message: string
}

export async function activateOpenApplication(
  processId: number,
  windowHandle: string,
  tabIndex?: number,
  tabTitle?: string,
): Promise<OpenApplicationActivation> {
  if (!Number.isSafeInteger(processId) || processId < 1) {
    throw new Error('Invalid application process ID')
  }
  if (!/^(?:0x[0-9a-f]+|\d+)$/i.test(windowHandle)) {
    throw new Error('Invalid application window handle')
  }
  if (tabIndex !== undefined && (!Number.isInteger(tabIndex) || tabIndex < 0)) {
    throw new Error('Invalid application tab index')
  }
  if (tabTitle !== undefined && (
    typeof tabTitle !== 'string' ||
    tabTitle.length > 4096 ||
    cleanDisplayText(tabTitle).length === 0
  )) {
    throw new Error('Invalid application tab title')
  }
  if (tabIndex !== undefined && tabTitle === undefined) {
    throw new Error('A tab title is required when activating a tab')
  }
  const windowHandleExpression = /^0x/i.test(windowHandle)
    ? `[IntPtr]([Int64]::Parse('${windowHandle.substring(2)}', [System.Globalization.NumberStyles]::AllowHexSpecifier))`
    : `[IntPtr]([Int64]${windowHandle})`
  const expectedTabTitle = tabTitle === undefined
    ? null
    : Buffer.from(tabTitle, 'utf8').toString('base64')

  const script = `
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding -ArgumentList $false
[Console]::OutputEncoding = $utf8
$OutputEncoding = $utf8
trap {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Threading;
public static class WorkspaceBuddyWindowActivation {
  [DllImport("user32.dll")]
  public static extern bool IsWindow(IntPtr window);
  [DllImport("user32.dll")]
  public static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
  [DllImport("user32.dll")]
  public static extern bool SetForegroundWindow(IntPtr window);
  [DllImport("user32.dll")]
  public static extern bool ShowWindowAsync(IntPtr window, int command);
  [DllImport("user32.dll")]
  public static extern bool BringWindowToTop(IntPtr window);
  [DllImport("user32.dll")]
  public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")]
  public static extern void SwitchToThisWindow(IntPtr window, bool altTab);
  [DllImport("kernel32.dll")]
  public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")]
  public static extern bool AttachThreadInput(uint attach, uint attachTo, bool attachInput);
  [DllImport("user32.dll")]
  public static extern IntPtr SetFocus(IntPtr window);
  [DllImport("user32.dll")]
  public static extern IntPtr SetActiveWindow(IntPtr window);
  public static bool Activate(IntPtr window) {
    ShowWindowAsync(window, 9);
    uint windowProcessId;
    uint targetThread = GetWindowThreadProcessId(window, out windowProcessId);
    IntPtr foreground = GetForegroundWindow();
    uint foregroundProcessId;
    uint foregroundThread = foreground == IntPtr.Zero
      ? 0
      : GetWindowThreadProcessId(foreground, out foregroundProcessId);
    uint currentThread = GetCurrentThreadId();
    bool attachedForeground = foregroundThread != 0 && foregroundThread != currentThread &&
      AttachThreadInput(currentThread, foregroundThread, true);
    bool attachedTarget = targetThread != 0 && targetThread != currentThread &&
      AttachThreadInput(currentThread, targetThread, true);
    try {
      for (int attempt = 0; attempt < 5; attempt++) {
        BringWindowToTop(window);
        SetForegroundWindow(window);
        SetActiveWindow(window);
        SetFocus(window);
        if (GetForegroundWindow() == window) return true;
        Thread.Sleep(100);
      }
      SwitchToThisWindow(window, true);
      Thread.Sleep(100);
      return GetForegroundWindow() == window;
    } finally {
      if (attachedTarget) AttachThreadInput(currentThread, targetThread, false);
      if (attachedForeground) AttachThreadInput(currentThread, foregroundThread, false);
    }
  }
}
'@ -ErrorAction Stop
$windowHandle = ${windowHandleExpression}
if (-not [WorkspaceBuddyWindowActivation]::IsWindow($windowHandle)) {
  throw 'The selected window is no longer open.'
}
$actualProcessId = 0
[void][WorkspaceBuddyWindowActivation]::GetWindowThreadProcessId($windowHandle, [ref]$actualProcessId)
if ($actualProcessId -ne ${processId}) {
  throw 'The selected window is no longer owned by that application.'
}
[void][WorkspaceBuddyWindowActivation]::ShowWindowAsync($windowHandle, 9)
Start-Sleep -Milliseconds 100
$window = [System.Windows.Automation.AutomationElement]::FromHandle($windowHandle)
if ($null -eq $window) { throw 'Windows accessibility could not access the selected window.' }
if (-not [WorkspaceBuddyWindowActivation]::IsWindow($windowHandle)) {
  throw 'The selected window closed before it could be activated.'
}
$message = 'Window activated.'
${tabIndex === undefined ? '' : `
${accessibilityTabHelpers}
$processName = (Get-Process -Id ${processId} -ErrorAction Stop).ProcessName
$tabs = @(Get-ApplicationTabItems $window $processName)
$tab = $null
$requestedTabTitle = Normalize-TabTitle ([System.Text.Encoding]::UTF8.GetString(
  [Convert]::FromBase64String('${expectedTabTitle ?? ''}')
))
if (${tabIndex} -lt $tabs.Count) {
  $indexedTitle = Normalize-TabTitle ([string]$tabs[${tabIndex}].Current.Name)
  if ($indexedTitle -ieq $requestedTabTitle) { $tab = $tabs[${tabIndex}] }
}
if ($null -eq $tab) {
  $matchingTabs = @(
    for ($index = 0; $index -lt $tabs.Count; $index++) {
      $currentTitle = Normalize-TabTitle ([string]$tabs[$index].Current.Name)
      if ($currentTitle -ieq $requestedTabTitle) { $tabs[$index] }
    }
  )
  if ($matchingTabs.Count -eq 1) {
    $tab = $matchingTabs[0]
  } elseif ($matchingTabs.Count -gt 1) {
    throw 'Several tabs have the same title, and the original tab position changed.'
  } else {
    throw 'The requested tab is no longer available in this window.'
  }
}
$selected = $false
try {
  $pattern = $null
  if ($tab.TryGetCurrentPattern(
    [System.Windows.Automation.SelectionItemPattern]::Pattern,
    [ref]$pattern
  )) {
    ([System.Windows.Automation.SelectionItemPattern]$pattern).Select()
    $selected = $true
  }
} catch {}
if (-not $selected) {
  try {
    $pattern = $null
    if ($tab.TryGetCurrentPattern(
      [System.Windows.Automation.InvokePattern]::Pattern,
      [ref]$pattern
    )) {
      ([System.Windows.Automation.InvokePattern]$pattern).Invoke()
      $selected = $true
    }
  } catch {}
}
if (-not $selected) { throw 'Windows accessibility cannot activate that tab.' }
Start-Sleep -Milliseconds 150
if (-not [bool]$tab.GetCurrentPropertyValue(
  [System.Windows.Automation.SelectionItemPattern]::IsSelectedProperty
)) {
  throw 'Windows did not select the requested tab.'
}
try { $tab.SetFocus() } catch {}
$message = 'Tab activated.'
`}
$activated = [WorkspaceBuddyWindowActivation]::Activate($windowHandle)
if (-not $activated) { throw 'Windows did not allow the selected window to be brought to the foreground.' }
[PSCustomObject]@{ Success = $true; Message = $message } | ConvertTo-Json -Compress
`

  try {
    const { stdout } = await execFileAsync('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      script,
    ], { windowsHide: true, timeout: 10_000, maxBuffer: 1024 * 1024 })
    const result = JSON.parse(stdout.trim()) as { Success?: unknown; Message?: unknown }
    if (result.Success !== true || typeof result.Message !== 'string') {
      throw new Error('Windows could not activate the selected application.')
    }
    return { success: true, message: result.Message }
  } catch (error) {
    const processError = error as Error & { stderr?: string }
    const detail = processError.stderr?.trim().split(/\r?\n/).filter(Boolean).pop()
    if (detail) throw new Error(`Unable to activate the selected window: ${detail}`)
    const message = error instanceof Error ? error.message : String(error)
    if (/timed out/i.test(message)) {
      throw new Error('Unable to activate the selected window: Windows accessibility timed out.')
    }
    throw new Error('Unable to activate the selected window. It may have closed or Windows may have blocked the activation.')
  }
}

type PowerShellWindow = {
  Name?: unknown
  ProcessName?: unknown
  DisplayName?: unknown
  ExecutablePath?: unknown
  Uri?: unknown
  Path?: unknown
  WindowTitle?: unknown
  ProcessId?: unknown
  WindowHandle?: unknown
  IconDataUrl?: unknown
  TabTitles?: unknown
  TabCaptureError?: unknown
  name?: unknown
  executablePath?: unknown
  uri?: unknown
  windowTitle?: unknown
  processId?: unknown
  windowHandle?: unknown
  iconDataUrl?: unknown
  tabTitles?: unknown
  tabCaptureError?: unknown
}

export function normalizeOpenApplications(
  output: unknown,
  currentProcessId = process.pid,
): OpenApplication[] {
  const rows = Array.isArray(output) ? output : output ? [output] : []
  const windows: OpenApplication[] = []

  for (const [index, value] of rows.entries()) {
    if (!value || typeof value !== 'object') continue
    const row = value as PowerShellWindow
    const nameValue = row.Name ?? row.DisplayName ?? row.ProcessName ?? row.name
    const pathValue = row.ExecutablePath ?? row.Path ?? row.executablePath
    const uriValue = row.Uri ?? row.uri
    const titleValue = row.WindowTitle ?? row.windowTitle
    const pidValue = row.ProcessId ?? row.processId
    const handleValue = row.WindowHandle ?? row.windowHandle
    const iconValue = row.IconDataUrl ?? row.iconDataUrl
    const tabTitlesValue = row.TabTitles ?? row.tabTitles
    const tabCaptureErrorValue = row.TabCaptureError ?? row.tabCaptureError
    const name = cleanDisplayText(nameValue)
    const executablePath = cleanDisplayText(pathValue)
    const uriCandidate = cleanDisplayText(uriValue)
    const packagedAppId = getWindowsPackagedApplicationId(uriCandidate)
    const uri = packagedAppId
      ? `${WINDOWS_PACKAGED_APP_URI_PREFIX}${packagedAppId}`
      : null
    const windowTitle = cleanDisplayText(titleValue)
    const processId = typeof pidValue === 'number' ? pidValue : Number(pidValue)

    if (!name || !Number.isInteger(processId) || processId === currentProcessId) continue

    windows.push({
      name,
      executablePath,
      uri,
      windowTitle: windowTitle || name,
      processId,
      windowHandle: typeof handleValue === 'string' || typeof handleValue === 'number'
        ? String(handleValue)
        : String(index),
      iconDataUrl: typeof iconValue === 'string' && iconValue.startsWith('data:image/')
        ? iconValue
        : null,
      tabTitles: Array.isArray(tabTitlesValue)
        ? tabTitlesValue.filter((title): title is string =>
          typeof title === 'string' && Boolean(cleanDisplayText(title)),
        ).map(normalizeAccessibleTabTitle)
        : [],
      tabCaptureError: cleanDisplayText(tabCaptureErrorValue)
        ? cleanDisplayText(tabCaptureErrorValue)
        : null,
    })
  }

  return windows.sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
      || a.windowTitle.localeCompare(b.windowTitle, undefined, { sensitivity: 'base' }),
  )
}

export async function captureOpenApplications(): Promise<OpenApplication[]> {
  const script = `
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding -ArgumentList $false
[Console]::OutputEncoding = $utf8
$OutputEncoding = $utf8
$excludedProcessId = ${process.pid}
$csharp = @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public sealed class WorkspaceBuddyWindow {
    public string WindowHandle { get; set; }
    public int ProcessId { get; set; }
    public string WindowTitle { get; set; }
    public long IconHandle { get; set; }
    public bool AppWindow { get; set; }
}

public static class WorkspaceBuddyTaskbarWindows {
    private const int GWL_EXSTYLE = -20;
    private const int GW_OWNER = 4;
    private const int WS_EX_TOOLWINDOW = 0x00000080;
    private const int WS_EX_APPWINDOW = 0x00040000;
    private const uint WM_GETICON = 0x007F;
    private const uint ICON_SMALL2 = 2;
    private const uint ICON_BIG = 0;
    private const uint SMTO_ABORTIFHUNG = 0x0002;

    private delegate bool EnumWindowsProc(IntPtr window, IntPtr parameter);

    [DllImport("user32.dll")]
    private static extern bool EnumWindows(EnumWindowsProc callback, IntPtr parameter);
    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")]
    private static extern IntPtr GetWindow(IntPtr window, uint command);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongW")]
    private static extern int GetWindowLong(IntPtr window, int index);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowText(IntPtr window, StringBuilder text, int maxCount);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowTextLength(IntPtr window);
    [DllImport("dwmapi.dll")]
    private static extern int DwmGetWindowAttribute(
        IntPtr window, int attribute, out int value, int size);
    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
    [DllImport("user32.dll", EntryPoint = "SendMessageTimeoutW", SetLastError = true)]
    private static extern IntPtr SendMessageTimeout(
        IntPtr window, uint message, IntPtr wParam, IntPtr lParam,
        uint flags, uint timeout, out IntPtr result);

    private static long GetWindowIcon(IntPtr window) {
        IntPtr result;
        if (SendMessageTimeout(window, WM_GETICON, new IntPtr(ICON_SMALL2),
            IntPtr.Zero, SMTO_ABORTIFHUNG, 200, out result) != IntPtr.Zero &&
            result != IntPtr.Zero) {
            return result.ToInt64();
        }
        if (SendMessageTimeout(window, WM_GETICON, new IntPtr(ICON_BIG),
            IntPtr.Zero, SMTO_ABORTIFHUNG, 200, out result) != IntPtr.Zero) {
            return result.ToInt64();
        }
        return 0;
    }

    public static WorkspaceBuddyWindow[] Enumerate(int excludedProcessId) {
        var windows = new List<WorkspaceBuddyWindow>();
        EnumWindows(delegate(IntPtr window, IntPtr parameter) {
            if (!IsWindowVisible(window)) return true;

            int extendedStyle = GetWindowLong(window, GWL_EXSTYLE);
            bool appWindow = (extendedStyle & WS_EX_APPWINDOW) != 0;
            bool toolWindow = (extendedStyle & WS_EX_TOOLWINDOW) != 0;
            bool hasOwner = GetWindow(window, GW_OWNER) != IntPtr.Zero;
            if (!appWindow && (toolWindow || hasOwner)) return true;

            int cloaked;
            if (DwmGetWindowAttribute(window, 14, out cloaked, sizeof(int)) == 0 &&
                cloaked != 0) return true;

            uint processId;
            GetWindowThreadProcessId(window, out processId);
            if (processId == 0 || processId == excludedProcessId) return true;

            int titleLength = GetWindowTextLength(window);
            var title = new StringBuilder(Math.Max(titleLength + 1, 2));
            GetWindowText(window, title, title.Capacity);
            windows.Add(new WorkspaceBuddyWindow {
                WindowHandle = window.ToInt64().ToString(),
                ProcessId = (int)processId,
                WindowTitle = title.ToString(),
                IconHandle = GetWindowIcon(window),
                AppWindow = appWindow
            });
            return true;
        }, IntPtr.Zero);
        return windows.ToArray();
    }
}
'@
Add-Type -TypeDefinition $csharp -ErrorAction Stop
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$startApps = @(Get-StartApps -ErrorAction SilentlyContinue)
$appxPackages = @(Get-AppxPackage -ErrorAction SilentlyContinue)
$uwpCache = @{}

${accessibilityTabHelpers}

function Convert-IconToDataUrl($icon) {
  if ($null -eq $icon) { return $null }
  $bitmap = $null
  $stream = $null
  try {
    $bitmap = $icon.ToBitmap()
    $stream = New-Object System.IO.MemoryStream
    $bitmap.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
    return 'data:image/png;base64,' + [Convert]::ToBase64String($stream.ToArray())
  } catch {
    return $null
  } finally {
    if ($bitmap) { $bitmap.Dispose() }
    if ($stream) { $stream.Dispose() }
  }
}

$iconCache = @{}
$apps = @(
  foreach ($window in [WorkspaceBuddyTaskbarWindows]::Enumerate($excludedProcessId)) {
    $process = Get-Process -Id $window.ProcessId -ErrorAction SilentlyContinue
    if (!$process) { continue }
    if ($process.ProcessName -in @(
      'TextInputHost',
      'ShellExperienceHost',
      'StartMenuExperienceHost',
      'SearchHost',
      'SearchApp',
      'Widgets',
      'LockApp'
    )) { continue }
    if (!$window.WindowTitle.Trim() -and !$window.AppWindow) { continue }

    $executablePath = $process.Path
    $name = $process.ProcessName
    if ($executablePath) {
      $version = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($executablePath)
      if ($version.ProductName) {
        $name = $version.ProductName
      } elseif ($version.FileDescription) {
        $name = $version.FileDescription
      }
    }
    if ($process.ProcessName -eq 'ApplicationFrameHost' -and $window.WindowTitle) {
      $name = $window.WindowTitle
    } elseif ($process.ProcessName -eq 'explorer' -and $window.WindowTitle) {
      $name = 'File Explorer'
    }

    $uwpIconDataUrl = $null
    $launchUri = $null
    if ($process.ProcessName -eq 'ApplicationFrameHost' -and $window.WindowTitle) {
      $startApp = $startApps | Where-Object { $_.Name -eq $window.WindowTitle } | Select-Object -First 1
      if ($startApp -and $startApp.AppID -match '^[a-z0-9._-]+![a-z0-9._-]+$') {
        $appId = $startApp.AppID
        $launchUri = '${WINDOWS_PACKAGED_APP_URI_PREFIX}' + $appId
        if (!$uwpCache.ContainsKey($appId)) {
          $metadata = [PSCustomObject]@{ Name = $startApp.Name; IconDataUrl = $null }
          $identity = $appId -split '!', 2
          if ($identity.Length -eq 2) {
            $package = $appxPackages | Where-Object {
              $_.PackageFamilyName -eq $identity[0]
            } | Select-Object -First 1
            if ($package) {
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
                      $bytes = [System.IO.File]::ReadAllBytes($resolvedLogo)
                      $metadata.IconDataUrl = 'data:image/png;base64,' +
                        [Convert]::ToBase64String($bytes)
                    }
                  }
                }
              } catch {
                $metadata.IconDataUrl = $null
              }
            }
          }
          $uwpCache[$appId] = $metadata
        }
        $uwpMetadata = $uwpCache[$appId]
        if ($uwpMetadata.Name) { $name = $uwpMetadata.Name }
        $uwpIconDataUrl = $uwpMetadata.IconDataUrl
      }
    }

    $iconCacheKey = if ($uwpIconDataUrl) {
      'app:' + $startApp.AppID
    } elseif ($window.IconHandle) {
      'window:' + $window.IconHandle
    } else {
      'path:' + $executablePath
    }
    if (!$iconCache.ContainsKey($iconCacheKey)) {
      $iconDataUrl = $null
      if ($uwpIconDataUrl) {
        $iconDataUrl = $uwpIconDataUrl
      } elseif ($window.IconHandle) {
        $windowIcon = [System.Drawing.Icon]::FromHandle([IntPtr]([Int64]$window.IconHandle))
        $iconDataUrl = Convert-IconToDataUrl $windowIcon
      }
      if (!$iconDataUrl -and $executablePath) {
        $fileIcon = [System.Drawing.Icon]::ExtractAssociatedIcon($executablePath)
        $iconDataUrl = Convert-IconToDataUrl $fileIcon
        if ($fileIcon) { $fileIcon.Dispose() }
      }
      $iconCache[$iconCacheKey] = $iconDataUrl
    }

    $tabTitles = @()
    $tabCaptureError = $null
    try {
      $windowElement = [System.Windows.Automation.AutomationElement]::FromHandle(
        [IntPtr]([Int64]$window.WindowHandle)
      )
      if ($null -eq $windowElement) { throw 'Windows accessibility returned no window element.' }
      $tabItems = @(Get-ApplicationTabItems $windowElement $process.ProcessName)
      $tabTitles = @(
        for ($tabIndex = 0; $tabIndex -lt $tabItems.Count; $tabIndex++) {
          $tabTitle = Normalize-TabTitle ([string]$tabItems[$tabIndex].Current.Name)
          if ($tabTitle -and $tabTitle.Trim()) {
            $tabTitle.Trim()
          }
        }
      )
    } catch {
      $tabCaptureError = $_.Exception.Message
    }

    $launchPath = $executablePath
    if ($process.ProcessName -eq 'ApplicationFrameHost') { $launchPath = '' }
    [PSCustomObject]@{
      Name = $name
      ExecutablePath = $launchPath
      Uri = $launchUri
      WindowTitle = $window.WindowTitle
      ProcessId = $window.ProcessId
      WindowHandle = $window.WindowHandle
      IconDataUrl = $iconCache[$iconCacheKey]
      TabTitles = @($tabTitles)
      TabCaptureError = $tabCaptureError
      ProcessName = $process.ProcessName
    }
  }
)
$regularWindowTitles = @{}
foreach ($app in $apps) {
  if ($app.ProcessName -ne 'ApplicationFrameHost' -and $app.WindowTitle) {
    $regularWindowTitles[$app.WindowTitle.Trim().ToLowerInvariant()] = $true
  }
}
$apps = @($apps | Where-Object {
  $_.ProcessName -ne 'ApplicationFrameHost' -or
    !$regularWindowTitles.ContainsKey($_.WindowTitle.Trim().ToLowerInvariant())
})
ConvertTo-Json -InputObject $apps -Compress -Depth 3
`

  try {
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
    return normalizeOpenApplications(JSON.parse(escapeRawJsonControlCharacters(trimmed)))
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new Error(`Unable to capture taskbar applications: ${detail}`)
  }
}
