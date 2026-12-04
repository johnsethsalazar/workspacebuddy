import { describe, expect, it } from 'vitest'
import {
  activateOpenApplication,
  captureOpenApplications,
  normalizeOpenApplications,
} from './open-app-snapshot'

describe('open application snapshot normalization', () => {
  it('rejects invalid activation targets before invoking Windows APIs', async () => {
    await expect(activateOpenApplication(0, '256')).rejects.toThrow('Invalid application process ID')
    await expect(activateOpenApplication(401, 'not-a-window')).rejects.toThrow('Invalid application window handle')
    await expect(activateOpenApplication(401, '256', -1)).rejects.toThrow('Invalid application tab index')
    await expect(activateOpenApplication(401, '256', 0)).rejects.toThrow('A tab title is required')
    await expect(activateOpenApplication(401, '256', 0, ' \t ')).rejects.toThrow('Invalid application tab title')
  })

  it('preserves valid packaged-app launch targets without using the host executable', () => {
    const [application] = normalizeOpenApplications([{
      Name: 'Settings',
      ExecutablePath: '',
      Uri: 'workspacebuddy-appx:windows.immersivecontrolpanel_cw5n1h2txyewy!microsoft.windows.immersivecontrolpanel',
      WindowTitle: 'Settings',
      ProcessId: 401,
      WindowHandle: '256',
    }], 999)

    expect(application).toMatchObject({
      name: 'Settings',
      executablePath: '',
      uri: 'workspacebuddy-appx:windows.immersivecontrolpanel_cw5n1h2txyewy!microsoft.windows.immersivecontrolpanel',
    })
  })

  it('does not trust malformed packaged-app identities', () => {
    const [application] = normalizeOpenApplications([{
      Name: 'Settings',
      ExecutablePath: 'C:\\Windows\\SystemSettings.exe',
      Uri: 'workspacebuddy-appx:invalid',
      ProcessId: 401,
    }], 999)

    expect(application.uri).toBeNull()
    expect(application.executablePath).toBe('C:\\Windows\\SystemSettings.exe')
  })

  it('preserves every window and its accessible tab titles', () => {
    const applications = normalizeOpenApplications([
      {
        Name: 'Google Chrome',
        ExecutablePath: 'C:\\Apps\\chrome.exe',
        WindowTitle: 'Research',
        ProcessId: 401,
        WindowHandle: '256',
        TabTitles: ['Overview', 'Documentation'],
      },
      {
        Name: 'Google Chrome',
        ExecutablePath: 'C:\\Apps\\chrome.exe',
        WindowTitle: 'Planning',
        ProcessId: 401,
        WindowHandle: '512',
        TabTitles: ['Calendar'],
      },
    ], 999)

    expect(applications).toHaveLength(2)
    expect(applications.map(({ windowTitle, tabTitles }) => ({ windowTitle, tabTitles }))).toEqual([
      { windowTitle: 'Planning', tabTitles: ['Calendar'] },
      { windowTitle: 'Research', tabTitles: ['Overview', 'Documentation'] },
    ])
  })

  it('removes volatile browser memory labels from accessible tab titles', () => {
    const [application] = normalizeOpenApplications([{
      Name: 'Google Chrome',
      ExecutablePath: 'C:\\Apps\\chrome.exe',
      WindowTitle: 'Research',
      ProcessId: 401,
      WindowHandle: '256',
      TabTitles: [
        'Documentation - Memory usage - 504 MB',
        'Dashboard - High memory usage - 1.2 GB',
      ],
    }], 999)

    expect(application.tabTitles).toEqual(['Documentation', 'Dashboard'])
  })

  it('cleans control characters returned by accessibility providers', () => {
    const [application] = normalizeOpenApplications([{
      Name: 'Chrome\u0013',
      ExecutablePath: 'C:\\Apps\\chrome.exe',
      WindowTitle: 'Research\u0013 window',
      ProcessId: 401,
      WindowHandle: '256',
      TabTitles: ['Hiring\u0013 Post'],
    }], 999)

    expect(application).toMatchObject({
      name: 'Chrome',
      windowTitle: 'Research window',
      tabTitles: ['Hiring Post'],
    })
  })

  it.skipIf(process.platform !== 'win32')('runs the live Windows window-enumeration query', async () => {
    const applications = await captureOpenApplications()

    expect(applications.every((application) =>
      application.name.length > 0 &&
      Number.isInteger(application.processId) &&
      Array.isArray(application.tabTitles) &&
      (application.uri === null || application.uri.startsWith('workspacebuddy-appx:')),
    )).toBe(true)
  }, 20000)
})
