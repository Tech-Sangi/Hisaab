/* Money and numbers the way Nepali traders write them: lakh grouping (1,23,456) and "Rs." */
function group(whole: string) {
  if (whole.length <= 3) return whole;
  const last = whole.slice(-3);
  const rest = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return rest + ',' + last;
}

export function num(value: string | number | null | undefined, decimals = 2): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return '—';
  const fixed = Math.abs(n).toFixed(decimals);
  let [whole, frac] = fixed.split('.');
  frac = frac?.replace(/0+$/, '') ?? '';
  return (n < 0 ? '−' : '') + group(whole) + (frac ? '.' + frac : '');
}

export function npr(value: string | number | null | undefined): string {
  if (value === undefined || value === null || value === '') return '—';
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  const [whole, frac] = Math.abs(n).toFixed(2).split('.');
  return (n < 0 ? '−' : '') + 'Rs. ' + group(whole) + (frac === '00' ? '' : '.' + frac);
}

/* Short form for tight places: Rs. 4.2 lakh, Rs. 1.3 crore. */
export function nprShort(value: string | number): string {
  const n = Number(value);
  const a = Math.abs(n);
  const sign = n < 0 ? '−' : '';
  if (a >= 1e7) return `${sign}Rs. ${(a / 1e7).toFixed(a >= 1e8 ? 0 : 1).replace(/\.0$/, '')} cr`;
  if (a >= 1e5) return `${sign}Rs. ${(a / 1e5).toFixed(a >= 1e6 ? 0 : 1).replace(/\.0$/, '')} lakh`;
  return npr(n);
}

const bsMonths = {
  en: ['Baisakh', 'Jestha', 'Asar', 'Shrawan', 'Bhadra', 'Asoj', 'Kartik', 'Mangsir', 'Poush', 'Magh', 'Falgun', 'Chaitra'],
  ne: ['बैशाख', 'जेठ', 'असार', 'साउन', 'भदौ', 'असोज', 'कात्तिक', 'मंसिर', 'पुस', 'माघ', 'फागुन', 'चैत'],
};

/* "2083-08-23" -> "23 Mangsir 2083" */
export function bsLabel(bs: string, language: 'en' | 'ne', withYear = true) {
  const [y, m, d] = bs.split('-').map(Number);
  return `${d} ${bsMonths[language][m - 1]}${withYear ? ` ${y}` : ''}`;
}

const adMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/* "2026-12-14" -> "14 Dec 2026". Dates are calendar days, never shifted by time zone. */
export function adLabel(iso: string, withYear = true) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${adMonths[m - 1]}${withYear ? ` ${y}` : ''}`;
}

export function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(b.slice(0, 10) + 'T12:00:00Z') - Date.parse(a.slice(0, 10) + 'T12:00:00Z')) / 86400000);
}

export function addDays(iso: string, days: number) {
  const d = new Date(iso.slice(0, 10) + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase();

/* Nepal's fiscal year starts on 1 Shrawan, so BS 2083/84 runs from July 2026 to July 2027. */
export function fiscalLabel(bs: string, calendar: 'ad' | 'bs') {
  const start = Number(bs.split('/')[0]) - 57;
  return calendar === 'bs' || !Number.isFinite(start) ? bs : `${start}/${String(start + 1).slice(-2)}`;
}
