/*
 * The public user guide, /guide and /ne/guide, in English and Nepali.
 * Design notes (CLAUDE.md): it reads like the shop's own manual. One column of text at a readable width, the app's
 * real screenshots with numbered markers that match the steps under them, and a contents list that follows you down
 * the page. Nothing decorative moves; the only motion is the contents list marking where you are.
 * Markers are drawn in SVG, not positioned with style="", so the strict CSP (style-src 'self') holds.
 */
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Page, usePageMeta } from '../layout';
import { NotFound } from '..';
import { SHORTCUTS } from '../../keys';
import { LABELS } from './labels';
import pinsEn from './pins-en.json';
import { CHAPTERS, GLOSSARY, GUIDE_LEDE, GUIDE_TITLE, ROLES, UI, chapterOf, guidePath } from './data';
import type { Block, Chapter, Lang, Step, Text } from './types';

type Pins = Record<string, { w: number; h: number; pins: { n: number; x: number; y: number }[] }>;
const PINS = pinsEn as Pins;

const pick = (text: Text, lang: Lang) => text[lang];

/* Inline marks: {{Label}} an app label, **strong**, [text](#section). */
const MARKS = /\{\{(.+?)\}\}|\*\*(.+?)\*\*|\[(.+?)\]\(#([\w-]+)\)/g;

function Rich({ text, lang }: { text: string; lang: Lang }) {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(MARKS)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const key = m.index;
    if (m[1] !== undefined) {
      const label = m[1];
      const ne = LABELS[label] ?? label;
      out.push(
        lang === 'ne' && ne !== label ? (
          <Fragment key={key}>
            <b className="guide-ui">{ne}</b>
            <span className="guide-en" lang="en">
              {' '}
              ({label})
            </span>
          </Fragment>
        ) : (
          <b key={key} className="guide-ui" lang={lang === 'ne' ? 'en' : undefined}>
            {label}
          </b>
        ),
      );
    } else if (m[2] !== undefined) out.push(<strong key={key}>{m[2]}</strong>);
    else {
      const chapter = chapterOf(m[4]);
      const to = chapter ? `${guidePath(lang, chapter.slug)}${chapter.slug === m[4] ? '' : '#' + m[4]}` : '#' + m[4];
      out.push(
        <Link key={key} to={to}>
          {m[3]}
        </Link>,
      );
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

/** Plain text for search: marks stripped, labels in both languages so either finds them. */
const plain = (text: string) =>
  text.replace(MARKS, (_, label, strong, link) =>
    label !== undefined ? `${LABELS[label] ?? label} ${label}` : (strong ?? link),
  );

function Figure({ block, lang }: { block: Extract<Block, { fig: string }>; lang: Lang }) {
  const shot = PINS[block.fig];
  const used = new Set(block.steps.map(s => s[0]).filter((n): n is number => n !== null));
  const pins = shot?.pins.filter(p => used.has(p.n)) ?? [];
  const w = shot?.w ?? 1280;
  const h = shot?.h ?? 800;
  // About 26 px across on screen, whatever the picture's own size: the picture is shown at most 780 px wide
  // (420 px for a narrow one), so the marker is sized in the picture's units to come out that big.
  const r = (13 * w) / Math.min(w, block.narrow ? 420 : 780);
  return (
    <figure className={`guide-fig${block.narrow ? ' narrow' : ''}`}>
      <div className="guide-shot">
        <img
          src={`/guide/img/en/${block.fig}.webp`}
          width={w}
          height={h}
          alt={pick(block.alt, lang)}
          loading="lazy"
          decoding="async"
        />
        {pins.length > 0 && (
          <svg viewBox={`0 0 ${w} ${h}`} aria-hidden="true" focusable="false">
            {pins.map(p => (
              <g key={p.n} transform={`translate(${((p.x * w) / 100).toFixed(1)} ${((p.y * h) / 100).toFixed(1)})`}>
                <circle r={r} />
                <text dy={r * 0.38} fontSize={r * 1.1}>
                  {p.n}
                </text>
              </g>
            ))}
          </svg>
        )}
      </div>
      <ol className="guide-steps">
        {block.steps.map((step: Step, i) => (
          <li key={i}>
            {step[0] !== null ? (
              <span className="guide-pin">
                <span className="sr-only">{lang === 'ne' ? 'चिन्ह ' : 'Marker '}</span>
                {step[0]}
              </span>
            ) : (
              <span className="guide-pin blank" aria-hidden="true" />
            )}
            <span>
              <Rich text={lang === 'ne' ? step[2] : step[1]} lang={lang} />
            </span>
          </li>
        ))}
      </ol>
    </figure>
  );
}

function Keys({ keys }: { keys: string }) {
  // Shown as on a PC so the page is the same for every visitor; UI.macNote covers ⌘.
  const parts = keys.replace('⌘', 'Ctrl').split(' ');
  return (
    <>
      {parts.map((k, i) => (
        <Fragment key={i}>
          {i > 0 && ' '}
          <kbd>{k}</kbd>
        </Fragment>
      ))}
    </>
  );
}

function BlockView({ block, lang }: { block: Block; lang: Lang }) {
  if ('p' in block)
    return (
      <p>
        <Rich text={pick(block.p, lang)} lang={lang} />
      </p>
    );
  if ('tip' in block || 'warn' in block) {
    const warn = 'warn' in block;
    return (
      <aside className={`guide-note${warn ? ' warn' : ''}`}>
        <strong>{pick(warn ? UI.warn : UI.tip, lang)}</strong>
        <p>
          <Rich text={pick(warn ? block.warn : block.tip, lang)} lang={lang} />
        </p>
      </aside>
    );
  }
  if ('fig' in block) return <Figure block={block} lang={lang} />;
  if ('phones' in block)
    return (
      <div className="guide-phones">
        {(['phone-overview', 'phone-sale'] as const).map(name => (
          <figure key={name}>
            <img
              src={`/guide/img/en/${name}.webp`}
              width={PINS[name].w}
              height={PINS[name].h}
              alt={pick(name === 'phone-overview' ? UI.phoneOverview : UI.phoneSale, lang)}
              loading="lazy"
              decoding="async"
            />
            <figcaption>{pick(name === 'phone-overview' ? UI.phoneOverview : UI.phoneSale, lang)}</figcaption>
          </figure>
        ))}
      </div>
    );
  if ('roles' in block)
    return (
      <div className="guide-table" role="region" aria-label={pick(UI.role, lang)} tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">{pick(UI.role, lang)}</th>
              <th scope="col">{pick(UI.canDo, lang)}</th>
              <th scope="col">{pick(UI.typical, lang)}</th>
            </tr>
          </thead>
          <tbody>
            {ROLES.map(([role, can, who]) => (
              <tr key={role.en}>
                <th scope="row">{pick(role, lang)}</th>
                <td>{pick(can, lang)}</td>
                <td>{pick(who, lang)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  if ('shortcuts' in block)
    return (
      <>
        {(['general', 'go', 'editing'] as const).map(group => (
          <section key={group} className="guide-keys" aria-label={pick(UI.groups[group], lang)}>
            <h3>{pick(UI.groups[group], lang)}</h3>
            <dl>
              {SHORTCUTS.filter(s => s.group === group).map(s => (
                <div key={s.keys}>
                  <dt>
                    <Keys keys={s.keys} />
                  </dt>
                  <dd>{lang === 'ne' ? s.ne : s.en}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <p className="guide-small">{pick(UI.macNote, lang)}</p>
      </>
    );
  if ('glossary' in block)
    return (
      <dl className="guide-glossary">
        {GLOSSARY.map(([term, meaning]) => (
          <div key={term.en} id={'term-' + term.en.toLowerCase().replace(/[^a-z]+/g, '-')}>
            <dt>
              {pick(term, lang)}
              <span lang={lang === 'ne' ? 'en' : 'ne'}>{lang === 'ne' ? term.en : term.ne}</span>
            </dt>
            <dd>{pick(meaning, lang)}</dd>
          </div>
        ))}
      </dl>
    );
  return (
    <dl className="guide-faq">
      {block.faq.map(([q, a]) => (
        <div key={q.en}>
          <dt>{pick(q, lang)}</dt>
          <dd>
            <Rich text={pick(a, lang)} lang={lang} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

/* The page's language for screen readers and fonts; the pre-rendered file already says so. */
function useLang(lang: Lang) {
  useEffect(() => {
    document.documentElement.lang = lang;
    return () => {
      document.documentElement.lang = 'en';
    };
  }, [lang]);
}

function Switch({ lang, slug }: { lang: Lang; slug?: string }) {
  const other: Lang = lang === 'ne' ? 'en' : 'ne';
  return (
    <Link className="guide-switch" to={guidePath(other, slug)} hrefLang={other} lang={other}>
      {pick(UI.other, lang)}
    </Link>
  );
}

type Hit = { chapter: Chapter; id: string; title: string; text: string };

function useIndex(lang: Lang) {
  return useMemo(() => {
    const hits: Hit[] = [];
    for (const chapter of CHAPTERS)
      for (const s of chapter.sections) {
        const words: string[] = [pick(s.title, lang)];
        for (const b of s.blocks) {
          if ('p' in b) words.push(plain(pick(b.p, lang)));
          if ('tip' in b) words.push(plain(pick(b.tip, lang)));
          if ('warn' in b) words.push(plain(pick(b.warn, lang)));
          if ('fig' in b) b.steps.forEach(st => words.push(plain(lang === 'ne' ? st[2] : st[1])));
          if ('faq' in b) b.faq.forEach(([q, a]) => words.push(pick(q, lang), plain(pick(a, lang))));
          if ('glossary' in b) GLOSSARY.forEach(([t, m]) => words.push(t.en, t.ne, pick(m, lang)));
          if ('roles' in b) ROLES.forEach(r => words.push(...r.map(x => pick(x, lang))));
          if ('shortcuts' in b) SHORTCUTS.forEach(k => words.push(k.keys, lang === 'ne' ? k.ne : k.en));
        }
        hits.push({ chapter, id: s.id, title: pick(s.title, lang), text: words.join(' ') });
      }
    return hits;
  }, [lang]);
}

function Search({ lang }: { lang: Lang }) {
  const [query, setQuery] = useState('');
  const index = useIndex(lang);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length
    ? index.filter(h => {
        const hay = (h.title + ' ' + h.text).toLowerCase();
        return words.every(w => hay.includes(w));
      })
    : [];
  return (
    <div className="guide-search" role="search">
      <label htmlFor="guide-q">{pick(UI.search, lang)}</label>
      <input
        id="guide-q"
        type="search"
        value={query}
        onChange={e => setQuery(e.target.value)}
        placeholder={pick(UI.searchHint, lang)}
        autoComplete="off"
        aria-describedby="guide-q-status"
      />
      <p id="guide-q-status" className="guide-small" role="status">
        {words.length ? (hits.length ? pick(UI.results(hits.length), lang) : pick(UI.none, lang)) : ''}
      </p>
      {hits.length > 0 && (
        <ul className="guide-hits">
          {hits.slice(0, 20).map(h => (
            <li key={h.id}>
              <Link to={`${guidePath(lang, h.chapter.slug)}#${h.id}`}>{h.title}</Link>
              <span>{pick(h.chapter.title, lang)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function GuideIndex({ signedIn, lang }: { signedIn: boolean; lang: Lang }) {
  usePageMeta(guidePath(lang));
  useLang(lang);
  return (
    <Page signedIn={signedIn}>
      <div className="guide" lang={lang}>
        <section className="site-section site-page-head">
          <div className="site-wrap">
            <Switch lang={lang} />
            <h1>{pick(GUIDE_TITLE, lang)}</h1>
            <span className="site-rule" aria-hidden="true" />
            <p className="site-lede">{pick(GUIDE_LEDE, lang)}</p>
            <Search lang={lang} />
          </div>
        </section>
        <section className="site-section guide-index" aria-labelledby="guide-contents">
          <div className="site-wrap">
            <h2 id="guide-contents">{pick(UI.contents, lang)}</h2>
            <ol className="guide-chapters">
              {CHAPTERS.map(c => (
                <li key={c.slug}>
                  <h3>
                    <Link to={guidePath(lang, c.slug)}>{pick(c.title, lang)}</Link>
                  </h3>
                  <p>{pick(c.summary, lang)}</p>
                  <ul>
                    {c.sections.map(s => (
                      <li key={s.id}>
                        <Link to={`${guidePath(lang, c.slug)}#${s.id}`}>{pick(s.title, lang)}</Link>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
            {lang === 'ne' && <p className="guide-small">{pick(UI.pictures, lang)}</p>}
          </div>
        </section>
      </div>
    </Page>
  );
}

/* Marks the section being read in the contents list. */
function useSpy(ids: string[]) {
  const [active, setActive] = useState(ids[0]);
  useEffect(() => {
    setActive(ids[0]);
    const seen = new Map<string, boolean>();
    const io = new IntersectionObserver(
      entries => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting);
        const first = ids.find(id => seen.get(id));
        if (first) setActive(first);
      },
      { rootMargin: '-20% 0px -60% 0px' },
    );
    ids.forEach(id => {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, [ids]);
  return active;
}

export function GuideChapter({ signedIn, lang }: { signedIn: boolean; lang: Lang }) {
  const { slug } = useParams();
  const at = CHAPTERS.findIndex(c => c.slug === slug);
  const chapter = CHAPTERS[at];
  usePageMeta(guidePath(lang, slug), 'Hisaab user guide');
  useLang(lang);
  const ids = useMemo(() => chapter?.sections.map(s => s.id) ?? [], [chapter]);
  const active = useSpy(ids);
  if (!chapter) return <NotFound signedIn={signedIn} />;
  const prev = CHAPTERS[at - 1];
  const next = CHAPTERS[at + 1];
  return (
    <Page signedIn={signedIn}>
      <div className="guide" lang={lang}>
        <section className="site-section site-page-head guide-head">
          <div className="site-wrap">
            <nav className="guide-crumbs" aria-label={lang === 'ne' ? 'तपाईं यहाँ हुनुहुन्छ' : 'You are here'}>
              <Link to={guidePath(lang)}>{pick(GUIDE_TITLE, lang)}</Link>
              <Switch lang={lang} slug={chapter.slug} />
            </nav>
            <h1>{pick(chapter.title, lang)}</h1>
            <span className="site-rule" aria-hidden="true" />
            <p className="site-lede">{pick(chapter.summary, lang)}</p>
          </div>
        </section>
        <div className="site-wrap guide-body">
          <nav className="guide-toc" aria-label={pick(UI.inChapter, lang)}>
            <h2>{pick(UI.inChapter, lang)}</h2>
            <ul>
              {chapter.sections.map(s => (
                <li key={s.id}>
                  <a href={'#' + s.id} aria-current={active === s.id ? 'location' : undefined}>
                    {pick(s.title, lang)}
                  </a>
                </li>
              ))}
            </ul>
            <button type="button" className="guide-print" onClick={() => window.print()}>
              {pick(UI.print, lang)}
            </button>
          </nav>
          <article className="guide-article">
            {chapter.sections.map(s => (
              <section key={s.id} id={s.id} aria-labelledby={s.id + '-h'}>
                <h2 id={s.id + '-h'}>{pick(s.title, lang)}</h2>
                {s.blocks.map((b, i) => (
                  <BlockView key={i} block={b} lang={lang} />
                ))}
              </section>
            ))}
            {lang === 'ne' && chapter.sections.some(s => s.blocks.some(b => 'fig' in b)) && (
              <p className="guide-small">{pick(UI.pictures, lang)}</p>
            )}
            <nav className="guide-pager" aria-label={pick(UI.allChapters, lang)}>
              {prev ? (
                <Link to={guidePath(lang, prev.slug)} rel="prev">
                  <span>{pick(UI.previous, lang)}</span>
                  {pick(prev.title, lang)}
                </Link>
              ) : (
                <Link to={guidePath(lang)}>
                  <span>{pick(UI.allChapters, lang)}</span>
                  {pick(GUIDE_TITLE, lang)}
                </Link>
              )}
              {next && (
                <Link to={guidePath(lang, next.slug)} rel="next" className="next">
                  <span>{pick(UI.next, lang)}</span>
                  {pick(next.title, lang)}
                </Link>
              )}
            </nav>
          </article>
        </div>
      </div>
    </Page>
  );
}
