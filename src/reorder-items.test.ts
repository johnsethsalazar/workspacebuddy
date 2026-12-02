import { describe, expect, it } from 'vitest'
import { reorderItems } from './reorder-items.ts'

describe('workspace launch item ordering', () => {
  it('moves an item to the drop target without mutating the source array', () => {
    const items = ['browser', 'editor', 'notes']

    expect(reorderItems(items, 0, 2)).toEqual(['editor', 'notes', 'browser'])
    expect(items).toEqual(['browser', 'editor', 'notes'])
  })

  it('leaves the list unchanged for invalid or identical positions', () => {
    const items = ['browser', 'editor']

    expect(reorderItems(items, -1, 1)).toBe(items)
    expect(reorderItems(items, 1, 1)).toBe(items)
  })
})
