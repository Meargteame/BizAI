/**
 * Loads .env files for scripts that run outside Next.js. Import it first.
 * Variables that are already set, even to nothing, are kept.
 */
import nextEnv from '@next/env';

nextEnv.loadEnvConfig(process.cwd(), process.env.NODE_ENV !== 'production', { info() {}, error: console.error });
