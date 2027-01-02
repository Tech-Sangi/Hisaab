/* An invitation link opened before its person is signed in: the token waits in this tab's session
   storage (never the address bar or history) while they sign in the normal way, then the app sends
   them back to /admin-invite to finish. Cleared as soon as the invitation is done or found unusable. */
const KEY = 'hisaab-admin-invite';

export const pendingInvite = () => {
  try {
    return sessionStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
};

export const holdInvite = (token: string) => {
  try {
    sessionStorage.setItem(KEY, token);
  } catch {
    /* storage blocked: they can open the emailed link again after signing in */
  }
};

export const dropInvite = () => {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
};
