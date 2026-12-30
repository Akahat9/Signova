const net = require('net');
const tls = require('tls');

const REDIS_URL = String(process.env.REDIS_URL || '').trim();
const REDIS_TIMEOUT_MS = Number(process.env.SIGNOVA_REDIS_TIMEOUT_MS || 1500);

function encodeCommand(args) {
  let out = `*${args.length}\r\n`;
  for (const arg of args) {
    const str = String(arg);
    out += `$${Buffer.byteLength(str)}\r\n${str}\r\n`;
  }
  return out;
}

function parseRespValue(buffer, offset = 0) {
  if (offset >= buffer.length) return null;
  const prefix = String.fromCharCode(buffer[offset]);
  const lineEnd = buffer.indexOf('\r\n', offset);
  if (lineEnd === -1) return null;
  const line = buffer.slice(offset + 1, lineEnd).toString('utf8');

  if (prefix === '+' || prefix === '-') {
    if (prefix === '*') {
    const count = Number(line);
    if (count === -1) return { type: '*', value: null, nextOffset: lineEnd + 2 };
    const items = [];
    let cursor = lineEnd + 2;
    for (let i = 0; i < count; i += 1) {
      const item = parseRespValue(buffer, cursor);
      if (!item) return null;
      items.push(item.value);
      cursor = item.nextOffset;
    }
    return { type: '*', value: items, nextOffset: cursor };
  }
  return { type: prefix, value: line, nextOffset: lineEnd + 2 };
  }
  if (prefix === ':') {
    return { type: prefix, value: Number(line), nextOffset: lineEnd + 2 };
  }
  if (prefix === '$') {
    const len = Number(line);
    if (len === -1) return { type: '$', value: null, nextOffset: lineEnd + 2 };
    const start = lineEnd + 2;
    const end = start + len;
    if (buffer.length < end + 2) return null;
    return { type: '$', value: buffer.slice(start, end).toString('utf8'), nextOffset: end + 2 };
  }
  if (prefix === '*') {
    const count = Number(line);
    if (count === -1) return { type: '*', value: null, nextOffset: lineEnd + 2 };
    const items = [];
    let cursor = lineEnd + 2;
    for (let i = 0; i < count; i += 1) {
      const item = parseRespValue(buffer, cursor);
      if (!item) return null;
      items.push(item.value);
      cursor = item.nextOffset;
    }
    return { type: '*', value: items, nextOffset: cursor };
  }
  return { type: prefix, value: line, nextOffset: lineEnd + 2 };
}

function runRedisCommands(commands) {
  if (!REDIS_URL) return Promise.resolve(null);
  let parsed;
  try {
    parsed = new URL(REDIS_URL);
  } catch {
    return Promise.resolve(null);
  }
  const useTls = parsed.protocol === 'rediss:';
  const port = Number(parsed.port || (useTls ? 6380 : 6379));
  const host = parsed.hostname || '127.0.0.1';
  const password = decodeURIComponent(parsed.password || '');
  const username = decodeURIComponent(parsed.username || '');

  const pipeline = [];
  if (password) {
    pipeline.push(username ? ['AUTH', username, password] : ['AUTH', password]);
  }
  const authCount = pipeline.length;
  pipeline.push(...commands);

  return new Promise((resolve) => {
    let settled = false;
    let buffer = Buffer.alloc(0);
    const results = [];
    const finish = (value) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(value);
    };

    const connectOpts = { host, port, timeout: REDIS_TIMEOUT_MS };
    const socket = useTls ? tls.connect(connectOpts) : net.connect(connectOpts);
    socket.setTimeout(REDIS_TIMEOUT_MS);

    socket.on('connect', () => {
      const payload = pipeline.map(encodeCommand).join('');
      socket.write(payload);
    });
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      let offset = 0;
      while (results.length < pipeline.length) {
        const parsedVal = parseRespValue(buffer, offset);
        if (!parsedVal) break;
        if (parsedVal.type === '-') {
          finish(null);
          return;
        }
        results.push(parsedVal.value);
        offset = parsedVal.nextOffset;
      }
      if (results.length >= pipeline.length) {
        finish(results.slice(authCount));
      }
    });
    socket.on('timeout', () => finish(null));
    socket.on('error', () => finish(null));
  });
}

async function redisHealth() {
  if (!REDIS_URL) {
    return { configured: false, status: 'disabled' };
  }
  const res = await runRedisCommands([['PING']]);
  if (Array.isArray(res) && res[0] === 'PONG') {
    return { configured: true, status: 'ok' };
  }
  return { configured: true, status: 'unavailable' };
}

async function redisGet(key) {
  const res = await runRedisCommands([['GET', key]]);
  return Array.isArray(res) ? res[0] : null;
}

async function redisSetEx(key, ttlSeconds, value) {
  const res = await runRedisCommands([['SET', key, value, 'EX', String(Math.max(1, ttlSeconds))]]);
  return Array.isArray(res) && res[0] === 'OK';
}

async function redisIncrWindow(key, windowSeconds) {
  const res = await runRedisCommands([
    ['INCR', key],
    ['EXPIRE', key, String(Math.max(1, windowSeconds)), 'NX'],
  ]);
  return Array.isArray(res) ? Number(res[0]) : null;
}

async function redisPublish(channel, message) {
  const res = await runRedisCommands([['PUBLISH', String(channel), String(message)]]);
  return Array.isArray(res) ? Number(res[0]) : 0;
}

function createRedisSubscriber(channel, onMessage) {
  if (!REDIS_URL || typeof onMessage !== 'function') {
    return { close: () => {} };
  }
  let parsed;
  try {
    parsed = new URL(REDIS_URL);
  } catch {
    return { close: () => {} };
  }
  const useTls = parsed.protocol === 'rediss:';
  const port = Number(parsed.port || (useTls ? 6380 : 6379));
  const host = parsed.hostname || '127.0.0.1';
  const password = decodeURIComponent(parsed.password || '');
  const username = decodeURIComponent(parsed.username || '');

  let closed = false;
  let socket = null;
  let reconnectTimer = null;

  function connect() {
    if (closed) return;
    let buffer = Buffer.alloc(0);
    const connectOpts = { host, port };
    socket = useTls ? tls.connect(connectOpts) : net.connect(connectOpts);

    socket.on('connect', () => {
      const cmds = [];
      if (password) cmds.push(username ? ['AUTH', username, password] : ['AUTH', password]);
      cmds.push(['SUBSCRIBE', String(channel)]);
      socket.write(cmds.map(encodeCommand).join(''));
    });

    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length > 0) {
        const parsedVal = parseRespValue(buffer, 0);
        if (!parsedVal) break;
        buffer = buffer.slice(parsedVal.nextOffset);
        if (
          parsedVal.type === '*'
          && Array.isArray(parsedVal.value)
          && parsedVal.value[0] === 'message'
          && parsedVal.value.length >= 3
        ) {
          onMessage(String(parsedVal.value[1]), String(parsedVal.value[2]));
        }
      }
    });

    const scheduleReconnect = () => {
      if (closed) return;
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(connect, 2500);
    };
    socket.on('close', scheduleReconnect);
    socket.on('error', () => {
      try { socket.destroy(); } catch {}
    });
  }

  connect();
  return {
    close: () => {
      closed = true;
      clearTimeout(reconnectTimer);
      try { socket?.destroy(); } catch {}
    },
  };
}

module.exports = {
  createRedisSubscriber,
  isRedisConfigured: () => Boolean(REDIS_URL),
  redisGet,
  redisHealth,
  redisIncrWindow,
  redisPublish,
  redisSetEx,
};
