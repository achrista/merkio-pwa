import { describe, it, expect } from 'vitest'
import { mapTask, mapRecurrence, msLocal, trimImport } from '../msTodo'

const TZ = 'Europe/Berlin'

describe('Microsoft To Do -> Merkio', () => {
  it('liest Faelligkeit in UTC als Kalendertag der eigenen Zeitzone', () => {
    // To Do speichert "10.12." als Mitternacht Berlin, ausgedrueckt in UTC
    expect(msLocal({ dateTime: '2026-12-09T23:00:00.0000000', timeZone: 'UTC' }, TZ)).toEqual({ day: '2026-12-10', time: '00:00' })
    expect(msLocal({ dateTime: '2026-12-10T08:30:00.0000000', timeZone: 'W. Europe Standard Time' }, TZ)).toEqual({ day: '2026-12-10', time: '08:30' })
  })

  it('setzt Wiederholungen um, soweit moeglich', () => {
    expect(mapRecurrence({ pattern: { type: 'daily', interval: 1 } })).toBe('FREQ=DAILY')
    expect(mapRecurrence({ pattern: { type: 'weekly', interval: 2, daysOfWeek: ['friday', 'monday'] } })).toBe('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,FR')
    expect(mapRecurrence({ pattern: { type: 'absoluteMonthly', interval: 1, dayOfMonth: 31 } })).toBe('FREQ=MONTHLY;BYMONTHDAY=31')
    expect(mapRecurrence({ pattern: { type: 'absoluteYearly', interval: 1 } })).toBe('FREQ=YEARLY')
    expect(mapRecurrence({ pattern: { type: 'relativeMonthly', interval: 1, index: 'last' } })).toBe('X-UNSUPPORTED')
    expect(mapRecurrence(null)).toBeNull()
  })

  it('setzt eine vollstaendige Aufgabe um', () => {
    const item = mapTask({
      title: ' Fenster putzen ',
      importance: 'high',
      body: { content: '<p>Auch <b>Keller</b></p>', contentType: 'html' },
      dueDateTime: { dateTime: '2026-12-14T23:00:00.0000000', timeZone: 'UTC' },
      isReminderOn: true,
      reminderDateTime: { dateTime: '2026-12-14T08:00:00.0000000', timeZone: 'UTC' }, // 14.12. 09:00 Berlin
      recurrence: { pattern: { type: 'weekly', interval: 1, daysOfWeek: ['tuesday'] } },
      checklistItems: [{ displayName: 'Leiter holen', isChecked: true }, { displayName: ' ' }],
      status: 'notStarted',
      createdDateTime: '2026-11-01T10:00:00.1234567Z',
    }, TZ)
    expect(item).toMatchObject({
      name: 'Fenster putzen',
      priority: 'A',
      content: 'Auch Keller',
      dueDate: '2026-12-15',
      dueTime: '09:00',
      remindOffset: 1440, // einen Tag vorher
      recurrence: 'FREQ=WEEKLY;BYDAY=TU',
      createdAt: '2026-11-01T10:00:00.123Z',
    })
    expect(item.steps).toHaveLength(1)
    expect(item.steps[0]).toMatchObject({ text: 'Leiter holen', done: true })
    expect(item.checked).toBeUndefined()
  })

  it('Erinnerung ohne Faelligkeit wird zum Termin', () => {
    const item = mapTask({ title: 'Anrufen', isReminderOn: true, reminderDateTime: { dateTime: '2026-12-20T17:30:00', timeZone: 'UTC' } }, TZ)
    expect(item).toMatchObject({ dueDate: '2026-12-20', dueTime: '18:30', remindOffset: 0 })
  })

  it('erledigte Aufgaben behalten den Zeitpunkt', () => {
    const item = mapTask({ title: 'Alt', status: 'completed', completedDateTime: { dateTime: '2026-01-05T10:00:00.0000000', timeZone: 'UTC' } }, TZ)
    expect(item).toMatchObject({ checked: true, checkedAt: '2026-01-05T10:00:00.000Z' })
    expect(mapTask({ title: '  ' }, TZ)).toBeNull()
  })

  it('kuerzt auf die neuesten 500 Aufgaben und 50 Listen', () => {
    const at = (i) => new Date(Date.UTC(2025, 0, 1) + i * 3600000).toISOString()
    const r = trimImport([
      { name: 'Alt', items: Array.from({ length: 400 }, (_, i) => ({ name: `A${i}`, createdAt: at(i) })) },
      { name: 'Neu', items: Array.from({ length: 200 }, (_, i) => ({ name: `B${i}`, createdAt: at(1000 + i) })) },
    ])
    expect(r.skippedItems).toBe(100)
    expect(r.lists[0].items[0].name).toBe('A100')
    const many = trimImport(Array.from({ length: 52 }, (_, i) => ({ name: `L${i}`, items: [{ name: 'x', createdAt: at(i) }] })))
    expect(many.skippedLists).toBe(2)
    expect(many.lists[0].name).toBe('L2')
  })
})
