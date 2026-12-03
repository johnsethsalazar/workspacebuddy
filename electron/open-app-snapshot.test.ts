import { describe, expect, it } from 'vitest'
import { captureOpenApplications, normalizeOpenApplications } from './open-app-snapshot'

describe('open application snapshot normalization', () => {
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
