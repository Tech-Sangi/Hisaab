import { lazy } from 'react';
import { track } from '../progress';

// Page code loaders. Hovering or focusing a menu link starts the download early,
// and every page is fetched in the background once the app is idle.
export const pages = {
  transactions: () => import('../transactions'),
  contacts: () => import('../contacts'),
  inventory: () => import('../inventory'),
  accounting: () => import('../accounting'),
  reports: () => import('../reports'),
  insights: () => import('../insights'),
  settings: () => import('../settings'),
  search: () => import('../search'),
  jobs: () => import('../jobs'),
  billing: () => import('../billing'),
};
// The page a menu link opens, so hovering it can start the download.
export const routeChunk: Record<string, () => Promise<unknown>> = {
  '/sales': pages.transactions,
  '/purchases': pages.transactions,
  '/contacts': pages.contacts,
  '/inventory': pages.inventory,
  '/jobs': pages.jobs,
  '/accounting': pages.accounting,
  '/reports': pages.reports,
  '/insights': pages.insights,
  '/settings': pages.settings,
};
export const prefetchRoute = (path: string) => {
  routeChunk[path]?.().catch(() => undefined);
};
export const Transactions = lazy(() => track(pages.transactions()));
export const Contacts = lazy(() => track(pages.contacts()));
export const Inventory = lazy(() => track(pages.inventory()));
export const JobsPage = lazy(() => track(pages.jobs()));
export const Accounting = lazy(() => track(pages.accounting()));
export const Reports = lazy(() => track(pages.reports()));
export const InsightsPage = lazy(() => track(pages.insights()));
export const SettingsPage = lazy(() => track(pages.settings()));
export const SearchPage = lazy(() => track(pages.search()));
export const CheckoutPage = lazy(() => track(pages.billing().then(m => ({ default: m.CheckoutPage }))));
export const PlanPanel = lazy(() => track(pages.billing().then(m => ({ default: m.PlanPanel }))));
