import { describe, it, expect } from 'vitest'
import { compareByDue, nextMondayStr, planBody, undoTickBody } from '../todoFormat'

describe('Umplanen', () => {
  it.each([
    ['2026-12-26', '2026-12-28'],
    ['2026-12-27', '2027-01-04'], // Sonntag -> nicht morgen
    ['2026-12-28', '2027-01-04'], // Montag -> in einer Woche
    ['2026-12-30', '2027-01-04'],
  ])('naechste Woche ab %s ist %s', (today, want) => expect(nextMondayStr(today)).toBe(want))

  it('merkt sich nur bei Wiederholung den urspruenglichen Termin', () => {
    const once = { dueDate: '2026-12-07' }
    expect(planBody(once, '2026-12-08')).toEqual({ dueDate: '2026-12-08' })
    const weekly = { dueDate: '2026-12-07', recurrence: 'FREQ=WEEKLY' }
    expect(planBody(weekly, '2026-12-08')).toEqual({ dueDate: '2026-12-08', recurAnchor: '2026-12-07' })
    expect(planBody({ ...weekly, dueDate: '2026-12-08', recurAnchor: '2026-12-07' }, '2026-12-09'))
      .toEqual({ dueDate: '2026-12-09', recurAnchor: '2026-12-07' })
    expect(planBody(weekly, null)).toEqual({ dueDate: null })
  })

  it('Rueckgaengig nach dem Abhaken stellt Termin und Rhythmus her', () => {
    expect(undoTickBody({ previousDueDate: '2026-12-08', previousRecurAnchor: '2026-12-07' }))
      .toEqual({ dueDate: '2026-12-08', recurAnchor: '2026-12-07' })
    expect(undoTickBody({ previousDueDate: '2026-12-07', previousRecurAnchor: null }))
      .toEqual({ dueDate: '2026-12-07', recurAnchor: '2026-12-07' })
  })
})

it('sortiert nach Datum, Uhrzeit, Prioritaet, Position - ohne Datum zuletzt', () => {
  const items = [
    { id: 1, position: 1 },
    { id: 2, position: 2, dueDate: '2026-12-09', priority: 'B' },
    { id: 3, position: 3, dueDate: '2026-12-08', priority: 'C' },
    { id: 4, position: 4, dueDate: '2026-12-08', priority: 'A' },
    { id: 5, position: 5, dueDate: '2026-12-08', dueTime: '18:00', priority: 'C' },
    { id: 6, position: 0, priority: 'A' },
    { id: 7, position: 7, dueDate: '2026-12-08', priority: 'A' },
  ]
  expect(items.sort(compareByDue).map((i) => i.id)).toEqual([5, 4, 7, 3, 2, 6, 1])
})
