import { test, expect } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { templates, templateDefaults } from '../src/features/templates/registry'
import { newInvoice, newItem, uuid } from '../src/features/invoices/defaults'
import { type Design } from '../src/features/invoices/schema'
function fixture(
  id: Design['templateId'],
  mode: Design['mode'],
  content: 'short' | 'long' | 'pathological',
) {
  const i = newInvoice()
  const tax = uuid()
  i.design = { ...templateDefaults(id), mode }
  i.seller.name = { en: 'Synthetic Studio', ar: 'استوديو تجريبي' }
  i.seller.address = {
    en: '18 Example Street\nRiyadh · Synthetic data',
    ar: '١٨ شارع تجريبي\nالرياض · بيانات تجريبية',
  }
  i.seller.vat = '300000000000003'
  i.customer.name = { en: 'Sample Client', ar: 'عميل تجريبي' }
  i.customer.email = 'hello@example.test'
  i.number = 'INV-2026/001'
  i.reference = 'PROJECT-26/01'
  i.dueDate = '2026-12-01'
  i.issuedAt = '2026-11-16T12:00:00Z'
  i.taxes = [{ id: tax, name: { en: 'VAT', ar: 'ضريبة القيمة المضافة' }, rate: '15', kind: 'vat' }]
  i.items = Array.from({ length: content === 'long' ? 100 : 1 }, (_, n) => ({
    ...newItem(),
    description: {
      en: `Row-${n + 1} · Brand identity and design`,
      ar: `البند-${n + 1} · الهوية البصرية والتصميم`,
    },
    sku: 'SKU-001',
    unit: { en: 'Project', ar: 'مشروع' },
    unitPrice: '1000',
    discount: { type: 'percent', value: '10' },
    treatment: 'taxed',
    taxIds: [tax],
  }))
  i.sections = [
    {
      id: uuid(),
      title: { en: 'Payment details', ar: 'تفاصيل الدفع' },
      text: {
        en: 'Please quote INV-2026/001. Bank reference: SYNTHETIC-001.',
        ar: 'يرجى ذكر INV-2026/001. مرجع البنك: SYNTHETIC-001.',
      },
      kind: 'text',
      fields: [],
      visible: true,
      position: 'afterItems',
    },
  ]
  if (content === 'pathological') {
    i.items[0].description.ar = 'ROW-START ' + 'وصف تجريبي طويل '.repeat(250) + ' ROW-END'
    i.sections[0].text.ar =
      'SECTION-START ' + 'نص تجريبي '.repeat(1000).slice(0, 9974) + ' SECTION-END'
    i.items[0].description.en = 'ROW-START ' + 'Long descriptive text '.repeat(200) + ' ROW-END'
    i.sections[0].text.en =
      'SECTION-START ' + 'Long section '.repeat(750).slice(0, 9974) + ' SECTION-END'
    i.customer.website = 'https://example.test/' + 'long-identifier'.repeat(150)
    i.design.columns.forEach((c) => {
      c.visible = true
    })
  }
  return i
}
for (const batch of ['A', 'B', 'C', 'D', 'E']) {
  test(`batch ${batch}: every template × language × content class`, async ({
    page,
    browserName,
  }) => {
    test.setTimeout(180000)
    await page.goto('/tests/render.html')
    await mkdir('output/playwright/matrix', { recursive: true })
    if (process.env.UPDATE_THUMBNAILS) await mkdir('public/thumbnails', { recursive: true })
    for (const template of templates.filter((t) => t.batch === batch)) {
      for (const mode of ['en', 'ar', 'bilingual'] as const) {
        for (const content of ['short', 'long', 'pathological'] as const) {
          const invoice = fixture(template.id, mode, content)
          await page.evaluate((i) => window.renderFixture(i), invoice)
          const article = page.getByTestId('invoice')
          await expect(article.locator('tbody').first().locator('tr')).toHaveCount(
            content === 'long' ? 100 : 1,
          )
          await expect(article.locator('.grand-total')).toContainText(
            content === 'long' ? '103500.00' : '1035.00',
          )
          await expect(article).toContainText('INV-2026/001')
          if (content === 'pathological') {
            await expect(article).toContainText('ROW-END')
            await expect(article).toContainText('SECTION-END')
          }
          const bounds = await article.evaluate((el) => ({
            width: el.clientWidth,
            scroll: el.scrollWidth,
          }))
          expect(bounds.scroll, `${template.id}/${mode}/${content}`).toBeLessThanOrEqual(
            bounds.width + 1,
          )
          if (content === 'short') {
            await article.screenshot({
              path: `output/playwright/matrix/${template.id}-${mode}.png`,
            })
            if (process.env.UPDATE_THUMBNAILS && mode === 'en')
              await article.screenshot({ path: `public/thumbnails/${template.id}.png` })
          }
          if (
            browserName === 'chromium' &&
            ((content === 'long' && mode === 'bilingual') ||
              (content === 'pathological' && mode === 'ar'))
          ) {
            await page.pdf({
              path: `output/playwright/matrix/${template.id}-${mode}-${content}.pdf`,
              preferCSSPageSize: true,
              format: 'A4',
              printBackground: false,
            })
          }
        }
      }
    }
  })
}

test('bilingual party labels sit above values and totals show each named tax once', async ({
  page,
  browserName,
}) => {
  test.setTimeout(120000)
  await page.goto('/tests/render.html')
  await mkdir('output/playwright/summary', { recursive: true })
  for (const template of templates) {
    for (const order of ['en-first', 'ar-first'] as const) {
      const invoice = fixture(template.id, 'bilingual', 'short')
      invoice.design.order = order
      invoice.seller.registration = 'SYNTH-74000001'
      invoice.seller.phone = '+966 50 000 0000'
      invoice.seller.email = 'billing@example.test'
      invoice.seller.website = 'https://example.test/invoices'
      invoice.seller.fields = [
        {
          id: uuid(),
          label: { en: 'Account reference', ar: 'مرجع الحساب' },
          value: { en: 'SYNTH-2026/001' },
          visible: true,
        },
      ]
      invoice.customer.registration = 'BUYER-2026/001'
      await page.evaluate((i) => window.renderFixture(i), invoice)
      const article = page.getByTestId('invoice')
      await expect(article.locator('.totals dl > div')).toHaveCount(5)
      await expect(article.locator('.totals')).not.toContainText('Taxed')
      await expect(article.locator('.grand-total')).toContainText('1035.00')
      const taxLabel = article.locator('.tax-summary-label')
      const taxNameBox = await taxLabel.locator(':scope > .localized').boundingBox()
      const rateBox = await taxLabel.locator(':scope > bdi').boundingBox()
      expect(taxNameBox).not.toBeNull()
      expect(rateBox).not.toBeNull()
      expect(
        Math.abs(rateBox!.y - taxNameBox!.y),
        `${template.id}/${order}: rate wrapped below name`,
      ).toBeLessThan(8)
      const layout = await article.locator('.party-detail').evaluateAll((details) =>
        details.map((detail) => {
          const label = detail.querySelector(':scope > .localized')!
          const value = detail.querySelector(':scope > .party-detail-value')!
          const labelBox = label.getBoundingClientRect()
          const valueBox = value.getBoundingClientRect()
          return {
            labelBottom: labelBox.bottom,
            valueTop: valueBox.top,
            labelDirection: getComputedStyle(label).flexDirection,
            width: detail.clientWidth,
            scroll: detail.scrollWidth,
          }
        }),
      )
      expect(layout.length).toBeGreaterThanOrEqual(7)
      for (const detail of layout) {
        expect(
          detail.valueTop,
          `${template.id}/${order}: value overlaps labels`,
        ).toBeGreaterThanOrEqual(detail.labelBottom - 1)
        expect(detail.labelDirection).toBe('row')
        expect(detail.scroll, `${template.id}/${order}: detail overflow`).toBeLessThanOrEqual(
          detail.width + 1,
        )
      }
      if (
        ['pure', 'bold-header', 'arabic-formal', 'dual-column', 'saudi-business'].includes(
          template.id,
        )
      ) {
        await article.screenshot({
          path: `output/playwright/summary/${template.id}-${order}-${browserName}.png`,
        })
        if (browserName === 'chromium')
          await page.pdf({
            path: `output/playwright/summary/${template.id}-${order}.pdf`,
            format: 'A4',
            preferCSSPageSize: true,
          })
      }
    }
  }
})

test('logo placements retain alignment in every composition', async ({ page, browserName }) => {
  test.setTimeout(180000)
  await page.goto('/tests/render.html')
  const logoId = uuid()
  const logoUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 200
    canvas.height = 80
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#234d46'
    ctx.fillRect(0, 0, 200, 80)
    return canvas.toDataURL()
  })
  await mkdir('output/playwright/logo-header', { recursive: true })
  for (const template of templates)
    for (const order of ['en-first', 'ar-first'] as const)
      for (const logoPosition of ['start', 'center', 'end'] as const) {
        for (const logoPlacement of ['seller', 'header'] as const) {
          const invoice = fixture(template.id, 'bilingual', 'short')
          invoice.type = 'tax-invoice'
          invoice.seller.logoAssetId = logoId
          invoice.design = {
            ...invoice.design,
            order,
            logoPlacement,
            logoPosition,
            logoSize: 160,
          }
          await page.evaluate(
            ({ invoice, assetUrls }) => window.renderFixture(invoice, assetUrls),
            {
              invoice,
              assetUrls: { [logoId]: logoUrl },
            },
          )
          const article = page.getByTestId('invoice')
          const logo = article.locator('.invoice-logo')
          await expect(logo).toHaveCount(1)
          await expect(article.locator('.party-seller .invoice-logo')).toHaveCount(
            logoPlacement === 'seller' ? 1 : 0,
          )
          await logo.evaluate((img) => (img as HTMLImageElement).decode())
          const logoBox = (await logo.boundingBox())!
          const headerBox = await article
            .locator(logoPlacement === 'header' ? '.invoice-title' : '.party-seller')
            .evaluate((el) => {
              const box = el.getBoundingClientRect()
              const style = getComputedStyle(el)
              const left = parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth)
              const right = parseFloat(style.paddingRight) + parseFloat(style.borderRightWidth)
              return { x: box.x + left, width: box.width - left - right }
            })
          const rtl = order === 'ar-first'
          const delta =
            logoPosition === 'center'
              ? logoBox.x + logoBox.width / 2 - headerBox.x - headerBox.width / 2
              : (logoPosition === 'start') !== rtl
                ? logoBox.x - headerBox.x
                : logoBox.x + logoBox.width - headerBox.x - headerBox.width
          expect(
            Math.abs(delta),
            `${template.id}/${order}/${logoPlacement}/${logoPosition}: logo alignment`,
          ).toBeLessThan(2)
          if (logoPlacement === 'header') {
            const titleBox = (await article.locator('.invoice-title-text').boundingBox())!
            expect(
              logoBox.x + logoBox.width <= titleBox.x + 1 ||
                titleBox.x + titleBox.width <= logoBox.x + 1 ||
                logoBox.y + logoBox.height <= titleBox.y + 1,
              `${template.id}/${order}/${logoPosition}: title overlaps logo`,
            ).toBe(true)
          }
          const bounds = await article.evaluate((el) => ({
            width: el.clientWidth,
            scroll: el.scrollWidth,
          }))
          expect(
            bounds.scroll,
            `${template.id}/${order}/${logoPosition}: overflow`,
          ).toBeLessThanOrEqual(bounds.width + 1)
          await expect(article.locator('.grand-total')).toContainText('1035.00')
          if (
            logoPlacement === 'header' &&
            ['clean-line', 'monochrome', 'saudi-business'].includes(template.id)
          ) {
            await article.screenshot({
              path: `output/playwright/logo-header/${template.id}-${order}-${logoPosition}-${browserName}.png`,
            })
            if (browserName === 'chromium')
              await page.pdf({
                path: `output/playwright/logo-header/${template.id}-${order}-${logoPosition}.pdf`,
                format: 'A4',
                preferCSSPageSize: true,
              })
          }
        }
      }
})
