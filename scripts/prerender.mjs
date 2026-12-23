// Pre-renders the public pages into dist/ after `vite build`, with per-page head tags, structured data,
// sitemap.xml, robots.txt and llms.txt. The empty app shell moves to dist/app.html for every other address.
// HISAAB_NOINDEX=1 (staging and previews) marks every page noindex and disallows crawling.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import Beasties from 'beasties';
import subsetFont from 'subset-font';

const dist = 'dist';
const ssr = await import(pathToFileURL(join('build', 'ssr', 'site-server.js')).href);
const { render, PAGES, FEATURES, FAQ, PLANS, COMPANY, SITE_URL, LAST_UPDATED } = ssr;
const noindex = process.env.HISAAB_NOINDEX === '1';

if (!existsSync(join(dist, 'app.html'))) renameSync(join(dist, 'index.html'), join(dist, 'app.html'));
const shell = readFileSync(join(dist, 'app.html'), 'utf8');

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ld = obj => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;
const url = path => SITE_URL + (path === '/' ? '/' : path);

const organization = {
  '@type': 'Organization',
  '@id': COMPANY.url + '/#org',
  name: COMPANY.name,
  url: COMPANY.url,
  logo: SITE_URL + '/email-logo.png',
  areaServed: { '@type': 'Country', name: 'Nepal' },
};
const software = {
  '@type': 'SoftwareApplication',
  '@id': SITE_URL + '/#app',
  name: 'Hisaab',
  url: SITE_URL + '/',
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'Web browser',
  inLanguage: ['en', 'ne'],
  description: PAGES[0].description,
  // Plain facts an answer engine can quote: who it is for, where, in which languages, and what it does.
  audience: {
    '@type': 'BusinessAudience',
    audienceType: 'Small businesses in Nepal: shops, wholesalers and print shops',
  },
  areaServed: { '@type': 'Country', name: 'Nepal' },
  availableLanguage: ['English', 'Nepali'],
  featureList: FEATURES.map(f => f.name),
  screenshot: SITE_URL + '/site/overview.webp',
  publisher: { '@id': organization['@id'] },
  offers: PLANS.filter(p => p.monthly !== null).map(p => ({
    '@type': 'Offer',
    name: p.name,
    price: p.monthly,
    priceCurrency: 'NPR',
    url: SITE_URL + '/pricing',
  })),
};

function structured(page) {
  const graph = [organization];
  if (page.path === '/')
    graph.push(
      {
        '@type': 'WebSite',
        '@id': SITE_URL + '/#site',
        name: 'Hisaab',
        url: SITE_URL + '/',
        publisher: { '@id': organization['@id'] },
      },
      software,
    );
  if (page.path === '/pricing') graph.push(software);
  if (page.path === '/faq')
    graph.push({
      '@type': 'FAQPage',
      mainEntity: FAQ.map(([q, a]) => ({
        '@type': 'Question',
        name: q,
        acceptedAnswer: { '@type': 'Answer', text: a },
      })),
    });
  if (page.path !== '/') {
    const crumbs = [{ name: 'Hisaab', path: '/' }];
    if (page.path.startsWith('/features/')) crumbs.push({ name: 'Features', path: '/features' });
    const guide = page.lang === 'ne' ? '/ne/guide' : '/guide';
    if (page.path.startsWith(guide + '/')) crumbs.push({ name: PAGES.find(p => p.path === guide).name, path: guide });
    crumbs.push({ name: page.name, path: page.path });
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: crumbs.map((c, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: c.name,
        item: url(c.path),
      })),
    });
  }
  return ld({ '@context': 'https://schema.org', '@graph': graph });
}

const IMAGE_ALT =
  'The Hisaab overview screen for a sample company: cash and bank, money to collect, and cash over the last 90 days.';

function head(page, { robots } = {}) {
  // Link previews (WhatsApp, Facebook, LinkedIn) need a JPEG or PNG at 1.91:1; some skip WebP, and WhatsApp
  // skips images over about 300 KB. share.jpg is the top of overview.webp at 1200x630, about 100 KB.
  const image = SITE_URL + '/site/share.jpg';
  return [
    `<title>${esc(page.title)}</title>`,
    `<meta name="description" content="${esc(page.description)}" />`,
    page.canonical !== false ? `<link rel="canonical" href="${url(page.path)}" />` : '',
    noindex || robots ? `<meta name="robots" content="noindex" />` : '',
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="Hisaab" />`,
    `<meta property="og:title" content="${esc(page.title)}" />`,
    `<meta property="og:description" content="${esc(page.description)}" />`,
    `<meta property="og:url" content="${url(page.path)}" />`,
    `<meta property="og:image" content="${image}" />`,
    `<meta property="og:image:type" content="image/jpeg" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${esc(IMAGE_ALT)}" />`,
    `<meta property="og:locale" content="${page.lang === 'ne' ? 'ne_NP' : 'en_NP'}" />`,
    // A page with a twin in the other language names both, and English as the default.
    ...(page.alternate
      ? [
          [page.lang, page.path],
          [page.lang === 'ne' ? 'en' : 'ne', page.alternate],
        ]
          .sort(([a]) => (a === 'en' ? -1 : 1))
          .flatMap(([lang, path]) => [
            `<link rel="alternate" hreflang="${lang}" href="${url(path)}" />`,
            lang === 'en' ? `<link rel="alternate" hreflang="x-default" href="${url(path)}" />` : '',
          ])
      : []),
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(page.title)}" />`,
    `<meta name="twitter:description" content="${esc(page.description)}" />`,
    `<meta name="twitter:image" content="${image}" />`,
    `<meta name="twitter:image:alt" content="${esc(IMAGE_ALT)}" />`,
    page.ld === false ? '' : structured(page),
  ]
    .filter(Boolean)
    .join('\n    ');
}

function pageHtml(page, body, opts) {
  return shell
    .replace('<html lang="en"', `<html lang="${page.lang ?? 'en'}"`)
    .replace(/\s*<title>[\s\S]*?<\/title>/, '')
    .replace(/\s*<meta name="description"[^>]*>/, '')
    .replace('</head>', `  ${head(page, opts)}\n  </head>`)
    .replace(/<noscript>[\s\S]*?<\/noscript>/, '')
    .replace('<div id="root"></div>', `<div id="root"><div data-prerendered>${body}</div></div>`);
}

// Every pre-rendered page must also be routed to its own file by both hosts; otherwise it would be served the app shell
// there and show the wrong page. Fail the build instead of finding out after a deploy.
{
  const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')).routes.find(r => r.dest === '/$1/index.html');
  const routed = new RegExp(`^${vercel.src}$`);
  const cloudfront = readFileSync('infra/aws/template.yaml', 'utf8').match(/var pages = (\[[^\]]*\]);/)[1];
  const listed = new Set(JSON.parse(cloudfront.replace(/'/g, '"')));
  const missing = PAGES.map(p => p.path).filter(p => p !== '/' && (!routed.test(p) || !listed.has(p)));
  if (missing.length) {
    console.error(`Not routed in vercel.json and infra/aws/template.yaml: ${missing.join(', ')}`);
    process.exit(1);
  }
}

const write = (file, text) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};

// First paint without the app's full stylesheet: the rules every public page needs (worked out by Beasties over all
// of them at once) go into one small file of their own, linked in <head>; the full stylesheet moves to the end of
// <body>, where it no longer holds up the first paint. Both are files on this site, so the strict CSP
// (style-src 'self', no inline styles) is unchanged. Dark-mode and reduced-motion rules are kept because they are only
// chosen in the browser.
const bodies = await Promise.all(PAGES.map(page => render(page.path)));
const beasties = new Beasties({
  path: dist,
  publicPath: '/',
  pruneSource: false,
  inlineFonts: false,
  keyframes: 'critical',
  allowRules: [/data-theme/, /data-app/, /prefers-reduced-motion/],
  logLevel: 'warn',
});
const everyPage = shell.replace('<div id="root"></div>', `<div id="root">${bodies.join('')}</div>`);
const extracted = ((await beasties.process(everyPage)).match(/<style>([\s\S]*?)<\/style>/) ?? [])[1] ?? '';
// The web fonts' @font-face rules come along too (browsers only fetch the files a page's text needs), so headings
// paint in the right face instead of swapping in later; the Latin face that sets most text is preloaded.
const fullCssFile = (shell.match(/href="\/(assets\/index-[^"]+\.css)"/) ?? [])[1];
const fontFaces = fullCssFile
  ? (readFileSync(join(dist, fullCssFile), 'utf8').match(/@font-face\{[^}]*\}/g) ?? [])
  : [];
// Nepali on public pages: only the Devanagari characters they actually contain, cut from the app's Anek Devanagari as
// two fixed weights (regular and bold, about 30 KB each, fetched only when a page uses that weight) instead of the
// app's 700 KB variable font.
const devanagari = [...new Set(bodies.join('').match(/[\u0900-\u097F\u200C\u200D]/g) ?? [])].join('');
let nepaliFace = '';
if (devanagari) {
  const source = readFileSync(
    'node_modules/@fontsource-variable/anek-devanagari/files/anek-devanagari-devanagari-wght-normal.woff2',
  );
  for (const [weight, range] of [
    [450, '100 549'],
    [650, '550 900'],
  ]) {
    const cut = await subsetFont(source, devanagari + ' ', { targetFormat: 'woff2', variationAxes: { wght: weight } });
    const file = `assets/site-ne-${weight}-${createHash('sha256').update(cut).digest('hex').slice(0, 10)}.woff2`;
    writeFileSync(join(dist, file), cut);
    nepaliFace += `@font-face{font-family:'Hisaab Site Devanagari';font-style:normal;font-display:swap;font-weight:${range};src:url(/${file}) format('woff2');unicode-range:U+0900-097F,U+200C-200D}`;
    console.log(`Nepali ${weight}: ${devanagari.length} characters, ${(cut.length / 1024).toFixed(1)} KB`);
  }
}
const critical =
  extracted &&
  nepaliFace + fontFaces.filter(face => !/Anek Devanagari/.test(face) || !/U\+09/i.test(face)).join('') + extracted;
const latinFont = fontFaces
  .find(f => /Plus Jakarta/.test(f) && /U\+0000-00FF/i.test(f))
  ?.match(/url\(([^)]+\.woff2)\)/)?.[1];
const siteCss = `assets/site-${createHash('sha256').update(critical).digest('hex').slice(0, 10)}.css`;
write(join(dist, siteCss), critical);
const fullCss = (shell.match(/<link rel="stylesheet"[^>]*>/) ?? [])[0];
const lightHead = html =>
  critical && fullCss
    ? html
        .replace(
          fullCss,
          (latinFont
            ? `<link rel="preload" as="font" type="font/woff2" href="${latinFont}" crossorigin />\n    `
            : '') + `<link rel="stylesheet" href="/${siteCss}">`,
        )
        .replace('</body>', `  ${fullCss}\n  </body>`)
    : html;

PAGES.forEach((page, i) => {
  const file = page.path === '/' ? join(dist, 'index.html') : join(dist, page.path.slice(1), 'index.html');
  write(file, lightHead(pageHtml(page, bodies[i])));
});
write(
  join(dist, '404.html'),
  pageHtml(
    {
      path: '/404',
      title: 'Page not found · Hisaab',
      description: 'This page could not be found.',
      canonical: false,
      ld: false,
    },
    await render('/404-not-found'),
    { robots: true },
  ),
);

write(
  join(dist, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    PAGES.map(
      p =>
        `  <url><loc>${url(p.path)}</loc><lastmod>${LAST_UPDATED}</lastmod><priority>${p.priority.toFixed(1)}</priority></url>`,
    ).join('\n') +
    `\n</urlset>\n`,
);

write(
  join(dist, 'robots.txt'),
  noindex
    ? 'User-agent: *\nDisallow: /\n'
    : `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${SITE_URL}/sitemap.xml\n`,
);

const price = p => (p.monthly === null ? 'custom pricing' : `NPR ${p.monthly.toLocaleString('en-IN')} per month`);
write(
  join(dist, 'llms.txt'),
  `# Hisaab

> Hisaab is web-based billing, stock and double-entry accounting software for small businesses in Nepal (shops, wholesalers, print shops). It works in English and Nepali, shows Bikram Sambat (BS) dates and lakh/crore number grouping, and runs in any browser, including phones. It is built by ${COMPANY.name} (${COMPANY.url}). It is not yet IRD-certified billing software and does not issue VAT tax invoices.

## Product
- [Home](${url('/')}): ${PAGES[0].description}
- [All features](${url('/features')})
${FEATURES.map(f => `- [${f.name}](${url('/features/' + f.slug)}): ${f.lede}`).join('\n')}

## Plans
${PLANS.map(p => `- ${p.name} (${price(p)}): ${p.for}`).join('\n')}
- Details: ${url('/pricing')}

## User guide
- [User guide](${url('/guide')}): step-by-step help for every part of the app, also in Nepali at ${url('/ne/guide')}.

## Questions and answers
${FAQ.map(([q, a]) => `- ${q} ${a}`).join('\n')}

## Company
- [About](${url('/about')})
- [Contact](${url('/contact')})
- [Security](${url('/security')})
- [Privacy policy](${url('/privacy')})
- [Terms of use](${url('/terms')})
`,
);

console.log(`prerendered ${PAGES.length} pages${noindex ? ' (noindex)' : ''}`);
