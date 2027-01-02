import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';

/**
 * What pages may load and who may show them in a frame. Inline scripts stay
 * allowed: Next.js needs them on pages that are built in advance.
 */
const contentPolicy = (frameAncestors, moreScripts = '') => [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${moreScripts}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  `frame-ancestors ${frameAncestors}`,
].join('; ');

const securityHeaders = async () => [
  { source: '/:path*', headers: [
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    { key: 'Strict-Transport-Security', value: 'max-age=31536000' }, // browsers ignore it without https
  ] },
  // Pages for signed-in people, and one-time links, stay out of search results.
  { source: '/:page(dashboard|ai|appointments|conversations|help|integrations|leads|orders|products|settings|admin|onboarding|signing-in|join|forgot-password|reset-password)/:rest*', headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] },
  // widget.js shows the customer chat inside the shop's own website.
  { source: '/c/:path*', headers: [{ key: 'Content-Security-Policy', value: contentPolicy('*') }] },
  // The shop inside Telegram, which shows it in a frame on the web
  { source: '/shop/:path*', headers: [{ key: 'Content-Security-Policy', value: contentPolicy("'self' https://web.telegram.org", ' https://telegram.org') }] },
  { source: '/((?!c/|shop/).*)', headers: [{ key: 'Content-Security-Policy', value: contentPolicy("'self'") }] },
];

/** One page for each shop. The chat's old address still opens it, and widget.js keeps the chat alone. */
const redirects = async () => [
  { source: '/c/:slug', missing: [{ type: 'query', key: 'widget' }], destination: '/shop/:slug?chat=1', permanent: false },
];

export default (phase) => ({
  redirects,
  pageExtensions: ['jsx', 'js'],
  serverExternalPackages: ['knex', 'nodemailer'],
  turbopack: { root: import.meta.dirname },
  poweredByHeader: false,
  devIndicators: false,
  // Development needs eval and a websocket, which the policy forbids.
  ...(phase !== PHASE_DEVELOPMENT_SERVER && { headers: securityHeaders }),
});
