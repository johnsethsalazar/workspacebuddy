import { describe, expect, it } from 'vitest'
import {
  isValidApplicationUri,
  isValidScheduleTime,
  isValidWebsiteUrl,
  normalizeDuplicateKey,
  parseLaunchArguments,
  validateBackupSnapshot,
} from './validation'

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
