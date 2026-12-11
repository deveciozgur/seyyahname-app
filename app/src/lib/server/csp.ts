// Content Security Policy for the pages (proxy.ts sets it per request; see Next's content-security-policy
// guide in node_modules/next/dist/docs/app/guides). Scripts run only with this request's nonce, which
// Next adds to its own tags; the root layout adds it to the theme script. Styles stay 'unsafe-inline':
// React style attributes and motion write inline styles. Hostinger's CDN adds its own
// "upgrade-insecure-requests" policy; browsers enforce both.

/** A fresh, unguessable nonce for one response. */
export const createNonce = () => Buffer.from(crypto.randomUUID()).toString('base64');

export function contentSecurityPolicy(nonce: string, dev = process.env.NODE_ENV !== 'production'): string {
  return [
    "default-src 'self'",
    // Development needs eval for React's debugging and Next's fast refresh.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    // Remote images are never loaded (the Markdown renderer shows alt text instead).
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    // The Speaking module plays the learner's own recording back from a blob: URL.
    "media-src 'self' blob:",
    // The browser talks only to this app's /api routes (Gemini is called from the server).
    `connect-src 'self'${dev ? ' ws: wss:' : ''}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}
