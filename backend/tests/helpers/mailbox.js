const net = require('node:net');

/** Just enough of an SMTP server to receive the emails. */
async function startMailbox() {
  const mails = [];
  const server = net.createServer((socket) => {
    let buffer = '';
    let inMessage = false;
    socket.on('error', () => {});
    socket.write('220 test\r\n');
    socket.on('data', (chunk) => {
      buffer += chunk;
      for (;;) {
        const end = buffer.indexOf(inMessage ? '\r\n.\r\n' : '\r\n');
        if (end < 0) return;
        const part = buffer.slice(0, end);
        buffer = buffer.slice(end + (inMessage ? 5 : 2));
        if (inMessage) {
          mails.push(part.replace(/=\r\n/g, '').replace(/=3D/g, '='));
          inMessage = false;
          socket.write('250 ok\r\n');
        } else if (/^DATA/i.test(part)) {
          inMessage = true;
          socket.write('354 go\r\n');
        } else {
          socket.write(/^QUIT/i.test(part) ? '221 bye\r\n' : '250 ok\r\n');
        }
      }
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    mails,
    url: `smtp://127.0.0.1:${server.address().port}`,
    close: () => server.close(),
    async next(count) {
      for (let i = 0; mails.length < count; i++) {
        if (i > 200) throw new Error(`Expected ${count} emails, got ${mails.length}`);
        await new Promise((r) => setTimeout(r, 50));
      }
      return mails[count - 1];
    },
  };
}

module.exports = { startMailbox };
