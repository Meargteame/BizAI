import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';

export default (phase) => ({
  // Pages named page.dev.jsx, such as the preview, only exist in development.
  pageExtensions: phase === PHASE_DEVELOPMENT_SERVER ? ['dev.jsx', 'jsx', 'js'] : ['jsx', 'js'],
  serverExternalPackages: ['knex', 'nodemailer'],
  turbopack: { root: import.meta.dirname },
  poweredByHeader: false,
  devIndicators: false,
});
