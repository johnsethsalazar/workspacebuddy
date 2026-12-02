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

  it.skipIf(process.platform !== 'win32')('runs the live Windows window-enumeration query', async () => {
    const applications = await captureOpenApplications()

    expect(applications.every((application) =>
      application.name.length > 0 &&
      Number.isInteger(application.processId) &&
      (application.uri === null || application.uri.startsWith('workspacebuddy-appx:')),
    )).toBe(true)
  })
})
