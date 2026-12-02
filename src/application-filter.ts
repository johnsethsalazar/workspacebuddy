export function isUsefulApplication(name: string, source: string): boolean {
  const normalizedName = name.trim()
  if (!normalizedName) return false

  if (/\b(redistributable|targeting pack|service pack|hotfix)\b/i.test(normalizedName)) {
    return false
  }

  if (
    source === 'registry' &&
    /\b(runtime|sdk|driver|update|uninstall|setup|installer)\b/i.test(normalizedName)
  ) {
    return false
  }

  return true
}
