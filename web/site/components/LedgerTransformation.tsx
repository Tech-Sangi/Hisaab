/*
 * The page's signature: "From scattered records to financial clarity". The paper of a Nepali shop (bahi-khata,
 * carbon bill book, job ticket, receipts on a spike, calculator, rice sack with chalk tally, QR standee, cheque,
 * delivery challan) is scrubbed by scroll into records, then connected, then assembled into Hisaab, then
 * cleared into the overview. One table of positions (STATES) drives both the scrubbed GSAP timeline on wide
 * screens and the five still frames shown on phones and under reduced motion. The stage is sticky, not pinned
 * by script, so scrolling is never taken over. Figures come from ./demo and are fictional.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  CASH_AFTER,
  OVERDUE,
  PROFIT_AFTER,
  RICE_PURCHASE,
  SALE,
  SALE_TOTAL,
  STOCK_AFTER,
  TO_COLLECT,
  rs,
} from './demo';
import { css } from './cssom';

const W = 960;
const H = 600;
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

type S = { x: number; y: number; r?: number; w: number; h: number; o?: number };
type Id = 'khata' | 'billbook' | 'job' | 'receipt' | 'calc' | 'sack' | 'qr' | 'cheque' | 'grn';
const IDS: Id[] = ['khata', 'billbook', 'job', 'receipt', 'calc', 'sack', 'qr', 'cheque', 'grn'];

/* Positions in a 960 × 600 design space, per stage (0 scattered, 1 records, 2 connected, 3 assembled, 4 overview). */
const R1 = { w: 290, h: 54 };
const R2 = { w: 250, h: 54 };
const STATES: Record<Id, S[]> = {
  khata: [
    { x: 40, y: 70, r: -8, w: 220, h: 160 },
    { x: 500, y: 270, ...R1 },
    { x: 690, y: 290, ...R2 },
    { x: 190, y: 338, w: 300, h: 44 },
    { x: 190, y: 338, w: 300, h: 44, o: 0 },
  ],
  billbook: [
    { x: 290, y: 40, r: 5, w: 170, h: 210 },
    { x: 170, y: 130, ...R1 },
    { x: 20, y: 120, ...R2 },
    { x: 520, y: 118, w: 380, h: 44 },
    { x: 520, y: 118, w: 380, h: 44, o: 0 },
  ],
  job: [
    { x: 480, y: 60, r: -4, w: 160, h: 130 },
    { x: 170, y: 270, ...R1 },
    { x: 20, y: 300, ...R2 },
    { x: 190, y: 228, w: 300, h: 44 },
    { x: 190, y: 228, w: 300, h: 44, o: 0 },
  ],
  receipt: [
    { x: 650, y: 40, r: 7, w: 120, h: 160 },
    { x: 500, y: 340, ...R1 },
    { x: 690, y: 390, ...R2 },
    { x: 520, y: 318, w: 380, h: 44 },
    { x: 520, y: 318, w: 380, h: 44, o: 0 },
  ],
  calc: [
    { x: 800, y: 80, r: 10, w: 120, h: 170 },
    { x: 830, y: 110, r: 18, w: 120, h: 170, o: 0 },
    { x: 830, y: 110, r: 18, w: 120, h: 170, o: 0 },
    { x: 830, y: 110, r: 18, w: 120, h: 170, o: 0 },
    { x: 830, y: 110, r: 18, w: 120, h: 170, o: 0 },
  ],
  sack: [
    { x: 60, y: 320, r: 3, w: 180, h: 200 },
    { x: 170, y: 340, ...R1 },
    { x: 355, y: 120, ...R2 },
    { x: 190, y: 118, w: 300, h: 44 },
    { x: 190, y: 118, w: 300, h: 44, o: 0 },
  ],
  qr: [
    { x: 300, y: 330, r: -9, w: 130, h: 170 },
    { x: 170, y: 200, ...R1 },
    { x: 690, y: 90, ...R2 },
    { x: 520, y: 168, w: 380, h: 44 },
    { x: 520, y: 168, w: 380, h: 44, o: 0 },
  ],
  cheque: [
    { x: 460, y: 350, r: 6, w: 250, h: 110 },
    { x: 500, y: 200, ...R1 },
    { x: 690, y: 190, ...R2 },
    { x: 520, y: 268, w: 380, h: 44 },
    { x: 520, y: 268, w: 380, h: 44, o: 0 },
  ],
  grn: [
    { x: 730, y: 320, r: -5, w: 180, h: 150 },
    { x: 500, y: 130, ...R1 },
    { x: 355, y: 300, ...R2 },
    { x: 520, y: 218, w: 380, h: 44 },
    { x: 520, y: 218, w: 380, h: 44, o: 0 },
  ],
};

const RECORDS: Record<Id, { kind: string; title: string; value: string; tone: string }> = {
  khata: { kind: 'Due', title: 'Pokhara Mart, 64 days late', value: rs(64200), tone: 'risk' },
  billbook: { kind: 'Sale', title: SALE.customer, value: rs(SALE_TOTAL), tone: 'sale' },
  job: { kind: 'Job', title: 'Wedding cards ×300, designing', value: rs(18000), tone: 'job' },
  receipt: { kind: 'Expense', title: 'Transport, Sajha Yatayat', value: rs(1850), tone: 'money' },
  calc: { kind: '', title: '', value: '', tone: '' },
  sack: { kind: 'Stock', title: 'Basmati rice, 25 kg', value: `${STOCK_AFTER[0].qty} bags`, tone: 'stock' },
  qr: { kind: 'QR', title: 'Fonepay QR, from the sale', value: rs(SALE_TOTAL), tone: 'money' },
  cheque: { kind: 'Cheque', title: 'From Pokhara Mart', value: rs(25000), tone: 'money' },
  grn: {
    kind: 'Purchase',
    title: RICE_PURCHASE.supplier,
    value: rs(RICE_PURCHASE.qty * RICE_PURCHASE.cost),
    tone: 'stock',
  },
};

const STAGES: { title: string; text: ReactNode }[] = [
  {
    title: 'Scattered records',
    text: 'The bahi-khata, a carbon bill book, receipts on a spike, a cheque in the drawer, chalk marks on the sacks and a calculator to add it all up.',
  },
  {
    title: 'Every paper becomes a record',
    text: 'Each bill, receipt, cheque and delivery is entered once, dated in BS or AD. The calculator can go back in the drawer.',
  },
  {
    title: 'Records that know about each other',
    text: 'A sale takes rice off the shelf and puts money in the QR account. A delivery adds stock. A cheque brings a customer’s dues down.',
  },
  {
    title: 'One set of books',
    text: 'Sales, purchases, jobs, stock and money sit in the same books, each posted as balanced double entries.',
  },
  {
    title: 'The whole business on one screen',
    text: 'Cash and bank, who owes you, this month’s profit and what to reorder, the moment you open Hisaab.',
  },
];

/*
 * Connector paths for stage 2, in design-space coordinates. Each runs edge to edge between two record cards:
 * sale to stock, sale to the QR account (arched under the column headings, over the stock card), sale to the job,
 * stock to the purchase, and the cheque down to the due it reduces. Nothing ends in open space.
 */
const LINKS = [
  'M270 147 L355 147',
  'M245 120 C300 88 640 88 690 112',
  'M145 174 L145 300',
  'M480 174 L480 300',
  'M815 244 L815 290',
];

const place = (s: S): CSSProperties => ({
  width: s.w,
  height: s.h,
  opacity: s.o ?? 1,
  transform: `translate(${s.x}px, ${s.y}px) rotate(${s.r ?? 0}deg)`,
});

function Paper({ id }: { id: Id }) {
  switch (id) {
    case 'khata':
      return (
        <div className="lp lp-khata">
          <span lang="ne">बही खाता</span>
          <small lang="ne">२०८३/८४</small>
        </div>
      );
    case 'billbook':
      return (
        <div className="lp lp-bill">
          <b>
            Bill <span>No. 128</span>
          </b>
          <i />
          <i />
          <i />
          <i />
          <em>13,940/-</em>
        </div>
      );
    case 'job':
      return (
        <div className="lp lp-job">
          <b>Job ticket</b>
          <span>Wedding cards ×300</span>
          <span>Advance 5,000</span>
        </div>
      );
    case 'receipt':
      return (
        <div className="lp lp-spike">
          <i />
          <span>Rs 1,850</span>
          <span>Rs 640</span>
          <span>Rs 2,200</span>
        </div>
      );
    case 'calc':
      return (
        <div className="lp lp-calc">
          <span>13940</span>
          <i />
        </div>
      );
    case 'sack':
      return (
        <div className="lp lp-sack">
          <span>BASMATI</span>
          <b>|||| |||| ||||</b>
          <em>38</em>
        </div>
      );
    case 'qr':
      return (
        <div className="lp lp-qr">
          <i />
          <span>Scan to pay</span>
        </div>
      );
    case 'cheque':
      return (
        <div className="lp lp-cheque">
          <span>Pay Shrestha Kirana Pasal</span>
          <span>Rupees twenty-five thousand only</span>
          <b>25,000/-</b>
        </div>
      );
    case 'grn':
      return (
        <div className="lp lp-challan">
          <b>Challan</b>
          <span>Basmati rice, 50 bags</span>
          <span>Nepal Agro Suppliers</span>
        </div>
      );
  }
}

function Stage({ stage, refs }: { stage: number; refs?: { current: Record<string, Element | null> } }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.6);
  useIsoLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setScale(el.clientWidth / W);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const set = (k: string) => (el: Element | null) => {
    if (refs) refs.current[k] = el;
  };
  // Every style below goes through css() (the CSSOM), not a style="" attribute the CSP would refuse.
  const at = (k: string, style: Parameters<typeof css>[0]) => css(style, set(k));
  const paper = stage === 0;
  return (
    <div className="ltx-canvas" ref={css({ height: H * scale }, box)} aria-hidden="true">
      <div className="ltx-space" ref={css({ transform: `scale(${scale})` })}>
        <div className="ltx-frame" ref={at('frame', { opacity: stage >= 3 ? 1 : 0 })}>
          <div className="ltx-frame-side">
            <b>
              hisaab<span>.</span>
            </b>
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
          <div className="ltx-frame-top" />
          <div className="ltx-frame-labels" ref={at('labels', { opacity: stage === 3 ? 1 : 0 })}>
            <span ref={css({ left: 160, top: 64 })}>Stock</span>
            <span ref={css({ left: 160, top: 174 })}>Jobs</span>
            <span ref={css({ left: 160, top: 284 })}>To collect</span>
            <span ref={css({ left: 490, top: 64 })}>Recent activity</span>
          </div>
          <div className="ltx-dash" ref={at('dash', { opacity: stage === 4 ? 1 : 0 })}>
            <div className="ltx-dash-tile">
              <span>Cash and bank</span>
              <strong>{rs(CASH_AFTER)}</strong>
            </div>
            <div className="ltx-dash-tile">
              <span>To collect</span>
              <strong>{rs(TO_COLLECT)}</strong>
              <small>{rs(OVERDUE)} overdue</small>
            </div>
            <div className="ltx-dash-tile is-lime">
              <span>Profit this month</span>
              <strong>{rs(PROFIT_AFTER)}</strong>
            </div>
            <div className="ltx-dash-chart">
              <span>Cash and bank, last 90 days</span>
              <svg viewBox="0 0 400 110" preserveAspectRatio="none">
                <path d="M0 80 C40 76 70 84 110 78 S180 70 220 74 S290 66 320 52 S370 20 400 14" />
              </svg>
            </div>
            <div className="ltx-dash-alert">
              <span>Reorder soon</span>
              <strong>Basmati rice, {STOCK_AFTER[0].qty} bags left</strong>
              <small>Reorder level is {STOCK_AFTER[0].reorder}</small>
            </div>
          </div>
        </div>
        <svg className="ltx-links" viewBox={`0 0 ${W} ${H}`} width={W} height={H}>
          {LINKS.map((d, i) => (
            <path
              key={i}
              ref={at(`link${i}`, { strokeDashoffset: stage === 2 ? 0 : 1, opacity: stage === 2 ? 1 : 0 })}
              d={d}
              pathLength={1}
            />
          ))}
        </svg>
        <div className="ltx-heads" ref={at('heads', { opacity: stage === 2 ? 1 : 0 })}>
          <span ref={css({ left: 20 })}>Sales and jobs</span>
          <span ref={css({ left: 355 })}>Stock</span>
          <span ref={css({ left: 690 })}>Money</span>
        </div>
        {IDS.map(id => {
          const r = RECORDS[id];
          return (
            <div key={id} className={`ltx-obj ltx-${id}`} ref={at(id, place(STATES[id][stage]))}>
              <div className="ltx-paper" ref={css({ opacity: paper ? 1 : 0 })}>
                <Paper id={id} />
              </div>
              {id !== 'calc' && (
                <div className={`ltx-record tone-${r.tone}`} ref={css({ opacity: paper ? 0 : 1 })}>
                  <span className="ltx-kind">{r.kind}</span>
                  <span className="ltx-title">{r.title}</span>
                  <b>{r.value}</b>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* The record cards as plain flowing HTML, for the phone stills. */
function Record({ id }: { id: Id }) {
  const r = RECORDS[id];
  return (
    <div className={`ltx-record tone-${r.tone}`}>
      <span className="ltx-kind">{r.kind}</span>
      <span className="ltx-title">{r.title}</span>
      <b>{r.value}</b>
    </div>
  );
}

/* Which records sit together in stages 2 and 3, read from the same layout the wide scene uses. */
const GROUPS: { title: string; ids: Id[] }[] = [
  { title: 'Sales and jobs', ids: ['billbook', 'job'] },
  { title: 'Stock', ids: ['sack', 'grn'] },
  { title: 'Money', ids: ['qr', 'cheque', 'khata', 'receipt'] },
];
const BOOKS: { title: string; ids: Id[] }[] = [
  { title: 'Stock', ids: ['sack'] },
  { title: 'Jobs', ids: ['job'] },
  { title: 'To collect', ids: ['khata'] },
  { title: 'Recent activity', ids: ['billbook', 'qr', 'cheque'] },
];

/*
 * Phones: the 960-wide scene shrinks to about a third, which left its card text 3-4px tall. From stage 1 on,
 * the still shows the same records and figures laid out for the width instead. Stage 0 stays the picture of
 * the papers. Decorative and hidden from screen readers; the step text says the same thing.
 */
function PhoneStill({ stage }: { stage: number }) {
  if (stage === 0) return <Stage stage={0} />;
  if (stage === 1)
    return (
      <div className="ltx-phone" aria-hidden="true">
        {IDS.filter(id => id !== 'calc').map(id => (
          <Record key={id} id={id} />
        ))}
      </div>
    );
  if (stage === 2)
    return (
      <div className="ltx-phone" aria-hidden="true">
        {GROUPS.map(g => (
          <div key={g.title} className="ltx-phone-group">
            <span className="ltx-phone-head">{g.title}</span>
            {g.ids.map(id => (
              <Record key={id} id={id} />
            ))}
          </div>
        ))}
      </div>
    );
  if (stage === 3)
    return (
      <div className="ltx-phone ltx-phone-window" aria-hidden="true">
        <b className="ltx-phone-brand">
          hisaab<span>.</span>
        </b>
        {BOOKS.map(g => (
          <div key={g.title} className="ltx-phone-group">
            <span className="ltx-phone-label">{g.title}</span>
            {g.ids.map(id => (
              <Record key={id} id={id} />
            ))}
          </div>
        ))}
      </div>
    );
  return (
    <div className="ltx-phone ltx-phone-window ltx-dash ltx-phone-dash" aria-hidden="true">
      <div className="ltx-dash-tile">
        <span>Cash and bank</span>
        <strong>{rs(CASH_AFTER)}</strong>
      </div>
      <div className="ltx-dash-tile">
        <span>To collect</span>
        <strong>{rs(TO_COLLECT)}</strong>
        <small>{rs(OVERDUE)} overdue</small>
      </div>
      <div className="ltx-dash-tile is-lime">
        <span>Profit this month</span>
        <strong>{rs(PROFIT_AFTER)}</strong>
      </div>
      <div className="ltx-dash-alert">
        <span>Reorder soon</span>
        <strong>Basmati rice, {STOCK_AFTER[0].qty} bags left</strong>
        <small>Reorder level is {STOCK_AFTER[0].reorder}</small>
      </div>
    </div>
  );
}

export function LedgerTransformation() {
  const root = useRef<HTMLElement>(null);
  const refs = useRef<Record<string, Element | null>>({});
  const [stage, setStage] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let revert: (() => void) | undefined;
    const wide = window.matchMedia('(min-width: 900px)');
    const start = async () => {
      wide.removeEventListener('change', onWide);
      const [{ gsap }, { ScrollTrigger }] = await Promise.all([import('gsap'), import('gsap/ScrollTrigger')]);
      if (cancelled || !root.current) return;
      gsap.registerPlugin(ScrollTrigger);
      const mm = gsap.matchMedia();
      revert = () => mm.revert();
      mm.add('(min-width: 900px) and (prefers-reduced-motion: no-preference)', () => {
        const el = refs.current;
        const at = (k: number) => (k - 1) * 1.5; // transition k (1..4) starts here, lasts 1
        const vars = (s: S) => ({ x: s.x, y: s.y, rotation: s.r ?? 0, width: s.w, height: s.h, opacity: s.o ?? 1 });
        IDS.forEach(id => gsap.set(el[id], vars(STATES[id][0])));
        gsap.set(
          IDS.map(id => el[id]?.querySelector('.ltx-paper')),
          { opacity: 1 },
        );
        gsap.set(IDS.map(id => el[id]?.querySelector('.ltx-record')).filter(Boolean), { opacity: 0 });
        const links = LINKS.map((_, i) => el[`link${i}`]);
        gsap.set(links, { strokeDashoffset: 1, opacity: 0 });
        gsap.set([el.heads, el.labels, el.dash], { opacity: 0 });
        gsap.set(el.frame, { opacity: 0, scale: 0.94, transformOrigin: '50% 50%' });

        const tl = gsap.timeline({
          defaults: { ease: 'power2.inOut', duration: 1 },
          scrollTrigger: {
            trigger: root.current,
            start: 'top top',
            end: 'bottom bottom',
            scrub: 0.6,
            // The scroll position, not tl.time(): the scrubbed timeline trails it, which made the caption lag a stage.
            onUpdate: self => {
              const t = self.progress * tl.duration();
              setStage([1, 2, 3, 4].filter(k => t > at(k) + 0.5).length);
            },
          },
        });
        // Stage 5 clears the records quickly so they are gone before the overview fades in over the same spot.
        for (let k = 1; k <= 4; k++)
          IDS.forEach(id => tl.to(el[id], { ...vars(STATES[id][k]), ...(k === 4 && { duration: 0.35 }) }, at(k)));
        tl.to(
          IDS.map(id => el[id]?.querySelector('.ltx-paper')),
          { opacity: 0, duration: 0.6 },
          at(1),
        );
        tl.to(
          IDS.map(id => el[id]?.querySelector('.ltx-record')).filter(Boolean),
          { opacity: 1, duration: 0.7 },
          at(1) + 0.3,
        );
        tl.to(el.heads, { opacity: 1, duration: 0.5 }, at(2) + 0.4);
        tl.to(links, { opacity: 1, duration: 0.2 }, at(2) + 0.3);
        tl.to(links, { strokeDashoffset: 0, duration: 0.7, stagger: 0.08 }, at(2) + 0.35);
        tl.to([...links, el.heads], { opacity: 0, duration: 0.4 }, at(3));
        tl.to(el.frame, { opacity: 1, scale: 1 }, at(3));
        tl.to(el.labels, { opacity: 1, duration: 0.5 }, at(3) + 0.5);
        tl.to(el.labels, { opacity: 0, duration: 0.4 }, at(4));
        tl.to(el.dash, { opacity: 1, duration: 0.7 }, at(4) + 0.4);
        tl.to({}, { duration: 0.8 }); // hold the overview before the section scrolls away

        /*
         * ScrollTrigger measures where the section starts and ends once, then again only when the window is resized.
         * Anything that changes the page's height afterwards (late fonts, the pre-rendered page being hidden or shown
         * around sign-in, content above the section growing) would leave those numbers stale, and a scene measured
         * too far down stays on step 1 however far you scroll. So measure again whenever the section moves or changes
         * size, or the page's height changes, and once the web fonts have loaded. (The scene is set up after
         * hydration, so React has already shown the page by the time it first measures.)
         */
        const section = root.current!;
        const where = () => {
          const r = section.getBoundingClientRect();
          return `${Math.round(r.top + window.scrollY)} ${Math.round(r.height)} ${document.documentElement.scrollHeight}`;
        };
        let frame = 0;
        let last = where();
        const remeasure = (always = false) => {
          cancelAnimationFrame(frame);
          frame = requestAnimationFrame(() => {
            const now = where();
            if (now === last && !always) return;
            last = now;
            ScrollTrigger.refresh();
          });
        };
        const ro = new ResizeObserver(() => remeasure());
        ro.observe(document.body);
        ro.observe(section);
        document.fonts?.ready.then(() => remeasure(true));
        return () => {
          ro.disconnect();
          cancelAnimationFrame(frame);
          setStage(0);
        };
      });
    };
    const onWide = () => wide.matches && start();
    if (wide.matches) start();
    else wide.addEventListener('change', onWide);
    return () => {
      cancelled = true;
      wide.removeEventListener('change', onWide);
      revert?.();
    };
  }, []);

  return (
    <section className="ltx" ref={root} aria-labelledby="ltx-heading">
      <div className="ltx-sticky">
        <div className="site-wrap ltx-grid">
          <div className="ltx-copy">
            <h2 id="ltx-heading">From scattered records to financial clarity</h2>
            <ol className="ltx-steps">
              {STAGES.map((s, i) => (
                <li key={s.title} className={i === stage ? 'is-now' : i < stage ? 'is-past' : ''}>
                  <h3>{s.title}</h3>
                  {/* The inner span is the grid item that collapses (0fr) on wide screens; bare text can't. */}
                  <p>
                    <span>{s.text}</span>
                  </p>
                  <div className="ltx-snap">
                    <PhoneStill stage={i} />
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div className="ltx-scene">
            <Stage stage={0} refs={refs} />
          </div>
        </div>
      </div>
    </section>
  );
}
