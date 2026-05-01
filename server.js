// server.js — merged catfeeder + vibrateping
const express = require('express');
const path = require('path');
const http = require('http');
const { Server } = require('socket.io');
const admin = require('firebase-admin');

// ─── Init Express + HTTP ───────────────────────────────────────────────────
const app = express();
const server = http.createServer(app);

// ─── Socket.IO (namespace /vibrate — biar gak pollute catfeeder) ───────────
const io = new Server(server, {
  cors: { origin: process.env.CORS_ORIGIN || '*', methods: ['GET', 'POST', 'PUT', 'DELETE'] },
  pingTimeout: 60000,
  pingInterval: 25000,
});
const vibrateNs = io.of('/vibrate');

// ─── Firebase (untuk vibrateping FCM) ─────────────────────────────────────
// Railway: set env var FIREBASE_SERVICE_ACCOUNT dengan isi service-account.json (satu baris JSON)
// Lokal: tetap pakai service-account.json file
let firebaseCredential;
if (process.env.FIREBASE_SERVICE_ACCOUNT) {
  firebaseCredential = admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT));
} else {
  firebaseCredential = admin.credential.cert(require('./service-account.json'));
}
admin.initializeApp({ credential: firebaseCredential });

const EXPO_EXPERIENCE_ID = '@radelfi/VibratePing';
const EXPO_SCOPE_KEY     = '@radelfi/VibratePing';

// ─── CatFeeder imports ─────────────────────────────────────────────────────
const scheduleRoutes = require('./src/catfeeder/routes/schedule');
const feedRoutes     = require('./src/catfeeder/routes/feed');
const { loadSchedules } = require('./src/catfeeder/services/scheduler');
const { initDb }        = require('./src/catfeeder/models/db');

// ─── Middleware ────────────────────────────────────────────────────────────
app.use(express.json());

// ─── State (vibrateping — in-memory, sama persis seperti sebelumnya) ───────
const users   = {};
const invites = {};

// ─── Shared: tunnel URL ────────────────────────────────────────────────────
let tunnelUrl = '';
app.get('/api/tunnel-url',  (req, res) => res.json({ url: tunnelUrl }));
app.post('/api/tunnel-url', (req, res) => {
  tunnelUrl = req.body.url;
  console.log('[TUNNEL] URL updated:', tunnelUrl);
  res.json({ ok: true });
});

// ─── CatFeeder: ESP32 cam ─────────────────────────────────────────────────
let espIP = '';
app.get('/api/esp-ip',  (req, res) => res.json({ ip: espIP }));
app.post('/api/esp-ip', (req, res) => {
  espIP = req.body.ip;
  console.log('[ESP] IP registered:', espIP);
  res.json({ ok: true });
});

app.get('/api/stream', (req, res) => {
  if (!espIP) return res.status(503).json({ error: 'ESP32 not connected' });
  http.get(`http://${espIP}/stream`, (espRes) => {
    res.setHeader('Content-Type', espRes.headers['content-type']);
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Access-Control-Allow-Origin', '*');
    espRes.pipe(res);
    req.on('close', () => espRes.destroy());
  }).on('error', (err) => {
    console.error('[STREAM] Error:', err.message);
    res.status(502).json({ error: 'stream failed' });
  });
});

app.get('/api/snapshot', (req, res) => {
  if (!espIP) return res.status(503).json({ error: 'ESP32 not connected' });
  http.get(`http://${espIP}/api/snapshot`, (espRes) => {
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Access-Control-Allow-Origin', '*');
    espRes.pipe(res);
  }).on('error', () => res.status(502).json({ error: 'snapshot failed' }));
});

// ─── CatFeeder REST routes ─────────────────────────────────────────────────
app.use('/api/catfeeder/schedules', scheduleRoutes);
app.use('/api/catfeeder/feed',      feedRoutes);

// ─── VibratePing REST routes ───────────────────────────────────────────────
app.get('/api/vibrate/status', (req, res) => res.json({
  users: Object.keys(users).length,
  invites: Object.keys(invites).length,
  timestamp: new Date().toISOString(),
}));

app.post('/api/vibrate/register-token', async (req, res) => {
  const { userId, fcmToken, platform = 'android' } = req.body;
  if (!userId || !fcmToken)
    return res.status(400).json({ ok: false, error: 'userId and fcmToken required' });

  if (users[userId]) {
    users[userId].fcmToken = fcmToken;
    users[userId].platform = platform;
  } else {
    users[userId] = {
      socketId: null, name: null, partnerId: null, location: null,
      fcmToken, platform, lastSeen: Date.now(), createdAt: Date.now(),
    };
  }
  res.json({ ok: true });
});

app.post('/api/vibrate/ping-fallback', async (req, res) => {
  const { from, fromName, to, customMessage } = req.body;
  if (!from || !to)
    return res.status(400).json({ success: false, error: 'from and to required' });

  const target = users[to];
  if (!target?.fcmToken)
    return res.status(404).json({ success: false, error: `${to} has no FCM token` });

  const result = await sendFCM(
    target.fcmToken,
    '💛 Rasa Masuk',
    `${fromName || from} lagi kangen kamu${customMessage ? `: ${customMessage}` : ''}`,
    { senderId: from, fromName: fromName || from, type: 'ping', timestamp: Date.now().toString(), ...(customMessage && { customMessage }) },
    'high'
  );

  if (result.success) res.json({ success: true, messageId: result.messageId, method: 'fcm' });
  else res.status(500).json({ success: false, error: result.error });
});

// ─── FCM helper ───────────────────────────────────────────────────────────
const sendFCM = async (fcmToken, title, body, data = {}, priority = 'high') => {
  try {
    const message = {
      token: fcmToken,
      notification: { title, body },
      data: { ...data, experienceId: EXPO_EXPERIENCE_ID, scopeKey: EXPO_SCOPE_KEY, timestamp: Date.now().toString() },
      android: {
        priority,
        ttl: 3600,
        notification: { channelId: data.type === 'ping' ? 'radelfi-ping' : 'radelfi-default', sound: 'default' },
      },
      apns: {
        payload: { aps: { alert: { title, body }, sound: 'default', contentAvailable: true, mutableContent: true } },
        headers: { 'apns-priority': priority === 'high' ? '10' : '5' },
      },
    };
    const response = await admin.messaging().send(message);
    return { success: true, messageId: response };
  } catch (error) {
    if (
      error.code === 'messaging/invalid-registration-token' ||
      error.code === 'messaging/registration-token-not-registered'
    ) {
      for (const [uid, u] of Object.entries(users)) {
        if (u.fcmToken === fcmToken) { users[uid].fcmToken = null; break; }
      }
    }
    return { success: false, error: error.message, code: error.code };
  }
};

// ─── VibratePing Socket.IO (namespace /vibrate) ────────────────────────────
vibrateNs.on('connection', (socket) => {
  console.log(`[SOCKET/vibrate] + Connected: ${socket.id}`);

  socket.on('register', (data) => {
    const { userId, name, partnerId, fcmToken, platform = 'android' } = data;
    if (!userId || !name) { socket.emit('error', 'userId and name required'); return; }

    const existingToken    = users[userId]?.fcmToken;
    const existingPartner  = users[userId]?.partnerId;
    users[userId] = {
      socketId: socket.id, name,
      partnerId: partnerId || existingPartner || null,
      location: null,
      fcmToken: fcmToken || existingToken || null,
      platform,
      lastSeen: Date.now(),
      createdAt: users[userId]?.createdAt || Date.now(),
    };
    socket.userId = userId;

    socket.emit('registered', { userId, message: 'Connected successfully', timestamp: Date.now() });

    if (partnerId && users[partnerId]) {
      const p = users[partnerId];
      const pOnline = !!(p.socketId && vibrateNs.sockets.get(p.socketId));
      socket.emit('partner_status', { online: pOnline, name: p.name, userId: partnerId, lastSeen: p.lastSeen });
      if (pOnline)
        vibrateNs.to(p.socketId).emit('partner_status', { online: true, name, userId, timestamp: Date.now() });
    }
  });

  socket.on('get_partner_status', ({ userId }) => {
    const user = users[userId];
    if (!user) { socket.emit('error', 'User not found'); return; }
    const partner = users[user.partnerId];
    socket.emit('partner_status', {
      online: !!(partner?.socketId && vibrateNs.sockets.get(partner.socketId)),
      name: partner?.name || null,
      userId: user.partnerId || null,
      lastSeen: partner?.lastSeen,
    });
  });

  socket.on('send_invite', ({ from, to }) => {
    const target = users[to];
    if (!target) { socket.emit('invite_result', { success: false, message: `User ${to} not found` }); return; }

    const inviteId = `${from}-${to}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    invites[inviteId] = { from, to, status: 'pending', createdAt: Date.now() };
    const fromName = users[from]?.name || from;
    const payload  = { inviteId, senderId: from, fromName, type: 'invite' };

    if (target.socketId && vibrateNs.sockets.get(target.socketId)) {
      vibrateNs.to(target.socketId).emit('incoming_invite', payload);
    } else if (target.fcmToken) {
      sendFCM(target.fcmToken, '💌 Undangan Masuk', `${fromName} mengundang kamu jadi partner`, payload, 'high');
    } else {
      socket.emit('invite_result', { success: false, message: `${to} offline, no FCM token` }); return;
    }
    socket.emit('invite_sent', { inviteId, to, timestamp: Date.now() });
  });

  socket.on('respond_invite', ({ inviteId, accept }) => {
    const invite = invites[inviteId];
    if (!invite) { socket.emit('error', 'Invite not found'); return; }

    const sender    = users[invite.from];
    const responder = users[invite.to];
    const rName     = responder?.name || invite.to;
    const copy      = { ...invite };

    if (accept) {
      if (sender)    sender.partnerId    = invite.to;
      if (responder) responder.partnerId = invite.from;

      if (sender?.socketId && vibrateNs.sockets.get(sender.socketId)) {
        vibrateNs.to(sender.socketId).emit('invite_accepted', { by: invite.to, byName: rName, timestamp: Date.now() });
        vibrateNs.to(sender.socketId).emit('partner_status', { online: true, name: rName, userId: invite.to });
        delete invites[inviteId];
      } else if (sender?.fcmToken) {
        sendFCM(sender.fcmToken, '✅ Undangan Diterima', `${rName} menerima undangan kamu!`,
          { type: 'invite_accepted', by: copy.to, byName: rName }, 'normal'
        ).finally(() => delete invites[inviteId]);
      } else {
        delete invites[inviteId];
      }

      socket.emit('partner_status', {
        online: !!sender?.socketId, name: sender?.name || invite.from, userId: invite.from,
      });
    } else {
      if (sender?.socketId && vibrateNs.sockets.get(sender.socketId))
        vibrateNs.to(sender.socketId).emit('invite_rejected', { by: invite.to, byName: rName, timestamp: Date.now() });
      delete invites[inviteId];
    }
  });

  socket.on('ping', (data) => {
    const { from, to, customMessage } = data;
    if (!from || !to) { socket.emit('ping_error', 'from and to required'); return; }

    const target   = users[to];
    const fromName = users[from]?.name || from;
    const payload  = { senderId: from, fromName, type: 'ping', timestamp: Date.now().toString(), ...(customMessage && { customMessage }) };

    if (target?.socketId && vibrateNs.sockets.get(target.socketId)) {
      vibrateNs.to(target.socketId).emit('ping', { from, fromName, type: 'ping', timestamp: Date.now().toString(), via: 'socket', ...(customMessage && { customMessage }) });
      socket.emit('ping_ack');
    } else if (target?.fcmToken) {
      sendFCM(target.fcmToken, '💛 Rasa Masuk', `${fromName} lagi kangen kamu${customMessage ? `: ${customMessage}` : ''}`, payload, 'high')
        .then((r) => r.success ? socket.emit('ping_ack') : socket.emit('ping_error', r.error));
    } else {
      socket.emit('ping_error', `${to} offline, no FCM token`);
    }
  });

  socket.on('location_update', (data) => {
    const { userId, lat, lng, accuracy, timestamp: ts } = data;
    if (!userId || lat == null || lng == null) return;

    const userData = users[userId];
    if (!userData) return;

    userData.location = { lat, lng, accuracy: accuracy || null, timestamp: ts || new Date().toISOString(), receivedAt: Date.now() };

    const partner = users[userData.partnerId];
    if (partner?.socketId && vibrateNs.sockets.get(partner.socketId)) {
      vibrateNs.to(partner.socketId).emit('location_update', {
        from: userId, fromName: userData.name, lat, lng, accuracy: accuracy || null, timestamp: userData.location.timestamp,
      });
    }
  });

  socket.on('disconnect', (reason) => {
    const userId = socket.userId;
    if (!userId || !users[userId]) return;
    const partnerId = users[userId].partnerId;
    users[userId].socketId = null;
    users[userId].lastSeen = Date.now();

    const partner = users[partnerId];
    if (partner?.socketId && vibrateNs.sockets.get(partner.socketId))
      vibrateNs.to(partner.socketId).emit('partner_status', { online: false, userId, lastSeen: users[userId].lastSeen, reason });
  });
});

// ─── Cleanup jobs ──────────────────────────────────────────────────────────
setInterval(() => {
  const now = Date.now();
  for (const [id, inv] of Object.entries(invites))
    if (now - inv.createdAt > 86400000) delete invites[id];
}, 3600000);

setInterval(() => {
  const now = Date.now();
  let removed = 0;
  for (const [uid, u] of Object.entries(users))
    if (!u.socketId && now - (u.lastSeen || 0) > 2592000000 && !u.fcmToken) { delete users[uid]; removed++; }
  if (removed > 0) console.log(`[CLEANUP] Removed ${removed} stale users`);
}, 86400000);

// ─── Static frontend ───────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, '../frontend')));
app.get('/', (req, res) => res.sendFile(path.join(__dirname, '../frontend/index.html')));

// ─── Boot ──────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;

initDb().then(() => {
  loadSchedules();
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`\n[SERVER] Running on :${PORT}`);
    console.log(`[SERVER] CatFeeder API  → /api/catfeeder/*`);
    console.log(`[SERVER] VibratePing API → /api/vibrate/*`);
    console.log(`[SERVER] Socket.IO ns   → /vibrate\n`);
  });
});

process.on('SIGTERM', () => {
  server.close(() => process.exit(0));
});

module.exports = { app, server, io, vibrateNs, users, invites };