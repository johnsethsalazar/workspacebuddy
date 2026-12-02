import { describe, expect, it } from 'vitest'
import { getNextScheduleRun } from './schedule-utils.ts'

describe('schedule preview', () => {
  it('uses the selected time today when it is still upcoming', () => {
    const now = new Date(2026, 10, 30, 7, 30)
    const nextRun = getNextScheduleRun('08:15', [1, 2, 3, 4, 5], now)

    expect(nextRun?.getFullYear()).toBe(2026)
    expect(nextRun?.getMonth()).toBe(10)
    expect(nextRun?.getDate()).toBe(30)
    expect(nextRun?.getHours()).toBe(8)
    expect(nextRun?.getMinutes()).toBe(15)
  })

  it('moves to the next selected day after today’s scheduled time has passed', () => {
    const now = new Date(2026, 10, 30, 9, 0)
    const nextRun = getNextScheduleRun('08:15', [1, 2, 3, 4, 5], now)

    expect(nextRun?.getDate()).toBe(1)
    expect(nextRun?.getDay()).toBe(2)
    expect(nextRun?.getHours()).toBe(8)
  })

  it('returns no preview for invalid times or an empty day selection', () => {
    const now = new Date(2026, 10, 30, 9, 0)
    expect(getNextScheduleRun('25:00', [1], now)).toBeNull()
    expect(getNextScheduleRun('08:00', [], now)).toBeNull()
  })
})
