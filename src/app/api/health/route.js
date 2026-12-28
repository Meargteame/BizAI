import { route } from '#server/http.js';

export const GET = route(() => Response.json({ status: 'healthy', timestamp: new Date().toISOString(), service: 'BizAI' }));
