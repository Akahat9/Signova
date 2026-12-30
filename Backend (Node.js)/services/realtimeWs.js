const crypto = require('crypto');
const { getFirebaseAdmin } = require('./firebaseAdmin');
const { createRedisSubscriber, isRedisConfigured, redisPublish, redisSetEx } = require('./redisClient');

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const PRESENCE_CHANNEL = 'signova:presence';
const PRESENCE_TTL_SECONDS = Number(process.env.SIGNOVA_PRESENCE_TTL_SECONDS || 60);
const MAX_FRAME_BYTES = 16 * 1024;
const ALLOWED_STATES = new Set(['online', 'away', 'typing', 'in_call', 'idle', 'offline', 'hidden']);

const clients = new Set();
let subscriber = null;

function normalizeUid(value) {
  const uid = String(value || '').trim();
  return /^[A-Za-z0-9._:-]{1,128}$/.test(uid) ? uid : '';
}

function encodeTextFrame(text) {
  const payload = Buffer.from(String(text), 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x81, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function encodeControlFrame(opcode, payload = Buffer.alloc(0)) {
  const len = Math.min(125, payload.length);
  return Buffer.concat([Buffer.from([0x80 | opcode, len]), payload.slice(0, len)]);
}

function decodeFrames(buffer) {
  const frames = [];
  let offset = 0;
  while (offset + 2 <= buffer.length) {
    const b1 = buffer[offset];
    const b2 = buffer[offset + 1];
    const opcode = b1 & 0x0f;
    const masked = (b2 & 0x80) !== 0;
    let payloadLen = b2 & 0x7f;
    let headerLen = 2;

    if (payloadLen === 126) {
      if (offset + 4 > buffer.length) break;
      payloadLen = buffer.readUInt16BE(offset + 2);
      headerLen = 4;
    } else if (payloadLen === 127) {
      if (offset + 10 > buffer.length) break;
      const bigLen = buffer.readBigUInt64BE(offset + 2);
      if (bigLen > BigInt(MAX_FRAME_BYTES)) return { error: 'Frame too large', frames: [], remaining: Buffer.alloc(0) };
      payloadLen = Number(bigLen);
      headerLen = 10;
    }

    if (payloadLen > MAX_FRAME_BYTES) return { error: 'Frame too large', frames: [], remaining: Buffer.alloc(0) };
    const maskLen = masked ? 4 : 0;
    const totalLen = headerLen + maskLen + payloadLen;
    if (offset + totalLen > buffer.length) break;

    const payloadStart = offset + headerLen + maskLen;
    const data = Buffer.from(buffer.slice(payloadStart, payloadStart + payloadLen));
    if (masked) {
      const mask = buffer.slice(offset + headerLen, offset + headerLen + 4);
      for (let i = 0; i < data.length; i += 1) {
        data[i] ^= mask[i % 4];
      }
    }
    frames.push({ opcode, data });
    offset += totalLen;
  }
  return { error: null, frames, remaining: buffer.slice(offset) };
}

function sendJsonToClient(client, payload) {
  if (!client || client.closed || client.socket.destroyed) return;
  try {
    client.socket.write(encodeTextFrame(JSON.stringify(payload)));
  } catch {
    client.close();
  }
}

function fanoutLocalPresence(record) {
  if (!record?.uid) return;
  for (const client of clients) {
    if (!client.uid || client.closed) continue;
    if (client.uid === record.uid || client.subscriptions.has(record.uid)) {
      sendJsonToClient(client, { type: 'presence', presence: record });
    }
  }
}

async function publishPresenceEvent(record) {
  if (!record?.uid) return;
  const serialized = JSON.stringify(record);
  if (isRedisConfigured()) {
    await redisPublish(PRESENCE_CHANNEL, serialized).catch(() => 0);
  } else {
    fanoutLocalPresence(record);
  }
}

function ensureRedisSubscription() {
  if (subscriber || !isRedisConfigured()) return;
  subscriber = createRedisSubscriber(PRESENCE_CHANNEL, (_channel, raw) => {
    try {
      const record = JSON.parse(raw);
      fanoutLocalPresence(record);
    } catch {
      // Ignore malformed pub/sub payloads
    }
  });
}

function attachRealtimeWebSocket(server) {
  ensureRedisSubscription();

  const heartbeat = setInterval(() => {
    for (const client of clients) {
      if (client.closed || client.socket.destroyed) {
        clients.delete(client);
        continue;
      }
      try {
        client.socket.write(encodeControlFrame(0x09));
      } catch {
        client.close();
      }
    }
  }, 25_000);
  heartbeat.unref?.();

  server.on('upgrade', (req, socket) => {
    const reqPath = String(req.url || '').split('?')[0];
    if (reqPath !== '/ws/presence') {
      socket.destroy();
      return;
    }
    const key = req.headers['sec-websocket-key'];
    if (!key) {
      socket.destroy();
      return;
    }
    const accept = crypto.createHash('sha1').update(`${key}${WS_GUID}`).digest('base64');
    socket.write([
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '\r\n',
    ].join('\r\n'));

    const client = {
      socket,
      uid: '',
      subscriptions: new Set(),
      closed: false,
      buffer: Buffer.alloc(0),
      authTimer: null,
      close: () => {
        if (client.closed) return;
        client.closed = true;
        clearTimeout(client.authTimer);
        clients.delete(client);
        try { socket.end(); } catch {}
        try { socket.destroy(); } catch {}
      },
    };
    clients.add(client);

    client.authTimer = setTimeout(() => {
      if (!client.uid) client.close();
    }, 10_000);

    socket.on('data', async (chunk) => {
      client.buffer = Buffer.concat([client.buffer, chunk]);
      if (client.buffer.length > MAX_FRAME_BYTES * 2) {
        client.close();
        return;
      }
      const { error, frames, remaining } = decodeFrames(client.buffer);
      if (error) {
        client.close();
        return;
      }
      client.buffer = remaining;

      for (const frame of frames) {
        if (frame.opcode === 0x08) {
          client.close();
          return;
        }
        if (frame.opcode === 0x09) {
          try { socket.write(encodeControlFrame(0x0a, frame.data)); } catch {}
          continue;
        }
        if (frame.opcode !== 0x01) continue;

        let msg = null;
        try {
          msg = JSON.parse(frame.data.toString('utf8'));
        } catch {
          continue;
        }

        if (msg?.type === 'auth') {
          try {
            const idToken = String(msg.token || '').trim();
            if (!idToken) throw new Error('Missing token');
            const decoded = await getFirebaseAdmin().auth().verifyIdToken(idToken);
            if (!decoded?.uid) throw new Error('Invalid token');
            client.uid = decoded.uid;
            clearTimeout(client.authTimer);
            sendJsonToClient(client, { type: 'ready', uid: client.uid });
          } catch {
            sendJsonToClient(client, { type: 'error', error: 'Authentication required' });
            client.close();
          }
          continue;
        }

        if (!client.uid) continue;

        if (msg?.type === 'subscribe' && Array.isArray(msg.uids)) {
          client.subscriptions.clear();
          msg.uids.slice(0, 60).forEach((rawUid) => {
            const clean = normalizeUid(rawUid);
            if (clean) client.subscriptions.add(clean);
          });
          sendJsonToClient(client, { type: 'subscribed', count: client.subscriptions.size });
          continue;
        }

        if (msg?.type === 'presence') {
          const status = ALLOWED_STATES.has(String(msg.status || '').toLowerCase())
            ? String(msg.status).toLowerCase()
            : 'online';
          const record = {
            uid: client.uid,
            status,
            typingTo: normalizeUid(msg.typingTo || ''),
            inCallWith: normalizeUid(msg.inCallWith || ''),
            updatedAt: Date.now(),
          };
          if (isRedisConfigured()) {
            await redisSetEx(`presence:${client.uid}`, PRESENCE_TTL_SECONDS, JSON.stringify(record)).catch(() => false);
          }
          await publishPresenceEvent(record);
        }
      }
    });

    socket.on('close', () => client.close());
    socket.on('error', () => client.close());
  });

  return {
    close: () => {
      clearInterval(heartbeat);
      for (const client of clients) client.close();
      clients.clear();
      subscriber?.close?.();
      subscriber = null;
    },
  };
}

module.exports = {
  attachRealtimeWebSocket,
  publishPresenceEvent,
};
