/* Whether a visitor can start a free trial on this server, and for how many days.
   The live site takes sign-ups, so the pre-rendered HTML and the first paint already offer the trial: a visitor
   never sees a different button flash in first. Asked once per page load; a server with sign-up closed (a
   private staging copy) swaps the trial buttons for "Contact us" once /auth/options answers. */
import { useEffect, useState } from 'react';
import { api, type AuthOptions } from '../../api';

export type Trial = { open: boolean; days: number };

const OPEN: Trial = { open: true, days: 14 }; // keep in step with billing_trial_days in api/config.py
let asked: Promise<Trial> | null = null;
let known: Trial | null = null;

function ask() {
  asked ??= api<AuthOptions>('/auth/options')
    .then(o => (known = { open: o.trial_signup === true, days: o.trial_days ?? OPEN.days }))
    .catch(() => OPEN); // the sign-in page says so itself if sign-up turns out to be closed
  return asked;
}

export function useTrial(): Trial {
  const [trial, setTrial] = useState<Trial>(known ?? OPEN);
  useEffect(() => {
    let live = true;
    void ask().then(t => live && setTrial(t));
    return () => {
      live = false;
    };
  }, []);
  return trial;
}

/* The sign-in page opens straight on "Create your workspace" from here. */
export const TRIAL_PATH = '/login?start=trial';
