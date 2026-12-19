const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { WebSocket } = require('ws');

const { startServer } = require('../src/server');
const { parsePptx } = require('../src/parsers/pptxParser');
const { parseDocument } = require('../src/parsers/docsParser');
const { getLanAddresses, getPrimaryLanIp, getHotspotSummary } = require('../src/utils/network');
const { generateAll } = require('../scripts/createSamples');

function waitForMessage(ws, predicate, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off('message', onMsg);
      reject(new Error('Timed out waiting for WebSocket message'));
    }, timeoutMs);

    function onMsg(raw) {
      const msg = JSON.parse(raw.toString());
      if (predicate(msg)) {
        clearTimeout(timer);
        ws.off('message', onMsg);
        resolve(msg);
      }
    }

    ws.on('message', onMsg);
  });
}

function connectWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

test('Generate sample files and verify PPTX & DOCS parsers', async () => {
  await generateAll();
  const samplesDir = path.join(__dirname, '..', 'samples');

  const pptxBuf = fs.readFileSync(path.join(samplesDir, 'demo-presentation.pptx'));
  const pptx = await parsePptx(pptxBuf, 'demo-presentation.pptx');
  assert.equal(pptx.format, 'pptx');
  assert.equal(pptx.totalSlides, 3);
  assert.equal(pptx.width, 960);
  assert.equal(pptx.height, 540);
  assert.match(pptx.slides[0].title, /RemotePPT Live Demo/);
  assert.match(pptx.slides[0].notes, /Welcome everyone/);
  assert.ok(pptx.slides[0].elements.some((el) => el.kind === 'image' && el.src.startsWith('data:image/png;base64,')));
  assert.ok(pptx.slides[2].elements.some((el) => el.kind === 'table' && el.rows.length === 3));

  const docxBuf = fs.readFileSync(path.join(samplesDir, 'demo-notes.docx'));
  const parsedDocx = await parseDocument(docxBuf, 'demo-notes.docx');
  assert.equal(parsedDocx.format, 'docs');
  assert.match(parsedDocx.html, /RemotePPT Document Reader Demo/);
  assert.ok(parsedDocx.wordCount > 50);

  const plainDocs = await parseDocument(Buffer.from('Line one\n\nLine two'), 'notes.docs');
  assert.equal(plainDocs.format, 'docs');
  assert.match(plainDocs.html, /<p>Line one<\/p>/);
});

test('Hotspot and network interface classification & priority', () => {
  const mockInterfaces = {
    'vEthernet (WSL)': [{ family: 'IPv4', internal: false, address: '172.25.16.1' }],
    'Ethernet 3': [{ family: 'IPv4', internal: false, address: '192.168.56.1' }],
    'Local Area Connection* 10': [{ family: 'IPv4', internal: false, address: '192.168.137.1' }],
    'Wi-Fi': [{ family: 'IPv4', internal: false, address: '192.168.43.15' }],
  };

  const list = getLanAddresses(mockInterfaces);
  assert.equal(list[0].address, '192.168.43.15');
  assert.equal(list[0].kind, 'mobile-hotspot');
  assert.equal(list[0].isHotspot, true);

  const vbox = list.find((item) => item.address === '192.168.56.1');
  assert.equal(vbox.kind, 'virtual');
  assert.equal(vbox.usable, false);

  const winHotspot = list.find((item) => item.address === '192.168.137.1');
  assert.equal(winHotspot.kind, 'windows-hotspot');
  assert.equal(winHotspot.isHotspot, true);

  // Even when phone hotspot uses a standard 192.168.1.x subnet, Wi-Fi beats idle 192.168.137.1
  const standardWifiInterfaces = {
    'Local Area Connection* 2': [{ family: 'IPv4', internal: false, address: '192.168.137.1' }],
    'Wi-Fi': [{ family: 'IPv4', internal: false, address: '192.168.1.64' }],
  };
  assert.equal(getPrimaryLanIp(standardWifiInterfaces), '192.168.1.64');

  const summary = getHotspotSummary(mockInterfaces);
  assert.equal(summary.hasWindowsHotspot, true);
  assert.equal(summary.hasMobileHotspot, true);
  assert.equal(summary.windowsHotspotIp, '192.168.137.1');
  assert.equal(summary.mobileHotspotIp, '192.168.43.15');
  assert.equal(getPrimaryLanIp(mockInterfaces), '192.168.43.15');
});

test('End-to-end Host + Controller sync for PPTX, PDF, and DOCS', async (t) => {
  const instance = await startServer(0, '127.0.0.1');
  const baseUrl = `http://127.0.0.1:${instance.port}`;
  const wsUrl = `ws://127.0.0.1:${instance.port}/ws`;
  const samplesDir = path.join(__dirname, '..', 'samples');

  t.after(async () => {
    await instance.close();
  });

  // 1. Check network info & short /c controller route
  const netRes = await fetch(`${baseUrl}/api/network-info`);
  assert.equal(netRes.status, 200);
  const netInfo = await netRes.json();
  assert.equal(netInfo.port, instance.port);

  const shortCtrlRes = await fetch(`${baseUrl}/c`);
  assert.equal(shortCtrlRes.status, 200);

  // 2. Host connects and registers room
  const hostWs = await connectWs(wsUrl);
  t.after(() => hostWs.close());

  const hostInitPromise = waitForMessage(hostWs, (m) => m.type === 'host:init');
  hostWs.send(JSON.stringify({ type: 'host:register' }));
  const hostInit = await hostInitPromise;

  const roomCode = hostInit.session.roomCode;
  assert.ok(roomCode && roomCode.length >= 4);
  assert.ok(hostInit.connection.qrDataUrl.startsWith('data:image/png;base64,'));
  assert.ok(hostInit.connection.controllerUrl.includes(`/controller?room=${roomCode}`));
  assert.ok(hostInit.connection.shortControllerUrl.endsWith('/c'));
  assert.ok(hostInit.connection.hotspot && typeof hostInit.connection.hotspot.hasWindowsHotspot === 'boolean');

  // Verify switching network/hotspot IP updates roomInfo QR & controllerUrl
  const candidateIp = (hostInit.connection.lanAddresses || [])[0]?.address;
  if (candidateIp) {
    const switchRes = await fetch(
      `${baseUrl}/api/network-info?room=${encodeURIComponent(roomCode)}&ip=${encodeURIComponent(candidateIp)}`
    );
    assert.equal(switchRes.status, 200);
    const switchData = await switchRes.json();
    assert.equal(switchData.roomInfo.selectedIp, candidateIp);
    assert.ok(switchData.roomInfo.controllerUrl.includes(`http://${candidateIp}:${instance.port}/controller?room=${roomCode}`));
  }

  // 3. Controller connects to the same room
  const ctrlWs = await connectWs(wsUrl);
  t.after(() => ctrlWs.close());

  const ctrlInitPromise = waitForMessage(ctrlWs, (m) => m.type === 'controller:init');
  const hostPresencePromise = waitForMessage(
    hostWs,
    (m) => m.type === 'presence:updated' && m.controllerCount === 1
  );
  ctrlWs.send(JSON.stringify({ type: 'controller:register', roomCode }));
  const [ctrlInit, hostPresence] = await Promise.all([ctrlInitPromise, hostPresencePromise]);
  assert.equal(ctrlInit.session.roomCode, roomCode);
  assert.equal(hostPresence.controllerCount, 1);

  // 4. Host uploads .pptx and both receive file:loaded
  const pptxBytes = fs.readFileSync(path.join(samplesDir, 'demo-presentation.pptx'));
  const pptxForm = new FormData();
  pptxForm.append('file', new Blob([pptxBytes]), 'demo-presentation.pptx');

  const hostFilePromise = waitForMessage(hostWs, (m) => m.type === 'file:loaded');
  const ctrlFilePromise = waitForMessage(ctrlWs, (m) => m.type === 'file:loaded');
  const uploadRes = await fetch(`${baseUrl}/api/sessions/${roomCode}/upload`, {
    method: 'POST',
    body: pptxForm,
  });
  assert.equal(uploadRes.status, 200);
  const [hostFileMsg, ctrlFileMsg] = await Promise.all([hostFilePromise, ctrlFilePromise]);
  assert.equal(hostFileMsg.session.file.format, 'pptx');
  assert.equal(hostFileMsg.session.state.totalPages, 3);
  assert.equal(ctrlFileMsg.session.file.slideMeta[0].notes.includes('Welcome everyone'), true);

  // 5. Controller clicks Next -> Slide 2, Next -> Slide 3, Previous -> Slide 2
  const next1Promise = waitForMessage(hostWs, (m) => m.type === 'state:updated' && m.state.currentPage === 2);
  ctrlWs.send(JSON.stringify({ type: 'control:command', action: 'next' }));
  await next1Promise;

  const next2Promise = waitForMessage(hostWs, (m) => m.type === 'state:updated' && m.state.currentPage === 3);
  ctrlWs.send(JSON.stringify({ type: 'control:command', action: 'next' }));
  await next2Promise;

  const prevPromise = waitForMessage(hostWs, (m) => m.type === 'state:updated' && m.state.currentPage === 2);
  ctrlWs.send(JSON.stringify({ type: 'control:command', action: 'prev' }));
  await prevPromise;

  // Blackout & zoom check
  const blackoutPromise = waitForMessage(
    hostWs,
    (m) => m.type === 'state:updated' && m.state.blackout === true
  );
  ctrlWs.send(JSON.stringify({ type: 'control:command', action: 'blackout' }));
  await blackoutPromise;

  // 5b. Highlight & Erase annotation sync on Slide 2
  const hlStartPromise = waitForMessage(
    hostWs,
    (m) => m.type === 'annotations:updated' && m.page === 2 && m.strokes.length === 1
  );
  ctrlWs.send(JSON.stringify({ type: 'control:command', action: 'annotate-start', mode: 'highlight', x: 0.2, y: 0.3 }));
  const hlStart = await hlStartPromise;
  assert.equal(hlStart.strokes[0].kind, 'highlight');

  const hlMovePromise = waitForMessage(
    hostWs,
    (m) => m.type === 'annotations:point' && m.page === 2 && m.strokeIndex === 0
  );
  ctrlWs.send(JSON.stringify({ type: 'control:command', action: 'annotate-move', x: 0.5, y: 0.3 }));
  const hlMove = await hlMovePromise;
  assert.equal(hlMove.point.x, 0.5);
  ctrlWs.send(JSON.stringify({ type: 'control:command', action: 'annotate-end' }));

  const eraseStartPromise = waitForMessage(
    hostWs,
    (m) => m.type === 'annotations:updated' && m.page === 2 && m.strokes.length === 2
  );
  ctrlWs.send(JSON.stringify({ type: 'control:command', action: 'annotate-start', mode: 'erase', x: 0.35, y: 0.3 }));
  const eraseStart = await eraseStartPromise;
  assert.equal(eraseStart.strokes[1].kind, 'erase');
  ctrlWs.send(JSON.stringify({ type: 'control:command', action: 'annotate-end' }));

  const clearPromise = waitForMessage(
    hostWs,
    (m) => m.type === 'annotations:updated' && m.page === 2 && m.strokes.length === 0
  );
  ctrlWs.send(JSON.stringify({ type: 'control:command', action: 'annotate-clear' }));
  await clearPromise;

  // 6. Host uploads .pdf and verify PDF file stream
  const pdfBytes = fs.readFileSync(path.join(samplesDir, 'demo-document.pdf'));
  const pdfForm = new FormData();
  pdfForm.append('file', new Blob([pdfBytes]), 'demo-document.pdf');
  const pdfLoadedPromise = waitForMessage(
    hostWs,
    (m) => m.type === 'file:loaded' && m.session.file.format === 'pdf'
  );
  const pdfUploadRes = await fetch(`${baseUrl}/api/sessions/${roomCode}/upload`, {
    method: 'POST',
    body: pdfForm,
  });
  assert.equal(pdfUploadRes.status, 200);
  const pdfLoaded = await pdfLoadedPromise;
  const streamRes = await fetch(`${baseUrl}${pdfLoaded.session.file.pdfUrl}`);
  assert.equal(streamRes.status, 200);
  assert.equal(streamRes.headers.get('content-type'), 'application/pdf');
  const streamedBuf = Buffer.from(await streamRes.arrayBuffer());
  assert.ok(streamedBuf.subarray(0, 5).toString('utf8').startsWith('%PDF-'));

  // 7. Host uploads .docs file
  const docsBytes = fs.readFileSync(path.join(samplesDir, 'demo-notes.docs'));
  const docsForm = new FormData();
  docsForm.append('file', new Blob([docsBytes]), 'demo-notes.docs');
  const docsLoadedPromise = waitForMessage(
    ctrlWs,
    (m) => m.type === 'file:loaded' && m.session.file.format === 'docs'
  );
  const docsUploadRes = await fetch(`${baseUrl}/api/sessions/${roomCode}/upload`, {
    method: 'POST',
    body: docsForm,
  });
  assert.equal(docsUploadRes.status, 200);
  const docsLoaded = await docsLoadedPromise;
  assert.equal(docsLoaded.session.file.ext, '.docs');

  // 8. Unsupported extension rejected with 400
  const badForm = new FormData();
  badForm.append('file', new Blob(['hello']), 'malware.exe');
  const badRes = await fetch(`${baseUrl}/api/sessions/${roomCode}/upload`, {
    method: 'POST',
    body: badForm,
  });
  assert.equal(badRes.status, 400);
});
