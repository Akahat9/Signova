import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';

const SAFE_UID = /^[A-Za-z0-9._-]{1,128}$/;
const ONLINE_WINDOW_MS = 90 * 1000;
const AWAY_WINDOW_MS = 5 * 60 * 1000;

function millis(value) {
  if (typeof value?.toMillis === 'function') return value.toMillis();
  if (Number.isFinite(value?.seconds)) return (value.seconds * 1000) + Math.floor(Number(value.nanoseconds || 0) / 1e6);
  if (Number.isFinite(value)) return Number(value);
  return 0;
}

export function normalizePresenceSnapshot(snapshot, { now = Date.now() } = {}) {
  const data = snapshot?.data?.() || {};
  const uid = String(data.uid || snapshot?.id || '').trim();
  if (!SAFE_UID.test(uid)) return null;
  const state = ['online', 'away', 'offline', 'hidden'].includes(data.state) ? data.state : 'offline';
  const lastActiveAtMs = millis(data.lastActiveAt || data.updatedAt);
  const age = lastActiveAtMs ? Math.max(0, now - lastActiveAtMs) : Number.POSITIVE_INFINITY;
  const effectiveState = state === 'hidden'
    ? 'hidden'
    : state === 'offline'
      ? 'offline'
      : age <= ONLINE_WINDOW_MS
        ? 'online'
        : age <= AWAY_WINDOW_MS
          ? 'away'
          : 'offline';
  return {
    uid,
    state: effectiveState,
    rawState: state,
    lastActiveAtMs,
    deviceLabel: String(data.deviceLabel || 'Web').slice(0, 40),
    updatedAtMs: millis(data.updatedAt),
  };
}

export function presenceLabel(presence, { showLastSeen = true } = {}) {
  if (!presence || presence.state === 'hidden') {
    return { status: 'Hidden', detail: 'Presence hidden', device: 'Private mode', tone: 'offline' };
  }
  if (presence.state === 'online') {
    return { status: 'Online', detail: 'Active now', device: `${presence.deviceLabel || 'Web'} ready`, tone: 'online' };
  }
  if (presence.state === 'away') {
    return { status: 'Away', detail: 'Recently active', device: `${presence.deviceLabel || 'Web'} idle`, tone: 'away' };
  }
  const lastSeen = presence.lastActiveAtMs
    ? new Date(presence.lastActiveAtMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : '';
  return {
    status: 'Offline',
    detail: showLastSeen && lastSeen ? `Last seen ${lastSeen}` : 'Offline',
    device: 'Offline mode',
    tone: 'offline',
  };
}

export async function writeUserPresence({
  firestore,
  uid,
  state = 'online',
  deviceLabel = 'Web',
  makeDoc = doc,
  write = setDoc,
  timestamp = serverTimestamp,
} = {}) {
  const userUid = String(uid || '').trim();
  if (!firestore || !SAFE_UID.test(userUid)) throw new Error('Valid authenticated user is required for presence');
  const cleanState = ['online', 'away', 'offline', 'hidden'].includes(state) ? state : 'offline';
  const ref = makeDoc(firestore, 'userPresence', userUid);
  await write(ref, {
    uid: userUid,
    state: cleanState,
    deviceLabel: String(deviceLabel || 'Web').slice(0, 40),
    lastActiveAt: timestamp(),
    updatedAt: timestamp(),
  }, { merge: true });
  return { uid: userUid, state: cleanState };
}

export function subscribeUserPresence({
  firestore,
  uid,
  onPresence,
  onError = () => {},
  makeDoc = doc,
  subscribe = onSnapshot,
  now = Date.now,
} = {}) {
  const userUid = String(uid || '').trim();
  if (!firestore || !SAFE_UID.test(userUid) || typeof onPresence !== 'function') {
    throw new Error('Valid presence subscription is required');
  }
  return subscribe(makeDoc(firestore, 'userPresence', userUid), (snapshot) => {
    onPresence(normalizePresenceSnapshot(snapshot, { now: now() }));
  }, onError);
}

export function normalizeRedisPresencePayload(payload, { fallbackUid = '', now = Date.now() } = {}) {
  const data = payload?.presence || payload || {};
  const uid = String(data.uid || fallbackUid || '').trim();
  if (!SAFE_UID.test(uid)) return null;
  const raw = String(data.status || data.state || 'offline').toLowerCase();
  const mappedState = raw === 'idle'
    ? 'away'
    : (['online', 'away', 'typing', 'in_call', 'offline', 'hidden'].includes(raw) ? raw : 'offline');
  const updatedAtMs = Number(data.updatedAt || 0);
  const age = updatedAtMs ? Math.max(0, now - updatedAtMs) : Number.POSITIVE_INFINITY;
  const effectiveState = mappedState === 'hidden'
    ? 'hidden'
    : mappedState === 'offline'
      ? 'offline'
      : age <= ONLINE_WINDOW_MS
        ? mappedState
        : age <= AWAY_WINDOW_MS
          ? 'away'
          : 'offline';
  return {
    uid,
    state: effectiveState === 'typing' || effectiveState === 'in_call' ? 'online' : effectiveState,
    rawState: raw,
    typingTo: String(data.typingTo || ''),
    inCallWith: String(data.inCallWith || ''),
    lastActiveAtMs: updatedAtMs,
    deviceLabel: 'Web',
    updatedAtMs,
    source: 'redis',
  };
}

export async function writeRedisPresence({
  status = 'online',
  typingTo = '',
  inCallWith = '',
  request,
} = {}) {
  if (typeof request !== 'function') throw new Error('Presence request handler is required');
  return request('/api/presence', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, typingTo, inCallWith }),
  });
}

export function subscribeRedisPresence({
  uid,
  request,
  onPresence,
  onError = () => {},
  intervalMs = 15_000,
  now = Date.now,
} = {}) {
  const userUid = String(uid || '').trim();
  if (!SAFE_UID.test(userUid) || typeof request !== 'function' || typeof onPresence !== 'function') {
    return () => {};
  }
  let stopped = false;
  const poll = async () => {
    if (stopped) return;
    try {
      const payload = await request(`/api/presence?uid=${encodeURIComponent(userUid)}`);
      if (!stopped && payload?.presence) {
        onPresence(normalizeRedisPresencePayload(payload, { fallbackUid: userUid, now: now() }));
      }
    } catch (error) {
      if (!stopped) onError(error);
    }
  };
  poll();
  const timer = window.setInterval(poll, Math.max(5_000, Number(intervalMs) || 15_000));
  return () => {
    stopped = true;
    window.clearInterval(timer);
  };
}

export function buildPresenceWsUrl(baseUrl) {
  const clean = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!clean) return '';
  if (clean.startsWith('https://')) return `${clean.replace(/^https:\/\//, 'wss://')}/ws/presence`;
  if (clean.startsWith('http://')) return `${clean.replace(/^http:\/\//, 'ws://')}/ws/presence`;
  return '';
}

export function connectPresenceSocket({
  baseUrl,
  getToken,
  uids = [],
  onPresence,
  onStatusChange = () => {},
  now = Date.now,
} = {}) {
  if (typeof window === 'undefined' || typeof window.WebSocket !== 'function' || typeof onPresence !== 'function') {
    return { sendPresence: () => false, close: () => {} };
  }
  const wsUrl = buildPresenceWsUrl(baseUrl);
  if (!wsUrl) return { sendPresence: () => false, close: () => {} };

  let ws = null;
  let closed = false;
  let ready = false;
  let reconnectTimer = null;

  const connect = async () => {
    if (closed) return;
    try {
      const token = typeof getToken === 'function' ? await getToken() : '';
      if (!token || closed) return;
      ws = new window.WebSocket(wsUrl);
      ws.onopen = () => {
        if (closed) return;
        ws.send(JSON.stringify({ type: 'auth', token }));
      };
      ws.onmessage = (event) => {
        if (closed) return;
        try {
          const msg = JSON.parse(event.data);
          if (msg?.type === 'ready') {
            ready = true;
            onStatusChange('connected');
            if (Array.isArray(uids) && uids.length) {
              ws.send(JSON.stringify({ type: 'subscribe', uids: uids.slice(0, 60) }));
            }
          } else if (msg?.type === 'presence' && msg.presence) {
            onPresence(normalizeRedisPresencePayload(msg, { fallbackUid: msg.presence.uid, now: now() }));
          }
        } catch {
          // ignore malformed messages
        }
      };
      const handleClose = () => {
        ready = false;
        onStatusChange('disconnected');
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 4000);
        }
      };
      ws.onclose = handleClose;
      ws.onerror = () => {
        try { ws.close(); } catch {}
      };
    } catch {
      if (!closed) {
        reconnectTimer = window.setTimeout(connect, 5000);
      }
    }
  };

  void connect();

  return {
    sendPresence: (payload) => {
      if (!ready || !ws || ws.readyState !== 1) return false;
      try {
        ws.send(JSON.stringify({ type: 'presence', ...payload }));
        return true;
      } catch {
        return false;
      }
    },
    close: () => {
      closed = true;
      ready = false;
      window.clearTimeout(reconnectTimer);
      try { ws?.close(); } catch {}
    },
  };
}
