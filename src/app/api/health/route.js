import db from '#server/db/connection.js';
import { route } from '#server/http.js';

/** For uptime monitors: 200 when the app can work, 503 when the database is gone. */
export const GET = route(async () => {
  let timer;
  const tooLate = new Promise((_, reject) => { timer = setTimeout(reject, 8000, new Error('timeout')); });
  const healthy = await Promise.race([db.raw('select 1'), tooLate]).then(() => true, () => false);
  clearTimeout(timer);
  return Response.json(
    { status: healthy ? 'healthy' : 'unhealthy', database: healthy, timestamp: new Date().toISOString(), service: 'Sellumi.ai' },
    { status: healthy ? 200 : 503 },
  );
});
