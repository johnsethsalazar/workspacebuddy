import { describe, expect, it } from 'vitest'
import {
  getOpenApplicationChoices,
  getOpenApplicationIdentity,
  type OpenApplicationChoice,
} from './open-application-choices.ts'

function openApplication(overrides: Partial<OpenApplicationChoice>): OpenApplicationChoice {
  return {
    name: 'Settings',
    executablePath: '',
    uri: null,
    windowTitle: 'Settings',
    processId: 100,
    windowHandle: '1',
    iconDataUrl: null,
    ...overrides,
  }
}

describe('open application choices', () => {
  it('deduplicates multiple windows by launch target and keeps distinct packaged apps', () => {
    const editor = openApplication({
      name: 'Code',
      executablePath: 'C:\\Apps\\Code.exe',
      windowTitle: 'project.code-workspace',
    })
    const duplicateEditorWindow = openApplication({
      ...editor,
      windowTitle: 'another-project.code-workspace',
      windowHandle: '2',
      processId: 101,
      iconDataUrl: 'data:image/png;base64,abc',
    })
    const settings = openApplication({
      uri: 'workspacebuddy-appx:windows.immersivecontrolpanel_cw5n1h2txyewy!microsoft.windows.immersivecontrolpanel',
    })
    const calculator = openApplication({
      name: 'Calculator',
      uri: 'workspacebuddy-appx:microsoft.windowscalculator_8wekyb3d8bbwe!app',
    })

    const choices = getOpenApplicationChoices([
      editor,
      duplicateEditorWindow,
      settings,
      calculator,
    ])

    expect(choices.map(({ name }) => name)).toEqual(['Calculator', 'Code', 'Settings'])
    expect(choices.find(({ name }) => name === 'Code')?.iconDataUrl).toBe('data:image/png;base64,abc')
  })

  it('uses the packaged URI as the identity when the host executable is not the app', () => {
    const application = openApplication({
      uri: 'workspacebuddy-appx:windows.immersivecontrolpanel_cw5n1h2txyewy!microsoft.windows.immersivecontrolpanel',
    })

    expect(getOpenApplicationIdentity(application)).toBe(
      'uri:workspacebuddy-appx:windows.immersivecontrolpanel_cw5n1h2txyewy!microsoft.windows.immersivecontrolpanel',
    )
  })
})
