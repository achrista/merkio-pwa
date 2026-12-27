import { describe, it, expect } from 'vitest'
import data from '../../../testdata/contacts.json'
import { findContacts } from '../contacts'

// Kopie von merkio/docs/testdaten/contacts.json - dort pflegen, hier nachziehen.
describe('Kontakte erkennen (gemeinsame Testfaelle)', () => {
  it.each(data.cases)('$input', ({ input, expect: want }) => {
    expect(findContacts(input)).toEqual(want)
  })
})
