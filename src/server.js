const path = require('path');
const http = require('http');
const express = require('express');
const multer = require('multer');
const QRCode = require('qrcode');
const { WebSocketServer, WebSocket } = require('ws');

const { getLanAddresses, getPrimaryLanIp, getHotspotSummary } = require('./utils/network');
const { parsePptx } = require('./parsers/pptxParser');
const { parseDocument } = require('./parsers/docsParser');
const { SessionStore } = require('./sessionStore');

const SUPPORTED_EXTENSIONS = new Set(['.pdf', '.pptx', '.docx', '.doc', '.docs']);

function safeSend(ws, payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function createServer(options = {}) {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const store = new SessionStore();

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 100 * 1024 * 1024 }, // 100 MB
  });

  app.use(express.json({ limit: '5mb' }));

  const publicDir = path.join(__dirname, '..', 'public');
  app.use(express.static(publicDir));

  // Serve PDF.js locally so PDF rendering works completely offline on the LAN
  const pdfjsBuildDir = path.join(__dirname, '..', 'node_modules', 'pdfjs-dist', 'build');
  app.use('/vendor/pdfjs', express.static(pdfjsBuildDir));

  // Clean HTML page routes
  app.get('/', (req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  app.get('/host', (req, res) => {
    res.sendFile(path.join(publicDir, 'host.html'));
  });

  app.get('/controller', (req, res) => {
    res.sendFile(path.join(publicDir, 'controller.html'));
  });

  app.get('/c', (req, res) => {
    res.sendFile(path.join(publicDir, 'controller.html'));
  });

  function getActivePort() {
    const addr = server.address();
    if (addr && typeof addr === 'object') return addr.port;
    return Number(options.port || process.env.PORT || 3000);
  }

  async function buildConnectionInfo(roomCode, reqHostHeader = null, preferredIp = null) {
    const port = getActivePort();
    const lanAddresses = getLanAddresses();
    const hotspot = getHotspotSummary();
    const primaryIp = getPrimaryLanIp();

    const validPreferred =
      preferredIp && lanAddresses.some((entry) => entry.address === preferredIp)
        ? preferredIp
        : null;
    const selectedIp = validPreferred || primaryIp;

    // Use selected LAN/Hotspot IP for QR & phone pairing even when Host opened localhost
    const hostForLan =
      selectedIp !== 'localhost' ? `${selectedIp}:${port}` : reqHostHeader || `localhost:${port}`;
    const controllerUrl = `http://${hostForLan}/controller?room=${encodeURIComponent(roomCode)}`;
    const shortControllerUrl = `http://${hostForLan}/c`;
    const qrDataUrl = await QRCode.toDataURL(controllerUrl, {
      margin: 1,
      width: 240,
      color: {
        dark: '#14532D',
        light: '#FFFFFF',
      },
    });
    return {
      port,
      primaryIp,
      selectedIp,
      hotspot,
      lanAddresses,
      controllerUrl,
      shortControllerUrl,
      qrDataUrl,
    };
  }

  // ---------- REST API ----------

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, uptime: process.uptime() });
  });

  app.get('/api/network-info', async (req, res) => {
    const port = getActivePort();
    const primaryIp = getPrimaryLanIp();
    const lanAddresses = getLanAddresses();
    const hotspot = getHotspotSummary();
    const room = req.query.room ? String(req.query.room).toUpperCase() : null;
    const preferredIp = req.query.ip ? String(req.query.ip).trim() : null;
    const activeIp =
      preferredIp && lanAddresses.some((entry) => entry.address === preferredIp)
        ? preferredIp
        : primaryIp;
    const baseUrl = `http://${activeIp}:${port}`;
    const result = {
      port,
      primaryIp,
      selectedIp: activeIp,
      hotspot,
      lanAddresses,
      hostUrl: `${baseUrl}/host`,
      controllerBaseUrl: `${baseUrl}/controller`,
    };
    if (room) {
      result.roomInfo = await buildConnectionInfo(room, req.headers.host, preferredIp);
    }
    res.json(result);
  });

  app.get('/api/sessions', (req, res) => {
    res.json({ sessions: store.listPublicSessions() });
  });

  app.post('/api/sessions', async (req, res) => {
    const preferred = req.body && req.body.roomCode ? req.body.roomCode : null;
    const session = store.createSession(preferred);
    const info = await buildConnectionInfo(session.roomCode, req.headers.host);
    res.json({
      roomCode: session.roomCode,
      ...info,
    });
  });

  app.get('/api/sessions/:roomCode', async (req, res) => {
    const session = store.getSession(req.params.roomCode);
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }
    const info = await buildConnectionInfo(session.roomCode, req.headers.host);
    res.json({
      session: store.serializeControllerSnapshot(session),
      connection: info,
    });
  });

  app.get('/api/files/:fileId', (req, res) => {
    const stored = store.getStoredFile(req.params.fileId);
    if (!stored) {
      return res.status(404).json({ error: 'File not found' });
    }
    res.setHeader('Content-Type', stored.mimeType);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodeURIComponent(stored.filename)}"`
    );
    res.setHeader('Cache-Control', 'no-store');
    res.send(stored.buffer);
  });

  app.post('/api/sessions/:roomCode/upload', upload.single('file'), async (req, res) => {
    try {
      const session = store.getSession(req.params.roomCode);
      if (!session) {
        return res.status(404).json({ error: 'Room not found. Please reload Host.' });
      }
      if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded.' });
      }

      const originalName = req.file.originalname || 'untitled';
      const ext = path.extname(originalName).toLowerCase();
      if (!SUPPORTED_EXTENSIONS.has(ext)) {
        return res.status(400).json({
          error: `Unsupported file type "${ext || 'unknown'}". Allowed: .pdf, .pptx, .docx, .doc, .docs`,
        });
      }

      let payload;
      if (ext === '.pdf') {
        payload = {
          filename: originalName,
          ext,
          format: 'pdf',
          size: req.file.size,
          pdfBuffer: req.file.buffer,
        };
      } else if (ext === '.pptx') {
        const pptxData = await parsePptx(req.file.buffer, originalName);
        if (!pptxData.slides || pptxData.slides.length === 0) {
          return res.status(422).json({ error: 'No slides were found inside this .pptx file.' });
        }
        payload = {
          filename: originalName,
          ext,
          format: 'pptx',
          size: req.file.size,
          pptxData,
        };
      } else {
        // .docx, .doc, .docs
        const docsData = await parseDocument(req.file.buffer, originalName);
        payload = {
          filename: originalName,
          ext,
          format: 'docs',
          size: req.file.size,
          docsData,
        };
      }

      store.storeFile(session.roomCode, payload);

      // Broadcast newly loaded file to Host and all Controllers
      const hostSnap = store.serializeHostSnapshot(session);
      const ctrlSnap = store.serializeControllerSnapshot(session);

      if (session.hostWs) {
        safeSend(session.hostWs, { type: 'file:loaded', session: hostSnap });
      }
      for (const ctrl of session.controllers) {
        safeSend(ctrl, { type: 'file:loaded', session: ctrlSnap });
      }

      res.json({
        ok: true,
        session: hostSnap,
      });
    } catch (err) {
      console.error('Upload/parse error:', err);
      res.status(500).json({
        error: err.message || 'Failed to parse uploaded file.',
      });
    }
  });

  // ---------- WebSocket Sync ----------

  function broadcastState(session) {
    session.updatedAt = Date.now();
    const statePayload = {
      type: 'state:updated',
      state: { ...session.state },
      controllerCount: session.controllers.size,
      hasHost: Boolean(session.hostWs),
    };
    if (session.hostWs) safeSend(session.hostWs, statePayload);
    for (const ctrl of session.controllers) {
      safeSend(ctrl, statePayload);
    }
  }

  function broadcastPresence(session) {
    const payload = {
      type: 'presence:updated',
      hasHost: Boolean(session.hostWs),
      controllerCount: session.controllers.size,
    };
    if (session.hostWs) safeSend(session.hostWs, payload);
    for (const ctrl of session.controllers) {
      safeSend(ctrl, payload);
    }
  }

  wss.on('connection', (ws) => {
    ws.isAlive = true;
    ws.role = null;
    ws.roomCode = null;

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', async (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return safeSend(ws, { type: 'error', message: 'Invalid JSON message' });
      }

      if (msg.type === 'host:register') {
        const session = store.createSession(msg.roomCode || null);
        // Replace old host socket reference if reconnecting
        ws.role = 'host';
        ws.roomCode = session.roomCode;
        session.hostWs = ws;
        session.updatedAt = Date.now();

        const connection = await buildConnectionInfo(session.roomCode);
        safeSend(ws, {
          type: 'host:init',
          session: store.serializeHostSnapshot(session),
          connection,
        });
        broadcastPresence(session);
        return;
      }

      if (msg.type === 'controller:register') {
        const session = store.getSession(msg.roomCode);
        if (!session) {
          return safeSend(ws, {
            type: 'error',
            code: 'ROOM_NOT_FOUND',
            message: `Room "${msg.roomCode || ''}" was not found on this network.`,
          });
        }
        ws.role = 'controller';
        ws.roomCode = session.roomCode;
        session.controllers.add(ws);
        session.updatedAt = Date.now();

        safeSend(ws, {
          type: 'controller:init',
          session: store.serializeControllerSnapshot(session),
        });
        broadcastPresence(session);
        return;
      }

      const session = store.getSession(ws.roomCode);
      if (!session) {
        return safeSend(ws, { type: 'error', message: 'Not registered to an active room' });
      }

      if (msg.type === 'host:state' && ws.role === 'host') {
        if (typeof msg.totalPages === 'number' && msg.totalPages >= 1) {
          session.state.totalPages = Math.floor(msg.totalPages);
        }
        if (typeof msg.currentPage === 'number') {
          const maxP = Math.max(1, session.state.totalPages || 1);
          session.state.currentPage = Math.max(1, Math.min(maxP, Math.floor(msg.currentPage)));
        }
        if (typeof msg.zoom === 'number') {
          session.state.zoom = Math.max(0.5, Math.min(2.5, Number(msg.zoom.toFixed(2))));
        }
        if (typeof msg.blackout === 'boolean') {
          session.state.blackout = msg.blackout;
        }
        if (msg.docViewMode === 'paginated' || msg.docViewMode === 'scroll') {
          session.state.docViewMode = msg.docViewMode;
        }
        if (Array.isArray(msg.slideMeta) && session.file) {
          session.file.slideMeta = msg.slideMeta;
          for (const ctrl of session.controllers) {
            safeSend(ctrl, {
              type: 'file:loaded',
              session: store.serializeControllerSnapshot(session),
            });
          }
        }
        broadcastState(session);
        return;
      }

      if (msg.type === 'control:command') {
        const maxPage = Math.max(1, session.state.totalPages || 1);
        const action = msg.action;

        switch (action) {
          case 'next':
            session.state.currentPage = Math.min(maxPage, session.state.currentPage + 1);
            broadcastState(session);
            break;
          case 'prev':
            session.state.currentPage = Math.max(1, session.state.currentPage - 1);
            broadcastState(session);
            break;
          case 'first':
            session.state.currentPage = 1;
            broadcastState(session);
            break;
          case 'last':
            session.state.currentPage = maxPage;
            broadcastState(session);
            break;
          case 'goto': {
            const target = Math.floor(Number(msg.page) || 1);
            session.state.currentPage = Math.max(1, Math.min(maxPage, target));
            broadcastState(session);
            break;
          }
          case 'zoom-in':
            session.state.zoom = Math.min(2.5, Number((session.state.zoom + 0.15).toFixed(2)));
            broadcastState(session);
            break;
          case 'zoom-out':
            session.state.zoom = Math.max(0.5, Number((session.state.zoom - 0.15).toFixed(2)));
            broadcastState(session);
            break;
          case 'zoom-reset':
            session.state.zoom = 1;
            broadcastState(session);
            break;
          case 'blackout':
            session.state.blackout =
              typeof msg.value === 'boolean' ? msg.value : !session.state.blackout;
            broadcastState(session);
            break;
          case 'doc-mode':
            if (msg.mode === 'paginated' || msg.mode === 'scroll') {
              session.state.docViewMode = msg.mode;
              broadcastState(session);
            }
            break;
          case 'fullscreen':
            if (session.hostWs) {
              safeSend(session.hostWs, { type: 'host:command', action: 'fullscreen' });
            }
            break;
          case 'laser':
            session.state.laser = {
              active: Boolean(msg.active),
              x: typeof msg.x === 'number' ? Math.max(0, Math.min(1, msg.x)) : 0.5,
              y: typeof msg.y === 'number' ? Math.max(0, Math.min(1, msg.y)) : 0.5,
              mode: msg.mode === 'highlight' || msg.mode === 'erase' ? msg.mode : 'point',
            };
            if (session.hostWs) {
              safeSend(session.hostWs, {
                type: 'host:laser',
                laser: session.state.laser,
              });
            }
            break;
          case 'annotate-start': {
            const page = session.state.currentPage || 1;
            const kind = msg.mode === 'erase' ? 'erase' : 'highlight';
            const x = typeof msg.x === 'number' ? Math.max(0, Math.min(1, msg.x)) : 0.5;
            const y = typeof msg.y === 'number' ? Math.max(0, Math.min(1, msg.y)) : 0.5;
            if (!session.state.annotations[page]) {
              session.state.annotations[page] = [];
            }
            const strokes = session.state.annotations[page];
            strokes.push({ kind, points: [{ x, y }] });
            ws._activeStroke = { page, index: strokes.length - 1, kind };

            session.state.laser = { active: true, x, y, mode: kind };
            if (session.hostWs) {
              safeSend(session.hostWs, { type: 'host:laser', laser: session.state.laser });
            }

            const payload = { type: 'annotations:updated', page, strokes };
            if (session.hostWs) safeSend(session.hostWs, payload);
            for (const ctrl of session.controllers) safeSend(ctrl, payload);
            break;
          }
          case 'annotate-move': {
            const active = ws._activeStroke;
            if (!active) break;
            const strokes = session.state.annotations[active.page];
            const stroke = strokes && strokes[active.index];
            if (!stroke || stroke.points.length >= 2500) break;

            const x = typeof msg.x === 'number' ? Math.max(0, Math.min(1, msg.x)) : 0.5;
            const y = typeof msg.y === 'number' ? Math.max(0, Math.min(1, msg.y)) : 0.5;
            const point = { x, y };
            stroke.points.push(point);

            session.state.laser = { active: true, x, y, mode: active.kind };
            if (session.hostWs) {
              safeSend(session.hostWs, { type: 'host:laser', laser: session.state.laser });
            }

            const payload = {
              type: 'annotations:point',
              page: active.page,
              strokeIndex: active.index,
              kind: active.kind,
              point,
            };
            if (session.hostWs) safeSend(session.hostWs, payload);
            for (const ctrl of session.controllers) safeSend(ctrl, payload);
            break;
          }
          case 'annotate-end':
            ws._activeStroke = null;
            session.state.laser = { ...session.state.laser, active: false };
            if (session.hostWs) {
              safeSend(session.hostWs, { type: 'host:laser', laser: session.state.laser });
            }
            break;
          case 'annotate-clear': {
            const page = session.state.currentPage || 1;
            session.state.annotations[page] = [];
            ws._activeStroke = null;
            const payload = { type: 'annotations:updated', page, strokes: [] };
            if (session.hostWs) safeSend(session.hostWs, payload);
            for (const ctrl of session.controllers) safeSend(ctrl, payload);
            break;
          }
          default:
            break;
        }
      }
    });

    ws.on('close', () => {
      const session = store.getSession(ws.roomCode);
      if (!session) return;
      if (ws.role === 'host' && session.hostWs === ws) {
        session.hostWs = null;
      } else if (ws.role === 'controller') {
        session.controllers.delete(ws);
      }
      broadcastPresence(session);
    });
  });

  const heartbeatInterval = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 25000);
  heartbeatInterval.unref();

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  async function close() {
    clearInterval(heartbeatInterval);
    for (const client of wss.clients) {
      client.terminate();
    }
    await new Promise((resolve) => wss.close(resolve));
    if (typeof server.closeAllConnections === 'function') {
      server.closeAllConnections();
    }
    await new Promise((resolve) => server.close(resolve));
  }

  return { app, server, wss, store, close };
}

function startServer(port = Number(process.env.PORT || 3000), host = '0.0.0.0') {
  const instance = createServer({ port });
  return new Promise((resolve, reject) => {
    instance.server.on('error', reject);
    instance.server.listen(port, host, () => {
      const addr = instance.server.address();
      const actualPort = addr && typeof addr === 'object' ? addr.port : port;
      const primaryIp = getPrimaryLanIp();
      console.log(`\n  RemotePPT server is running!`);
      console.log(`  Local Host:   http://localhost:${actualPort}/host`);
      console.log(`  LAN Host:     http://${primaryIp}:${actualPort}/host`);
      console.log(`  Phone Ctrl:   http://${primaryIp}:${actualPort}/c\n`);
      resolve({ ...instance, port: actualPort, primaryIp });
    });
  });
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

module.exports = {
  createServer,
  startServer,
};
