/**
 * Shows an answer while it is being written. `send(text)` resolves to whether
 * it worked; after a failure nothing more is shown, as this is only an extra.
 * One text is sent at a time, and those that come too fast are skipped.
 */
export function liveText(send) {
  let next = null;
  let shown = null;
  let stopped = false;
  let running = Promise.resolve();
  let isRunning = false;

  const run = async () => {
    while (next !== null && !stopped) {
      const text = next;
      next = null;
      if (text !== shown && !(await send(text))) stopped = true;
      shown = text;
    }
    isRunning = false;
  };
  return {
    show(text) {
      if (stopped) return;
      next = text;
      if (!isRunning) {
        isRunning = true;
        running = run();
      }
    },
    /** Call it before the real message is sent, so that nothing comes after that. */
    async end() {
      stopped = true;
      await running;
    },
  };
}
