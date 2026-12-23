import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { InvoiceRenderer } from './InvoiceRenderer'
import { newInvoice, uuid } from '../../features/invoices/defaults'
import { templateIds } from '../../features/invoices/schema'

it.each(templateIds)('%s renders one seller logo at the selected location', (templateId) => {
  const invoice = newInvoice()
  const logoId = uuid()
  invoice.seller.logoAssetId = logoId
  invoice.design.templateId = templateId
  invoice.design.logoSize = 160
  for (const mode of ['en', 'ar', 'bilingual'] as const)
    for (const logoPlacement of ['seller', 'header'] as const)
      for (const logoPosition of ['start', 'center', 'end'] as const) {
        invoice.design = { ...invoice.design, mode, logoPlacement, logoPosition }
        const doc = new DOMParser().parseFromString(
          renderToStaticMarkup(
            <InvoiceRenderer
              invoice={invoice}
              assetUrls={{ [logoId]: 'data:image/png;base64,AQ==' }}
            />,
          ),
          'text/html',
        )
        expect(doc.querySelectorAll('.invoice-logo')).toHaveLength(1)
        expect(doc.querySelectorAll('.invoice-title .invoice-logo')).toHaveLength(
          logoPlacement === 'header' ? 1 : 0,
        )
        expect(doc.querySelectorAll('.party-seller .invoice-logo')).toHaveLength(
          logoPlacement === 'seller' ? 1 : 0,
        )
        expect(doc.querySelector('.invoice-logo')?.classList.contains(`logo-${logoPosition}`)).toBe(
          true,
        )
        expect(doc.querySelector('.invoice-title h1')).not.toBeNull()
      }
})

it('does not reserve a header logo slot when no asset is available', () => {
  const invoice = newInvoice()
  invoice.design.logoPlacement = 'header'
  invoice.seller.logoAssetId = uuid()
  const doc = new DOMParser().parseFromString(
    renderToStaticMarkup(<InvoiceRenderer invoice={invoice} />),
    'text/html',
  )
  expect(doc.querySelector('.title-with-logo')).toBeNull()
  expect(doc.querySelector('.invoice-logo')).toBeNull()
  expect(doc.querySelector('.invoice-title h1')).not.toBeNull()
})
