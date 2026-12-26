/* Whether a visitor can start a free trial on this server, and for how many days.
   Asked once per page load. Until the answer arrives (and in the pre-rendered HTML) the site shows its
   no-trial buttons, so a server with sign-up closed never offers a trial that leads nowhere. */
import { useEffect, useState } from 'react';
import { api, type AuthOptions } from '../../api';

export type Trial = { open: boolean; days: number };

const CLOSED: Trial = { open: false, days: 30 };
let asked: Promise<Trial> | null = null;
let known: Trial | null = null;

function ask() {
  asked ??= api<AuthOptions>('/auth/options')
    .then(o => (known = { open: o.trial_signup === true, days: o.trial_days ?? 30 }))
    .catch(() => CLOSED);
  return asked;
}

export function useTrial(): Trial {
  const [trial, setTrial] = useState<Trial>(known ?? CLOSED);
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
