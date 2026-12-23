/* The guide's text is its own chunk: loaded on a guide page, or early when someone points at a link to it. */
export const loadGuide = () => import('./Guide');
