/*
 * A till receipt for the small thermal printers shop counters use (58 mm or 80 mm roll). It is plain HTML
 * printed through Android's print system, so it works with any printer that has a print service on the
 * phone (most Bluetooth/USB thermal printers ship one, or an app like RawBT provides it). Black on white,
 * the system's monospace font, no images: thermal heads print text cleanly and nothing else well.
 *
 * No React Native imports, so the output is unit-tested.
 */

export type ReceiptWidth = 58 | 80;

export type ReceiptInput = {
  width: ReceiptWidth;
  company: { name: string; address?: string; phone?: string; pan?: string; vat_registered?: boolean; invoice_note?: string };
  title: string;              // "Tax invoice", "Receipt", "Quotation"
  number: string | null;
  date: string;               // already formatted for the reader (AD or BS)
  customer?: string | null;
  lines: { name: string; quantity: string; unit?: string; unit_price: string; discount?: string; net?: string }[];
  taxable?: number;
  vat?: number;
  total: number;
  paid?: number;              // for a sale: what has been paid so far
  owed?: number;
  note?: string;
  labels: { qty: string; amount: string; discount: string; taxable: string; vat: string; total: string; paid: string; owed: string; pan: string; customer: string; thanks: string };
};

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/* Rs. with lakh grouping and paisa only when there are some, like the screen. */
export function rs(value: number) {
  const neg = value < 0; const v = Math.abs(Math.round(value * 100) / 100);
  const [whole, frac] = v.toFixed(2).split('.');
  const last3 = whole.slice(-3); const rest = whole.slice(0, -3);
  const grouped = rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last3 : last3;
  return `${neg ? '−' : ''}Rs. ${grouped}${frac === '00' ? '' : '.' + frac}`;
}

const qty = (q: string) => { const n = Number(q); return Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000); };

export function receiptHtml(r: ReceiptInput) {
  const L = r.labels;
  const row = (label: string, value: string, strong = false) => `<tr class="${strong ? 'strong' : ''}"><td>${esc(label)}</td><td class="r">${esc(value)}</td></tr>`;
  const items = r.lines.map(x => {
    const net = x.net !== undefined && x.net !== '' ? Number(x.net) : Number(x.quantity) * Number(x.unit_price) - Number(x.discount || 0);
    const unit = x.unit && x.unit !== 'base' && x.unit !== 'pack' ? ' ' + x.unit : '';
    // The discount gets its own line: on a 58 mm roll it doesn't fit beside the price.
    const disc = Number(x.discount) > 0 ? `<tr><td>${esc(L.discount)}</td><td class="r">−${esc(rs(Number(x.discount)))}</td></tr>` : '';
    return `<div class="item"><div>${esc(x.name)}</div><table><tr><td>${esc(qty(x.quantity) + unit)} × ${esc(rs(Number(x.unit_price)))}</td><td class="r">${esc(rs(net))}</td></tr>${disc}</table></div>`;
  }).join('');
  const totals = [
    r.vat && r.vat > 0 ? row(L.taxable, rs(r.taxable ?? r.total - r.vat)) + row(L.vat, rs(r.vat)) : '',
    row(L.total, rs(r.total), true),
    r.paid !== undefined && r.owed !== undefined && r.owed > 0 ? row(L.paid, rs(r.paid)) + row(L.owed, rs(r.owed), true) : '',
  ].join('');
  const base = r.width === 58 ? 11 : 13;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<style>
@page { size: ${r.width}mm auto; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; padding: 3mm ${r.width === 58 ? 2 : 4}mm 8mm; width: ${r.width}mm; font: ${base}px/1.35 ui-monospace, "Roboto Mono", "Noto Sans Mono", monospace; color: #000; background: #fff; }
h1 { font-size: ${base + 4}px; margin: 0 0 1mm; text-align: center; }
.c { text-align: center; } .r { text-align: right; white-space: nowrap; }
.rule { border-top: 1px dashed #000; margin: 2mm 0; }
table { width: 100%; border-collapse: collapse; } td { padding: 0; vertical-align: top; }
.item { margin-bottom: 1.5mm; } .strong td { font-weight: 700; font-size: ${base + 2}px; }
.meta td:first-child { padding-right: 2mm; }
</style></head><body>
<h1>${esc(r.company.name)}</h1>
${r.company.address ? `<div class="c">${esc(r.company.address)}</div>` : ''}
${r.company.phone ? `<div class="c">${esc(r.company.phone)}</div>` : ''}
${r.company.pan ? `<div class="c">${esc(L.pan)} ${esc(r.company.pan)}</div>` : ''}
<div class="rule"></div>
<div class="c"><b>${esc(r.title)}</b></div>
<table class="meta">${r.number ? `<tr><td>${esc(r.number)}</td><td class="r">${esc(r.date)}</td></tr>` : `<tr><td></td><td class="r">${esc(r.date)}</td></tr>`}
${r.customer ? `<tr><td colspan="2">${esc(L.customer)}: ${esc(r.customer)}</td></tr>` : ''}</table>
<div class="rule"></div>
${items}
${items ? '<div class="rule"></div>' : ''}
<table>${totals}</table>
${r.note ? `<div class="rule"></div><div>${esc(r.note)}</div>` : ''}
${r.company.invoice_note ? `<div class="rule"></div><div class="c">${esc(r.company.invoice_note)}</div>` : ''}
<div class="rule"></div><div class="c">${esc(L.thanks)}</div>
</body></html>`;
}
