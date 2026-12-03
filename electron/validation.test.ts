import { describe, expect, it } from 'vitest'
import { normalizeOpenApplications } from './open-app-snapshot'
import {
  getWindowsPackagedApplicationId,
  isValidApplicationUri,
  isValidScheduleTime,
  isValidWebsiteUrl,
  normalizeDuplicateKey,
  parseLaunchArguments,
  validateBackupSnapshot,
} from './validation'

describe('open application snapshots', () => {
  it('keeps taskbar windows distinct even when they share an executable and process', () => {
    expect(normalizeOpenApplications([
      {
        Name: 'Google Chrome',
        ExecutablePath: 'C:\\Apps\\Chrome\\chrome.exe',
        WindowTitle: 'First window',
        ProcessId: 20,
        WindowHandle: '1001',
        IconDataUrl: 'data:image/png;base64,abc',
      },
      {
        Name: 'Google Chrome',
        ExecutablePath: 'C:\\Apps\\Chrome\\chrome.exe',
        WindowTitle: 'Second window',
        ProcessId: 20,
        WindowHandle: '1002',
      },
      {
        Name: 'WorkSpace Buddy',
        ExecutablePath: 'C:\\Apps\\WorkspaceBuddy.exe',
        WindowTitle: 'WorkSpace Buddy',
        ProcessId: 10,
        WindowHandle: '1003',
      },
    ], 10)).toEqual([
      {
        name: 'Google Chrome',
        executablePath: 'C:\\Apps\\Chrome\\chrome.exe',
        uri: null,
        windowTitle: 'First window',
        processId: 20,
        windowHandle: '1001',
        iconDataUrl: 'data:image/png;base64,abc',
        tabTitles: [],
        tabCaptureError: null,
      },
      {
        name: 'Google Chrome',
        executablePath: 'C:\\Apps\\Chrome\\chrome.exe',
        uri: null,
        windowTitle: 'Second window',
        processId: 20,
        windowHandle: '1002',
        iconDataUrl: null,
        tabTitles: [],
        tabCaptureError: null,
      },
    ])
  })

  it('uses a display-name fallback when a window has no title', () => {
    expect(normalizeOpenApplications({
      Name: 'SomeApp',
      WindowTitle: '',
      ProcessId: 20,
      WindowHandle: '2001',
    }, 10)).toEqual([
      {
        name: 'SomeApp',
        executablePath: '',
        uri: null,
        windowTitle: 'SomeApp',
        processId: 20,
        windowHandle: '2001',
        iconDataUrl: null,
        tabTitles: [],
        tabCaptureError: null,
      },
    ])
  })
})

describe('launch validation', () => {
  it('accepts HTTP and HTTPS website URLs', () => {
    expect(isValidWebsiteUrl('https://example.com/path')).toBe(true)
    expect(isValidWebsiteUrl('http://localhost:5173')).toBe(true)
  })

  it('rejects unsafe or malformed website targets', () => {
    expect(isValidWebsiteUrl('file:///C:/private.txt')).toBe(false)
    expect(isValidWebsiteUrl('javascript:alert(1)')).toBe(false)
    expect(isValidWebsiteUrl('not-a-url')).toBe(false)
  })

  it('accepts application protocols but rejects command text', () => {
    expect(isValidApplicationUri('ms-settings:')).toBe(true)
    expect(isValidApplicationUri('mailto:user@example.com')).toBe(true)
    expect(isValidApplicationUri('powershell.exe -Command whoami')).toBe(false)
  })

  it('accepts only well-formed packaged-app identities', () => {
    const uri = 'workspacebuddy-appx:91750D7E.Slack_8she8kybcnzg4!Slack'
    expect(isValidApplicationUri(uri)).toBe(true)
    expect(getWindowsPackagedApplicationId(uri)).toBe('91750D7E.Slack_8she8kybcnzg4!Slack')
    expect(isValidApplicationUri('workspacebuddy-appx:explorer.exe')).toBe(false)
    expect(getWindowsPackagedApplicationId('workspacebuddy-appx:explorer.exe')).toBeNull()
  })

  it('parses quoted launch arguments', () => {
    expect(parseLaunchArguments('--project "C:\\My Project" --mode fast')).toEqual([
      '--project',
      'C:\\My Project',
      '--mode',
      'fast',
    ])
  })
})

describe('schedules and duplicates', () => {
  it('validates 24-hour schedule times', () => {
    expect(isValidScheduleTime('08:30')).toBe(true)
    expect(isValidScheduleTime('23:59')).toBe(true)
    expect(isValidScheduleTime('24:00')).toBe(false)
    expect(isValidScheduleTime('8:30')).toBe(false)
  })

  it('creates stable duplicate keys', () => {
    expect(normalizeDuplicateKey('Website', ' HTTPS://Example.com/ '))
      .toBe('website::https://example.com/')
  })
})

describe('backup validation', () => {
  it('accepts a complete version 1 backup', () => {
    expect(validateBackupSnapshot({
      format: 'workspace-buddy',
      version: 1,
      workspaces: [],
      applications: [],
      resources: [],
      schedules: [],
    })).toEqual({
      workspaces: [],
      applications: [],
      resources: [],
      schedules: [],
    })
  })

  it('rejects unsupported backup formats and missing arrays', () => {
    expect(() => validateBackupSnapshot({ format: 'other', version: 1 })).toThrow(
      'Unsupported backup format',
    )
    expect(() => validateBackupSnapshot({
      format: 'workspace-buddy',
      version: 1,
      workspaces: [],
    })).toThrow('Backup is missing required data')
  })
})
