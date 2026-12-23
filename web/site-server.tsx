/* Server entry used only at build time by scripts/prerender.mjs, so crawlers and AI answer engines get real HTML. */
import { prerenderToNodeStream } from 'react-dom/static';
import { StaticRouter } from 'react-router';
import { PublicRoutes } from './site';

export { COMPANY, FAQ, FEATURES, LAST_UPDATED, PAGES, PLANS, SITE_URL } from './site/content';

/* Waits for lazy pages (the guide) to load, so every page is written out whole. */
export async function render(path: string) {
  const { prelude } = await prerenderToNodeStream(
    <StaticRouter location={path}>
      <PublicRoutes signedIn={false} />
    </StaticRouter>,
  );
  let html = '';
  for await (const chunk of prelude) html += chunk;
  return html;
}
