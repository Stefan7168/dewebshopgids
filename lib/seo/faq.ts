// FAQ blocks on /beste lists and category pages (traffic plan 2026-10-29), shown as plain text.
// No FAQPage markup: Google stopped showing FAQ rich results on 7 May 2026, so on hundreds of pages
// it is only a template signal (indexing plan 2026-12-23).
export type Faq = { q: string; a: string };

export const wordCount = (paragraphs: readonly string[]) => paragraphs.join(" ").split(/\s+/).filter(Boolean).length;
