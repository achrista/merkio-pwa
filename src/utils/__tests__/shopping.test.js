import { describe, it, expect } from 'vitest'
import { parsePrice, priceInput, itemTotalCents, openTotalCents, formatPrice, shareText, printHtml, itemLine, newClientId } from '../shopping'

describe('Preise', () => {
  it('liest Preise in Cent', () => {
    expect(parsePrice('2,49')).toBe(249)
    expect(parsePrice('2.49 €')).toBe(249)
    expect(parsePrice('£3')).toBe(300)
    expect(parsePrice('0,5')).toBe(50)
    expect(parsePrice('')).toBeNull()
    expect(parsePrice('abc')).toBeUndefined()
    expect(parsePrice('1,234')).toBeUndefined()
  })

  it('schreibt Preise fürs Eingabefeld', () => {
    expect(priceInput(249, 'de')).toBe('2,49')
    expect(priceInput(249, 'en')).toBe('2.49')
    expect(priceInput(null, 'de')).toBe('')
  })

  it('formatiert in Euro bzw. Pfund', () => {
    expect(formatPrice(3480, 'de')).toMatch(/34,80\s€/)
    expect(formatPrice(3480, 'en')).toBe('£34.80')
  })

  it('multipliziert nur reine Stückzahlen', () => {
    expect(itemTotalCents({ priceCents: 100, quantity: '3' })).toBe(300)
    expect(itemTotalCents({ priceCents: 100, quantity: '500', unit: 'g' })).toBe(100)
    expect(itemTotalCents({ priceCents: 100, quantity: '1,5 kg' })).toBe(100)
    expect(itemTotalCents({ priceCents: 100 })).toBe(100)
    expect(itemTotalCents({ quantity: '3' })).toBe(0)
  })

  it('summiert offene Einträge erst, wenn einer einen Preis hat', () => {
    expect(openTotalCents([{ name: 'A' }, { name: 'B' }])).toBeNull()
    expect(openTotalCents([
      { priceCents: 249, quantity: '2' },
      { priceCents: 100, checked: 1 },
      { name: 'ohne Preis' },
    ])).toBe(498)
  })
})

describe('Teilen und Drucken', () => {
  const sections = [
    { label: 'Obst & Gemüse', items: [{ name: 'Äpfel', quantity: '1', unit: 'kg' }, { name: 'Bananen' }] },
    { label: 'Leer', items: [] },
    { label: 'Milchprodukte', items: [{ name: 'Joghurt', quantity: '500 g', content: 'laktosefrei' }] },
  ]

  it('baut den Text wie im Konzept', () => {
    expect(shareText('Einkauf (12. Dez.)', sections)).toBe([
      'Einkauf (12. Dez.)',
      'Obst & Gemüse',
      '☐ Äpfel – 1 kg',
      '☐ Bananen',
      'Milchprodukte',
      '☐ Joghurt – 500 g (laktosefrei)',
    ].join('\n'))
  })

  it('zeigt keinen Rezept-Inhalt (JSON) als Details', () => {
    expect(itemLine({ name: 'Kuchen', content: '{"steps":[]}' })).toBe('Kuchen')
  })

  it('maskiert HTML in der Druckansicht', () => {
    const html = printHtml('<Liste>', [{ items: [{ name: 'A & B <b>' }] }])
    expect(html).toContain('&lt;Liste&gt;')
    expect(html).toContain('A &amp; B &lt;b&gt;')
    expect(html).not.toContain('<b>')
  })
})

describe('Kennung', () => {
  it('erzeugt verschiedene UUIDs', () => {
    const a = newClientId()
    expect(a).toMatch(/^[0-9a-f-]{36}$/)
    expect(newClientId()).not.toBe(a)
  })
})
