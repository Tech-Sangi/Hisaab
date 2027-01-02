/// <reference lib="webworker" />
// Solves the sign-in puzzle off the page's main thread, so the form stays responsive while it works.
import { solve, type Challenge } from './humancheck-solve';

self.onmessage = async (event: MessageEvent<Challenge>) => {
  self.postMessage(await solve(event.data));
};
