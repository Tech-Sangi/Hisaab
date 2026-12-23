/* Every keyboard shortcut in the app, in one place. The ? sheet and the command palette read
   this list, and useShortcuts (in the shell) acts on it, so the three never disagree. */
import { useEffect, useRef } from 'react';

export type ShortcutGroup = 'general' | 'go' | 'editing';
export type Shortcut = {
  /** Keys as shown to people, space-separated for a sequence: "g s", "Ctrl K". */
  keys: string;
  en: string;
  ne: string;
  group: ShortcutGroup;
  /** For "go to" shortcuts: the page it opens. */
  path?: string;
};

export const MOD = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';

export const GO: Shortcut[] = [
  { keys: 'g o', en: 'Go to Overview', ne: 'अवलोकनमा जानुहोस्', group: 'go', path: '/' },
  { keys: 'g s', en: 'Go to Sales', ne: 'बिक्रीमा जानुहोस्', group: 'go', path: '/sales' },
  { keys: 'g j', en: 'Go to Jobs', ne: 'कामहरूमा जानुहोस्', group: 'go', path: '/jobs' },
  { keys: 'g p', en: 'Go to Purchases', ne: 'खरिदमा जानुहोस्', group: 'go', path: '/purchases' },
  { keys: 'g c', en: 'Go to Contacts', ne: 'सम्पर्कमा जानुहोस्', group: 'go', path: '/contacts' },
  { keys: 'g i', en: 'Go to Inventory', ne: 'मौज्दातमा जानुहोस्', group: 'go', path: '/inventory' },
  { keys: 'g a', en: 'Go to Accounting', ne: 'लेखामा जानुहोस्', group: 'go', path: '/accounting' },
  { keys: 'g r', en: 'Go to Reports', ne: 'प्रतिवेदनमा जानुहोस्', group: 'go', path: '/reports' },
  { keys: 'g t', en: 'Go to Settings', ne: 'सेटिङमा जानुहोस्', group: 'go', path: '/settings' },
];

export const SHORTCUTS: Shortcut[] = [
  { keys: `${MOD} K`, en: 'Find anything or run a command', ne: 'जुनसुकै कुरा खोज्नुहोस् वा काम चलाउनुहोस्', group: 'general' },
  { keys: '?', en: 'Show these shortcuts', ne: 'यी सर्टकट देखाउनुहोस्', group: 'general' },
  { keys: '/', en: 'Search customers, products, invoices', ne: 'ग्राहक, वस्तु, बीजक खोज्नुहोस्', group: 'general' },
  { keys: 'n', en: 'Start something new (sale, receipt…)', ne: 'नयाँ सुरु गर्नुहोस् (बिक्री, प्राप्ति…)', group: 'general' },
  { keys: 'a', en: 'Ask the assistant', ne: 'सहायकलाई सोध्नुहोस्', group: 'general' },
  { keys: 'Alt L', en: 'Switch English / नेपाली', ne: 'English / नेपाली बदल्नुहोस्', group: 'general' },
  { keys: 'Esc', en: 'Close a dialog or menu', ne: 'संवाद वा मेनु बन्द गर्नुहोस्', group: 'general' },
  ...GO,
  { keys: `${MOD} Enter`, en: 'Save the form you are in', ne: 'खुला फारम सेभ गर्नुहोस्', group: 'editing' },
  { keys: 'Enter', en: 'In a bill line: add the next line', ne: 'बीजकको लाइनमा: अर्को लाइन थप्नुहोस्', group: 'editing' },
  { keys: '← →', en: 'Move between tabs', ne: 'ट्याबहरूबीच सर्नुहोस्', group: 'editing' },
  {
    keys: 'Tab',
    en: 'Next field or button (Shift Tab goes back)',
    ne: 'अर्को फिल्ड वा बटन (Shift Tab ले फर्काउँछ)',
    group: 'editing',
  },
];

/** True when a key press belongs to whatever the person is typing in. */
export function typingIn(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
  if (el.tagName !== 'INPUT') return false;
  const type = (el as HTMLInputElement).type;
  return !['button', 'checkbox', 'radio', 'submit', 'reset', 'range', 'color', 'file'].includes(type);
}

export type ShortcutActions = {
  palette: () => void;
  sheet: () => void;
  search: () => void;
  create: () => void;
  /** Opens the assistant; left out when it is off for this company. */
  assistant?: () => void;
  language: () => void;
  go: (path: string) => void;
  /** Paths this person may open; others are left out of "g" shortcuts. */
  allowed: (path: string) => boolean;
};

/** Listens for the app-wide shortcuts. A dialog that is open keeps its own keys. */
export function useShortcuts(actions: ShortcutActions) {
  const ref = useRef(actions);
  ref.current = actions;
  useEffect(() => {
    let pendingG = 0;
    const onKey = (e: KeyboardEvent) => {
      const a = ref.current;
      if (e.defaultPrevented || e.isComposing) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        a.palette();
        return;
      }
      if (mod && e.key === 'Enter') {
        const form = (document.activeElement as HTMLElement | null)?.closest('form');
        if (form) {
          e.preventDefault();
          form.requestSubmit();
        }
        return;
      }
      if (e.altKey && !mod && e.code === 'KeyL') {
        e.preventDefault();
        a.language();
        return;
      }
      if (mod || e.altKey || typingIn(e.target)) return;
      if (document.querySelector('dialog[open]')) return;
      if (pendingG && Date.now() - pendingG < 1500) {
        pendingG = 0;
        const hit = GO.find(s => s.keys === `g ${e.key.toLowerCase()}`);
        if (hit?.path && a.allowed(hit.path)) {
          e.preventDefault();
          a.go(hit.path);
        }
        return;
      }
      pendingG = 0;
      if (e.key === '?') {
        e.preventDefault();
        a.sheet();
      } else if (e.key === '/') {
        e.preventDefault();
        a.search();
      } else if (e.key === 'n' && !e.shiftKey) {
        e.preventDefault();
        a.create();
      } else if (e.key === 'a' && !e.shiftKey && a.assistant) {
        e.preventDefault();
        a.assistant();
      } else if (e.key === 'g' && !e.shiftKey) {
        pendingG = Date.now();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
