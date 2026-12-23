import { createContext, useContext } from 'react';

/*
 * Room a tab screen leaves at the bottom so its last row clears the floating tab bar. Zero outside the tabs
 * (pushed screens cover the bar), so Screen and the lists can always add it.
 */
const Inset = createContext(0);
export const TabInsetProvider = Inset.Provider;
export function useTabInset() { return useContext(Inset); }
