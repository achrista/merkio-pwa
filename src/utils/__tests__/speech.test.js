import { describe, it, expect, vi } from 'vitest'
vi.mock('../../api/client', () => ({ default: { post: vi.fn() } }))
import { splitLocally } from '../speech'

describe('splitLocally', () => {
  it('zerlegt nach Komma und "und" mit Mengen', () => {
    expect(splitLocally('Milch, zwei Liter Wasser und 500 g Hack')).toEqual([
      { name: 'Milch', quantity: null, unit: null },
      { name: 'Wasser', quantity: '2', unit: 'l' },
      { name: 'Hack', quantity: '500', unit: 'g' },
    ])
  })
  it('laesst Bindewoerter weg (EN/FR)', () => {
    expect(splitLocally('two bottles of wine and bread').map((i) => i.name)).toEqual(['wine', 'bread'])
    expect(splitLocally("six oeufs et de l'eau").map((i) => i.name)).toEqual(['oeufs', 'eau'])
  })
})
