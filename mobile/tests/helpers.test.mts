// Pure helpers behind money on screen and the WhatsApp reminder. Run: npm test (in mobile/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, daysBetween, initials, npr } from '../src/lib/format';
import { reminderText, whatsappLink, whatsappNumber } from '../src/lib/remind';

test('money uses lakh grouping and Rs.', () => {
  assert.equal(npr(138130), 'Rs. 1,38,130');
  assert.equal(npr('106927.5'), 'Rs. 1,06,927.50');
  assert.equal(npr(0), 'Rs. 0');
});

test('dates: due-term arithmetic', () => {
  assert.equal(addDays('2026-12-16', 15), '2026-12-31');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(daysBetween('2026-11-30', '2026-12-16'), 16);
});

test('initials for monograms', () => {
  assert.equal(initials('Newa Supermarket'), 'NS');
  assert.equal(initials('Pokhara'), 'P');
});

test('Nepal mobile numbers get the 977 code for WhatsApp', () => {
  assert.equal(whatsappNumber('9800000103'), '9779800000103');
  assert.equal(whatsappNumber('+977 980-000-0103'), '9779800000103');
  assert.equal(whatsappNumber('01-4412345'), '');
  assert.equal(whatsappNumber(null), '');
});

test('reminder text carries the amount, bill and company', () => {
  const en = reminderText({ name: 'Newa Supermarket', amount: '15145', number: 'INV-2083/84-00022', since: '14 Dec 2026', company: 'Himalaya Trading Co.', language: 'en' });
  assert.equal(en, 'Namaste Newa Supermarket, Rs. 15,145 is due on bill INV-2083/84-00022 since 14 Dec 2026. Please pay when you can. Thank you, Himalaya Trading Co.');
  const ne = reminderText({ name: 'Newa', amount: 100, company: 'Himalaya', language: 'ne' });
  assert.match(ne, /^नमस्ते Newa, Rs\. 100 बाँकी छ।/);
  assert.equal(whatsappLink('9800000103', 'a b&c'), 'https://wa.me/9779800000103?text=a%20b%26c');
});

test('a scanned barcode matches the product code exactly, with or without the UPC leading zero', async () => {
  const { matchCode } = await import('../src/lib/scan');
  const products = [{ id: 'a', sku: 'RICE-25' }, { id: 'b', sku: '8901234567890' }, { id: 'c', sku: '036000291452' }, { id: 'd', sku: '' }];
  assert.equal(matchCode(products, 'rice-25')?.id, 'a');
  assert.equal(matchCode(products, ' 8901234567890 ')?.id, 'b');
  assert.equal(matchCode(products, '0036000291452')?.id, 'c', 'UPC-A read as EAN-13');
  assert.equal(matchCode(products, '890123456789'), undefined, 'no partial matches');
  assert.equal(matchCode(products, ''), undefined);
});

test('the till receipt sizes to the roll, escapes text and shows what is still owed', async () => {
  const { receiptHtml, rs } = await import('../src/lib/receipt');
  const labels = { qty: 'Qty', amount: 'Amount', discount: 'Discount', taxable: 'Taxable', vat: 'VAT 13%', total: 'Total', paid: 'Paid', owed: 'Still due', pan: 'PAN', customer: 'Customer', thanks: 'Thank you' };
  const html = receiptHtml({
    width: 58, labels, title: 'Tax invoice', number: 'INV-0042', date: '16 Dec 2026', customer: 'Ram & Sons <Pokhara>',
    company: { name: 'Himalaya Trading Co.', pan: '301234567', invoice_note: 'Goods once sold are not returned' },
    lines: [{ name: 'Basmati rice', quantity: '2', unit: 'bag', unit_price: '1700', net: '3400' }, { name: 'Oil', quantity: '1.5', unit_price: '205', discount: '7.5' }],
    vat: 442, taxable: 3400, total: 3842, paid: 1000, owed: 2842,
  });
  assert.match(html, /size: 58mm auto/);
  assert.match(html, /Ram &amp; Sons &lt;Pokhara&gt;/);
  assert.ok(!html.includes('<Pokhara>'));
  assert.match(html, /2 bag × Rs\. 1,700/);
  assert.match(html, /1\.5 × Rs\. 205/);
  assert.match(html, /Discount<\/td><td class="r">−Rs\. 7\.50/);
  assert.match(html, /Rs\. 300/, 'line net worked out when the server sent none');
  assert.match(html, /Still due<\/td><td class="r">Rs\. 2,842/);
  assert.equal(rs(138130.5), 'Rs. 1,38,130.50');
  assert.equal(rs(-500), '−Rs. 500');
});
