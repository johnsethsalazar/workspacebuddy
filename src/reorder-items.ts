export function reorderItems<T>(items: T[], sourceIndex: number, destinationIndex: number): T[] {
  if (
    sourceIndex === destinationIndex ||
    sourceIndex < 0 ||
    destinationIndex < 0 ||
    sourceIndex >= items.length ||
    destinationIndex >= items.length
  ) return items

  const reordered = [...items]
  const [moved] = reordered.splice(sourceIndex, 1)
  reordered.splice(destinationIndex, 0, moved)
  return reordered
}
