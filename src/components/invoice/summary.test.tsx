import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { InvoiceRenderer } from './InvoiceRenderer'
import { newInvoice, newItem, uuid } from '../../features/invoices/defaults'
import { templateIds } from '../../features/invoices/schema'

it.each(templateIds)('%s shows named tax amounts once without a treatment suffix', (templateId) => {
  const invoice = newInvoice()
  const vat = uuid()
  const fee = uuid()
  invoice.design.templateId = templateId
  invoice.taxes = [
    { id: vat, name: { en: 'Custom VAT', ar: 'ضريبة مخصصة' }, rate: '15', kind: 'vat' },
    { id: fee, name: { en: 'Service levy', ar: 'رسم الخدمة' }, rate: '2.5', kind: 'other' },
  ]
  invoice.items[0].unitPrice = '1000'
  invoice.items[0].treatment = 'taxed'
  invoice.items[0].taxIds = [vat, fee]
  for (const mode of ['en', 'ar', 'bilingual'] as const) {
    invoice.design.mode = mode
    const doc = new DOMParser().parseFromString(
      renderToStaticMarkup(<InvoiceRenderer invoice={invoice} />),
      'text/html',
    )
    const rows = [...doc.querySelectorAll('.totals dl > div')]
    expect(rows).toHaveLength(5)
    expect(rows[2].querySelector('dt')?.textContent).toContain(
      mode === 'ar' ? 'ضريبة مخصصة' : 'Custom VAT',
    )
    expect(rows[2].querySelector('dt')?.textContent).toContain('15%')
    expect(rows[2].querySelector('dd')?.textContent).toBe('150.00')
    expect(rows[3].querySelector('dt')?.textContent).toContain('2.5%')
    expect(rows[3].querySelector('dd')?.textContent).toBe('25.00')
    expect(doc.querySelector('.grand-total dd')?.textContent).toBe('1175.00')
    expect(doc.querySelector('.totals')?.textContent).not.toMatch(/Taxed|خاضع للضريبة/)
  }
})

it('preserves zero-rated and exempt amounts without a duplicate tax total', () => {
  const invoice = newInvoice()
  const tax = uuid()
  invoice.taxes = [{ id: tax, name: { en: 'Zero levy' }, rate: '0', kind: 'vat' }]
  invoice.items = [
    { ...newItem(), unitPrice: '100', treatment: 'zeroRated', taxIds: [tax] },
    { ...newItem(), unitPrice: '50', treatment: 'exempt' },
  ]
  const doc = new DOMParser().parseFromString(
    renderToStaticMarkup(<InvoiceRenderer invoice={invoice} />),
    'text/html',
  )
  const rows = [...doc.querySelectorAll('.totals dl > div')]
  expect(rows).toHaveLength(5)
  expect(rows[2].querySelector('dt')?.textContent).toContain('Zero levy')
  expect(rows[2].querySelector('dt')?.textContent).toContain('0%')
  expect(rows[2].querySelector('dd')?.textContent).toBe('0.00')
  expect(rows[3].querySelector('dt')?.textContent).toBe('Exempt')
  expect(rows[3].querySelector('dd')?.textContent).toBe('0.00')
  expect(doc.querySelector('.grand-total dd')?.textContent).toBe('150.00')
})
