export function getNextScheduleRun(time: string, days: number[], now = new Date()): Date | null {
  const match = time.match(/^([01]\d|2[0-3]):([0-5]\d)$/)
  const selectedDays = new Set(days.filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))
  if (!match || selectedDays.size === 0) return null

  const hour = Number(match[1])
  const minute = Number(match[2])
  for (let offset = 0; offset <= 7; offset += 1) {
    const candidate = new Date(now)
    candidate.setDate(now.getDate() + offset)
    candidate.setHours(hour, minute, 0, 0)
    if (selectedDays.has(candidate.getDay()) && candidate.getTime() > now.getTime()) {
      return candidate
    }
  }

  return null
}
