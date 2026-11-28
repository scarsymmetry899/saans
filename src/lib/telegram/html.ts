/** Telegram HTML parse mode: escape everything, allow only <b>, <i> and <a href> that we add ourselves. */
export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
export const b = (s: string) => `<b>${escapeHtml(s)}</b>`;
export const i = (s: string) => `<i>${escapeHtml(s)}</i>`;
export function a(href: string, text: string): string {
  const u = new URL(href);
  if (u.protocol !== "https:") throw new RangeError("Only https links are allowed");
  return `<a href="${escapeHtml(u.toString())}">${escapeHtml(text)}</a>`;
}
