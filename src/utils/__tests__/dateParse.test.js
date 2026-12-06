import { describe, it, expect } from 'vitest'
import data from '../../../testdata/date-parse.json'
import { parseTaskInput } from '../dateParse'

// Kopie von merkio/docs/testdaten/date-parse.json - dort pflegen, hier nachziehen.
const [d, t] = data.now.split('T')
const [y, m, day] = d.split('-').map(Number)
const [h, min] = t.split(':').map(Number)
const now = new Date(y, m - 1, day, h, min)

describe('parseTaskInput (gemeinsame Testfaelle)', () => {
  it.each(data.cases)('$lang: "$input"', ({ lang, input, expect: want }) => {
    const r = parseTaskInput(input, { lang, now })
    if (want === null) {
      expect(r.found).toBe(false)
      expect(r.name).toBe(input)
    } else {
      expect({ name: r.name, dueDate: r.dueDate, dueTime: r.dueTime, recurrence: r.recurrence }).toEqual(want)
    }
  })
})
