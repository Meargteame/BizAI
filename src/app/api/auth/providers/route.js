import { ok, route } from '#server/http.js';
import { findProvider, providerNames } from '#server/services/signIn.js';

/** The ways to sign in that are set up on this server, besides email. */
export const GET = route(() => ok(providerNames.filter(findProvider)));
