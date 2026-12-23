/* The shape of the user guide. Text is written in both languages side by side, so nothing can be left out of one.
   Inline marks in text: {{Label}} is an app label (see labels.ts), **text** is strong, [text](#id) links to a
   section anywhere in the guide. */
export type Lang = 'en' | 'ne';
export type Text = { en: string; ne: string };
/** A numbered step under a screenshot: [pin on the picture or null, English, Nepali]. */
export type Step = [number | null, string, string];
export type Block =
  | { p: Text }
  | { tip: Text }
  | { warn: Text }
  | { fig: string; alt: Text; steps: Step[]; narrow?: boolean }
  | { phones: true }
  | { roles: true }
  | { shortcuts: true }
  | { glossary: true }
  | { faq: [Text, Text][] };
export type Section = { id: string; title: Text; blocks: Block[] };
export type ChapterBody = { slug: string; sections: Section[] };
export type Chapter = ChapterBody & { title: Text; summary: Text };

export const tx = (en: string, ne: string): Text => ({ en, ne });
