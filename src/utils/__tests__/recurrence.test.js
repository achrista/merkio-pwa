import { describe, it, expect } from 'vitest'
import cases from '../../../testdata/recurrence.json'
import { nextOccurrence, firstOccurrence, parseRule, normalizeRule } from '../recurrence'

// Kopie von merkio/docs/testdaten/recurrence.json - dort pflegen, hier nachziehen.
describe('recurrence (gemeinsame Testfaelle)', () => {
  it.each(cases.next)('next $rule ab $due -> $expect', ({ rule, due, today, expect: want }) => {
    expect(nextOccurrence(rule, due, today)).toBe(want)
  })
  it.each(cases.anchored)('umgeplant $rule $anchor -> $due, dann $expect', ({ rule, anchor, due, today, expect: want }) => {
    expect(nextOccurrence(rule, due, today, anchor)).toBe(want)
  })
  it.each(cases.first)('first $rule ab $today -> $expect', ({ rule, today, expect: want }) => {
    expect(firstOccurrence(rule, today)).toBe(want)
  })
  it.each(cases.invalid)('ungueltig: "%s"', (rule) => {
    expect(parseRule(rule)).toBeNull()
  })
  it.each(cases.normalize)('normalize $rule', ({ rule, due, expect: want }) => {
    expect(normalizeRule(rule, due)).toBe(want)
  })
})
