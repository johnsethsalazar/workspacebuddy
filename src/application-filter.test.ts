import { describe, expect, it } from 'vitest'
import { isUsefulApplication } from './application-filter.ts'

describe('workspace application selection', () => {
  it('filters redistributables and background components from app choices', () => {
    expect(isUsefulApplication('Microsoft Visual C++ 2015-2022 Redistributable (x64)', 'registry')).toBe(false)
    expect(isUsefulApplication('Microsoft Edge WebView2 Runtime', 'registry')).toBe(false)
    expect(isUsefulApplication('Slack', 'packaged')).toBe(true)
  })

  it('keeps explicitly added utilities instead of filtering by their names alone', () => {
    expect(isUsefulApplication('Build SDK Helper', 'manual')).toBe(true)
    expect(isUsefulApplication('Windows Settings', 'open-session')).toBe(true)
  })
})
