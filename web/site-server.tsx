/* Server entry used only at build time by scripts/prerender.mjs, so crawlers and AI answer engines get real HTML. */
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router';
import { PublicRoutes } from './site';

export { COMPANY, FAQ, FEATURES, LAST_UPDATED, PAGES, PLANS, SITE_URL } from './site/content';

export function render(path: string) {
  return renderToString(
    <StaticRouter location={path}>
      <PublicRoutes signedIn={false} />
    </StaticRouter>,
  );
}
