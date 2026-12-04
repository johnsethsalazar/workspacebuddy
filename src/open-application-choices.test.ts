import { describe, expect, it } from 'vitest'
import {
  findOpenApplicationMatch,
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
    tabTitles: [],
    tabCaptureError: null,
    ...overrides,
  }
}

describe('open application choices', () => {
  it('keeps multiple windows for the same launch target and deduplicates repeated window handles', () => {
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
    const repeatedEditorWindow = openApplication({
      ...duplicateEditorWindow,
    })
    const settings = openApplication({
      uri: 'workspacebuddy-appx:windows.immersivecontrolpanel_cw5n1h2txyewy!microsoft.windows.immersivecontrolpanel',
      windowHandle: '3',
    })
    const calculator = openApplication({
      name: 'Calculator',
      uri: 'workspacebuddy-appx:microsoft.windowscalculator_8wekyb3d8bbwe!app',
      windowHandle: '4',
    })

    const choices = getOpenApplicationChoices([
      editor,
      duplicateEditorWindow,
      repeatedEditorWindow,
      settings,
      calculator,
    ])

    expect(choices.map(({ name }) => name)).toEqual(['Calculator', 'Code', 'Code', 'Settings'])
    expect(choices.filter(({ name }) => name === 'Code').map(({ windowHandle }) => windowHandle))
      .toEqual(['2', '1'])
    expect(choices.find(({ windowHandle }) => windowHandle === '2')?.iconDataUrl)
      .toBe('data:image/png;base64,abc')
  })

  it('uses a window identity for packaged apps so their separate windows remain distinct', () => {
    const application = openApplication({
      uri: 'workspacebuddy-appx:windows.immersivecontrolpanel_cw5n1h2txyewy!microsoft.windows.immersivecontrolpanel',
    })

    expect(getOpenApplicationIdentity(application)).toBe(
      'window:100:1',
    )
  })

  it('matches workspace windows by identity or unique title without guessing between windows', () => {
    const firstWindow = openApplication({
      executablePath: 'C:\\Apps\\Chrome.exe',
      windowTitle: 'Research',
      windowHandle: '256',
    })
    const secondWindow = openApplication({
      executablePath: 'C:\\Apps\\Chrome.exe',
      windowTitle: 'Planning',
      windowHandle: '512',
    })

    expect(findOpenApplicationMatch(
      [firstWindow, secondWindow],
      getOpenApplicationIdentity(secondWindow),
      'Research',
    )).toBe(secondWindow)
    expect(findOpenApplicationMatch(
      [firstWindow, secondWindow],
      null,
      'Planning',
    )).toBe(secondWindow)
    expect(findOpenApplicationMatch(
      [firstWindow, secondWindow],
      null,
      'Missing window',
    )).toBeUndefined()
    expect(findOpenApplicationMatch(
      [firstWindow, { ...firstWindow, windowHandle: '768' }],
      null,
      'Research',
    )).toBeUndefined()
  })
})
