import { Marked, type RendererObject } from 'marked';

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);

/**
 * Markdown (session logs, coach replies) always sits under the page's own <h1>, so every heading
 * renders one level lower (# → h2, capped at h6). The md-hN class keeps the look of the level as
 * written; .prose-session styles those classes, not the tags.
 */
export const demotedHeading: RendererObject['heading'] = function ({ tokens, depth }) {
  const level = Math.min(depth + 1, 6);
  return `<h${level} class="md-h${depth}">${this.parser.parseInline(tokens)}</h${level}>\n`;
};

/**
 * Link targets the rendered HTML may carry: http(s), mailto, and scheme-less (relative, #anchor).
 * Browsers ignore tabs, newlines and leading control characters in a URL, so those are dropped
 * before the scheme is read ("java\tscript:" is still javascript:).
 */
export function safeHref(href: string): boolean {
  const url = href.replace(/[\u0000- \u007f]/g, '');
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url)?.[1].toLowerCase();
  return scheme === undefined || scheme === 'http' || scheme === 'https' || scheme === 'mailto';
}

/** Links: only safe targets; web links open in a new tab without access to this page. */
export const safeLink: RendererObject['link'] = function ({ href, title, tokens }) {
  const text = this.parser.parseInline(tokens);
  if (!safeHref(href)) return text;
  const external = /^https?:/i.test(href.trim());
  return `<a href="${escapeHtml(href)}"${title ? ` title="${escapeHtml(title)}"` : ''}${external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${text}</a>`;
};

/** Images are never loaded (a remote image would report the visit to its host): the alt text stands in. */
export const imageAsText: RendererObject['image'] = ({ text }) => escapeHtml(text);

/**
 * The one Markdown renderer for learner content. Session logs and coach replies can quote the learner,
 * so raw HTML in the source is shown as text, never rendered, and links and images are limited as
 * above. `breaks` keeps single line breaks (chat).
 */
export function createMarkdown({ breaks = false } = {}) {
  return new Marked({ gfm: true, breaks, renderer: { html: ({ text }) => escapeHtml(text), heading: demotedHeading, link: safeLink, image: imageAsText } });
}
