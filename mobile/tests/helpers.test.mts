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
