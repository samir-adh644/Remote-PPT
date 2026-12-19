import { renderPptxSlide } from '/pptxRenderer.js';
import { renderAnnotations } from '/annotationCanvas.js';
import * as pdfjsLib from '/vendor/pdfjs/pdf.min.mjs';

pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';

const els = {
  roomBadge: document.getElementById('roomBadge'),
  controllerDot: document.getElementById('controllerDot'),
  controllerCountLabel: document.getElementById('controllerCountLabel'),
  activeFileBadge: document.getElementById('activeFileBadge'),
  fileInput: document.getElementById('fileInput'),
  openFileBtn: document.getElementById('openFileBtn'),
  emptyUploadBtn: document.getElementById('emptyUploadBtn'),
  toggleSidebarBtn: document.getElementById('toggleSidebarBtn'),
  blackoutBtn: document.getElementById('blackoutBtn'),
  fullscreenBtn: document.getElementById('fullscreenBtn'),
  hostBody: document.getElementById('hostBody'),
  hotspotDot: document.getElementById('hotspotDot'),
  hotspotStatusText: document.getElementById('hotspotStatusText'),
  networkSelect: document.getElementById('networkSelect'),
  refreshNetBtn: document.getElementById('refreshNetBtn'),
  qrImage: document.getElementById('qrImage'),
  lanUrlBox: document.getElementById('lanUrlBox'),
  copyUrlBtn: document.getElementById('copyUrlBtn'),
  openCtrlTabBtn: document.getElementById('openCtrlTabBtn'),
  outlineHeading: document.getElementById('outlineHeading'),
  thumbsList: document.getElementById('thumbsList'),
  stageWrapper: document.getElementById('stageWrapper'),
  stageViewport: document.getElementById('stageViewport'),
  emptyStage: document.getElementById('emptyStage'),
  annotationCanvas: document.getElementById('annotationCanvas'),
  blackoutCurtain: document.getElementById('blackoutCurtain'),
  laserDot: document.getElementById('laserDot'),
  notesBanner: document.getElementById('notesBanner'),
  prevBtn: document.getElementById('prevBtn'),
  nextBtn: document.getElementById('nextBtn'),
  pageIndicator: document.getElementById('pageIndicator'),
  docModeBtn: document.getElementById('docModeBtn'),
  zoomOutBtn: document.getElementById('zoomOutBtn'),
  zoomInBtn: document.getElementById('zoomInBtn'),
  zoomLabel: document.getElementById('zoomLabel'),
  toast: document.getElementById('toast'),
};

// Dedicated inner container so blackoutCurtain and laserDot remain intact
const stageContent = document.createElement('div');
stageContent.id = 'stageContent';
stageContent.style.width = '100%';
stageContent.style.height = '100%';
stageContent.style.display = 'none';
stageContent.style.alignItems = 'center';
stageContent.style.justifyContent = 'center';
els.stageViewport.insertBefore(stageContent, els.blackoutCurtain);

let ws = null;
let roomCode =
  new URLSearchParams(window.location.search).get('room') ||
  sessionStorage.getItem('remoteppt_host_room') ||
  '';
let controllerUrl = '';
let selectedNetworkIp = '';
let currentSession = null;
let pdfDoc = null;
let pdfRenderTask = null;
let pdfLoadedId = null;
let docsLoadedId = null;
let docsPageHeight = 500;

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    els.toast.classList.add('hidden');
  }, 2600);
}

function sendWs(payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function connectWebSocket() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${protocol}//${window.location.host}/ws`);

  ws.addEventListener('open', () => {
    sendWs({
      type: 'host:register',
      roomCode: roomCode || undefined,
    });
  });

  ws.addEventListener('message', async (event) => {
    const msg = JSON.parse(event.data);

    if (msg.type === 'host:init') {
      currentSession = msg.session;
      roomCode = currentSession.roomCode;
      sessionStorage.setItem('remoteppt_host_room', roomCode);
      els.roomBadge.textContent = `ROOM: ${roomCode}`;

      if (msg.connection) {
        applyConnectionInfo(msg.connection);
      }

      updatePresence(msg.session.controllerCount);
      await handleFileLoaded(currentSession.file);
      applyStateUI();
    } else if (msg.type === 'presence:updated') {
      updatePresence(msg.controllerCount);
    } else if (msg.type === 'file:loaded') {
      currentSession = msg.session;
      await handleFileLoaded(currentSession.file);
      applyStateUI();
    } else if (msg.type === 'state:updated') {
      if (!currentSession) return;
      const prevPage = currentSession.state.currentPage;
      const prevZoom = currentSession.state.zoom;
      const prevMode = currentSession.state.docViewMode;
      currentSession.state = msg.state;
      updatePresence(msg.controllerCount);
      applyStateUI();

      if (
        prevPage !== msg.state.currentPage ||
        prevZoom !== msg.state.zoom ||
        prevMode !== msg.state.docViewMode
      ) {
        await renderCurrentView();
      }
    } else if (msg.type === 'host:command') {
      if (msg.action === 'fullscreen') {
        toggleFullscreen();
      }
    } else if (msg.type === 'host:laser') {
      updateLaser(msg.laser);
    } else if (msg.type === 'annotations:updated') {
      if (!currentSession) return;
      if (!currentSession.state.annotations) currentSession.state.annotations = {};
      currentSession.state.annotations[msg.page] = msg.strokes || [];
      drawCurrentPageAnnotations();
    } else if (msg.type === 'annotations:point') {
      if (!currentSession) return;
      if (!currentSession.state.annotations) currentSession.state.annotations = {};
      if (!currentSession.state.annotations[msg.page]) {
        currentSession.state.annotations[msg.page] = [];
      }
      const list = currentSession.state.annotations[msg.page];
      if (!list[msg.strokeIndex]) {
        list[msg.strokeIndex] = { kind: msg.kind || 'highlight', points: [] };
      }
      list[msg.strokeIndex].points.push(msg.point);
      drawCurrentPageAnnotations();
    } else if (msg.type === 'error') {
      showToast(msg.message || 'Connection error');
    }
  });

  ws.addEventListener('close', () => {
    setTimeout(connectWebSocket, 1800);
  });
}

function applyConnectionInfo(connection) {
  if (!connection) return;
  controllerUrl = connection.controllerUrl;
  selectedNetworkIp = connection.selectedIp || connection.primaryIp || '';
  els.qrImage.src = connection.qrDataUrl;
  els.lanUrlBox.textContent = connection.shortControllerUrl || controllerUrl;
  els.lanUrlBox.title = controllerUrl;
  els.openCtrlTabBtn.href = `/controller?room=${encodeURIComponent(roomCode)}`;

  const allAddresses = (connection.lanAddresses || []).filter(
    (item) => !item.address.startsWith('169.254.')
  );
  const usableAddresses = allAddresses.filter((item) => item.usable);
  const addresses = usableAddresses.length > 0 ? usableAddresses : allAddresses;

  els.networkSelect.innerHTML = '';
  if (addresses.length === 0) {
    const opt = document.createElement('option');
    opt.value = 'localhost';
    opt.textContent = 'Localhost only (connect Wi-Fi or Hotspot)';
    els.networkSelect.appendChild(opt);
  } else {
    for (const item of addresses) {
      const opt = document.createElement('option');
      opt.value = item.address;
      opt.textContent = `${item.label || item.interface} • ${item.address}`;
      if (item.address === selectedNetworkIp) opt.selected = true;
      els.networkSelect.appendChild(opt);
    }
  }

  const activeEntry = addresses.find((a) => a.address === selectedNetworkIp);
  const hs = connection.hotspot || {};
  if (activeEntry && (activeEntry.isHotspot || activeEntry.kind === 'wifi')) {
    els.hotspotDot.className = 'dot online';
    els.hotspotStatusText.textContent = `${activeEntry.label}: ${activeEntry.address}`;
  } else if (hs.activeHotspotIp) {
    els.hotspotDot.className = 'dot online';
    els.hotspotStatusText.textContent = `Hotspot Ready (${hs.activeHotspotIp})`;
  } else if (selectedNetworkIp && selectedNetworkIp !== 'localhost') {
    els.hotspotDot.className = 'dot online';
    els.hotspotStatusText.textContent = `Network Ready: ${selectedNetworkIp}`;
  } else {
    els.hotspotDot.className = 'dot warn';
    els.hotspotStatusText.textContent = 'Offline — Connect Wi-Fi or Hotspot';
  }
}

async function refreshNetworkConnection(explicitIp = null, notify = false) {
  if (!roomCode) return;
  try {
    const ipToUse = explicitIp !== null ? explicitIp : selectedNetworkIp;
    const params = new URLSearchParams({ room: roomCode });
    if (ipToUse && ipToUse !== 'localhost') params.set('ip', ipToUse);
    const res = await fetch(`/api/network-info?${params.toString()}`);
    if (!res.ok) return;
    const data = await res.json();
    if (data.roomInfo) {
      applyConnectionInfo(data.roomInfo);
      if (notify) showToast(`Pairing URL updated (${data.roomInfo.selectedIp})`);
    }
  } catch {
    // Ignore transient network poll errors
  }
}

function updatePresence(count = 0) {
  if (count > 0) {
    els.controllerDot.className = 'dot online';
    els.controllerCountLabel.textContent =
      count === 1 ? '1 Controller Connected' : `${count} Controllers Connected`;
  } else {
    els.controllerDot.className = 'dot warn';
    els.controllerCountLabel.textContent = 'Waiting for controller';
  }
}

function updateLaser(laser) {
  if (!laser || !laser.active) {
    els.laserDot.classList.add('hidden');
    return;
  }
  els.laserDot.classList.remove('hidden', 'mode-highlight', 'mode-erase');
  if (laser.mode === 'highlight') {
    els.laserDot.classList.add('mode-highlight');
  } else if (laser.mode === 'erase') {
    els.laserDot.classList.add('mode-erase');
  }
  els.laserDot.style.left = `${(laser.x * 100).toFixed(2)}%`;
  els.laserDot.style.top = `${(laser.y * 100).toFixed(2)}%`;
}

function drawCurrentPageAnnotations() {
  if (!currentSession || !currentSession.file) {
    renderAnnotations(els.annotationCanvas, []);
    return;
  }
  const page = currentSession.state.currentPage || 1;
  const annotations = currentSession.state.annotations || {};
  renderAnnotations(els.annotationCanvas, annotations[page] || []);
}

function applyStateUI() {
  if (!currentSession) return;
  const st = currentSession.state;
  const file = currentSession.file;

  els.zoomLabel.textContent = `${Math.round((st.zoom || 1) * 100)}%`;
  els.blackoutCurtain.classList.toggle('hidden', !st.blackout);
  els.blackoutBtn.classList.toggle('btn-active', Boolean(st.blackout));

  if (!file) {
    els.activeFileBadge.classList.add('hidden');
    els.pageIndicator.textContent = 'No file loaded';
    els.prevBtn.disabled = true;
    els.nextBtn.disabled = true;
    els.docModeBtn.classList.add('hidden');
    els.notesBanner.classList.add('hidden');
    return;
  }

  els.activeFileBadge.classList.remove('hidden');
  els.activeFileBadge.textContent = `${file.filename} (${file.ext.toUpperCase()})`;

  const total = Math.max(1, st.totalPages || 1);
  const current = Math.max(1, Math.min(total, st.currentPage || 1));
  const unit = file.format === 'pptx' ? 'Slide' : 'Page';

  els.pageIndicator.textContent = `${unit} ${current} of ${total}`;
  els.prevBtn.disabled = current <= 1;
  els.nextBtn.disabled = current >= total;

  if (file.format === 'docs') {
    els.docModeBtn.classList.remove('hidden');
    els.docModeBtn.textContent =
      st.docViewMode === 'scroll' ? 'Mode: Scroll' : 'Mode: Paginated';
  } else {
    els.docModeBtn.classList.add('hidden');
  }

  // Highlight active thumbnail item
  const thumbItems = els.thumbsList.querySelectorAll('.thumb-item');
  thumbItems.forEach((btn, idx) => {
    btn.classList.toggle('active', idx + 1 === current);
    if (idx + 1 === current) {
      btn.scrollIntoView({ block: 'nearest' });
    }
  });

  // Show speaker notes for PPTX
  if (file.format === 'pptx' && file.pptxData) {
    const slide = file.pptxData.slides[current - 1];
    if (slide && slide.notes) {
      els.notesBanner.textContent = `Speaker Notes: ${slide.notes}`;
      els.notesBanner.classList.remove('hidden');
    } else {
      els.notesBanner.classList.add('hidden');
    }
  } else {
    els.notesBanner.classList.add('hidden');
  }
}

function buildThumbsList(items) {
  els.thumbsList.innerHTML = '';
  if (!items || items.length === 0) {
    els.thumbsList.innerHTML =
      '<div style="font-size:0.84rem;color:var(--text-muted);padding:6px;">No pages found.</div>';
    return;
  }

  for (const item of items) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'thumb-item';
    btn.innerHTML = `
      <span class="thumb-num">${item.number}</span>
      <span class="thumb-title">${escapeText(item.title)}</span>
    `;
    btn.addEventListener('click', () => {
      goToPage(item.number);
    });
    els.thumbsList.appendChild(btn);
  }
}

function escapeText(str) {
  const div = document.createElement('div');
  div.textContent = str || '';
  return div.innerHTML;
}

async function handleFileLoaded(file) {
  if (!file) {
    els.emptyStage.classList.remove('hidden');
    stageContent.style.display = 'none';
    stageContent.innerHTML = '';
    els.thumbsList.innerHTML =
      '<div style="font-size:0.84rem;color:var(--text-muted);padding:6px;">Open a file to browse its slides or pages here.</div>';
    return;
  }

  els.emptyStage.classList.add('hidden');
  stageContent.style.display = 'flex';

  if (file.format === 'pptx' && file.pptxData) {
    pdfDoc = null;
    pdfLoadedId = null;
    docsLoadedId = null;
    els.outlineHeading.textContent = `Slides (${file.pptxData.totalSlides})`;
    buildThumbsList(
      file.pptxData.slides.map((s) => ({
        number: s.number,
        title: s.title || `Slide ${s.number}`,
      }))
    );
    await renderCurrentView();
  } else if (file.format === 'pdf') {
    docsLoadedId = null;
    if (pdfLoadedId !== file.id) {
      pdfLoadedId = file.id;
      stageContent.innerHTML = '<div class="pill">Loading PDF document...</div>';
      const loadingTask = pdfjsLib.getDocument(file.pdfUrl);
      pdfDoc = await loadingTask.promise;
      const total = pdfDoc.numPages;

      const meta = Array.from({ length: total }, (_, idx) => ({
        number: idx + 1,
        title: `Page ${idx + 1}`,
        previewText: '',
        notes: '',
      }));

      els.outlineHeading.textContent = `PDF Pages (${total})`;
      buildThumbsList(meta);
      currentSession.state.totalPages = total;
      sendWs({
        type: 'host:state',
        totalPages: total,
        currentPage: currentSession.state.currentPage,
        slideMeta: meta,
      });

      // Extract first lines lazily for nicer thumbnails & controller preview
      extractPdfSummaries(pdfDoc, file.id, meta);
    }
    await renderCurrentView();
  } else if (file.format === 'docs' && file.docsData) {
    pdfDoc = null;
    pdfLoadedId = null;
    docsLoadedId = null; // Force clean mount & pagination measurement
    await renderCurrentView();
  }
}

async function extractPdfSummaries(doc, fileId, meta) {
  try {
    const limit = Math.min(doc.numPages, 40);
    for (let i = 1; i <= limit; i++) {
      if (pdfLoadedId !== fileId) return;
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const text = content.items
        .map((it) => it.str)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (text) {
        meta[i - 1].title = text.slice(0, 48);
        meta[i - 1].previewText = text.slice(0, 320);
      }
    }
    if (pdfLoadedId === fileId) {
      buildThumbsList(meta);
      applyStateUI();
      sendWs({ type: 'host:state', slideMeta: meta });
    }
  } catch {
    // Non-fatal if text extraction fails on scanned PDFs
  }
}

async function renderCurrentView() {
  if (!currentSession || !currentSession.file) return;
  const file = currentSession.file;
  const st = currentSession.state;
  const pageNum = Math.max(1, st.currentPage || 1);

  if (file.format === 'pptx' && file.pptxData) {
    renderPptxSlide(stageContent, file.pptxData, pageNum - 1, st.zoom || 1);
  } else if (file.format === 'pdf' && pdfDoc) {
    await renderPdfPage(pageNum, st.zoom || 1);
  } else if (file.format === 'docs' && file.docsData) {
    renderDocsPage(file, pageNum, st.zoom || 1, st.docViewMode || 'paginated');
  }
  drawCurrentPageAnnotations();
}

async function renderPdfPage(pageNum, zoom) {
  if (!pdfDoc) return;
  const clamped = Math.max(1, Math.min(pdfDoc.numPages, pageNum));
  const page = await pdfDoc.getPage(clamped);

  const availW = Math.max(280, stageContent.clientWidth - 28);
  const availH = Math.max(220, stageContent.clientHeight - 28);
  const unscaled = page.getViewport({ scale: 1 });
  const fitScale = Math.min(availW / unscaled.width, availH / unscaled.height);
  const scale = Math.max(0.3, fitScale * zoom);
  const viewport = page.getViewport({ scale });

  const dpr = window.devicePixelRatio || 1;
  let canvas = stageContent.querySelector('canvas.pdf-canvas');
  if (!canvas) {
    stageContent.innerHTML = '';
    const wrap = document.createElement('div');
    wrap.className = 'pdf-canvas-wrap';
    canvas = document.createElement('canvas');
    canvas.className = 'pdf-canvas';
    wrap.appendChild(canvas);
    stageContent.appendChild(wrap);
  }

  canvas.width = Math.floor(viewport.width * dpr);
  canvas.height = Math.floor(viewport.height * dpr);
  canvas.style.width = `${Math.floor(viewport.width)}px`;
  canvas.style.height = `${Math.floor(viewport.height)}px`;

  if (pdfRenderTask) {
    try {
      pdfRenderTask.cancel();
    } catch {
      // ignore cancel errors
    }
  }

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  pdfRenderTask = page.render({ canvasContext: ctx, viewport });
  try {
    await pdfRenderTask.promise;
  } catch (err) {
    if (err && err.name !== 'RenderingCancelledException') {
      console.error('PDF render error:', err);
    }
  }
}

function renderDocsPage(file, pageNum, zoom, viewMode) {
  let frame = stageContent.querySelector('.docs-page-frame');
  let content = stageContent.querySelector('.docs-content');

  if (!frame || !content || docsLoadedId !== file.id) {
    docsLoadedId = file.id;
    stageContent.innerHTML = `
      <div class="docs-shell">
        <div class="docs-page-frame">
          <div class="docs-content"></div>
        </div>
      </div>
    `;
    frame = stageContent.querySelector('.docs-page-frame');
    content = stageContent.querySelector('.docs-content');
    content.innerHTML = file.docsData.html;
  }

  content.style.fontSize = `${(1.03 * zoom).toFixed(2)}rem`;

  docsPageHeight = Math.max(240, frame.clientHeight - 56);
  const totalPages = Math.max(1, Math.ceil(content.scrollHeight / docsPageHeight));

  if (currentSession.state.totalPages !== totalPages) {
    currentSession.state.totalPages = totalPages;
    const meta = Array.from({ length: totalPages }, (_, idx) => ({
      number: idx + 1,
      title: `Page ${idx + 1}`,
      previewText: '',
      notes: '',
    }));
    els.outlineHeading.textContent = `Document Pages (${totalPages})`;
    buildThumbsList(meta);
    sendWs({
      type: 'host:state',
      totalPages,
      currentPage: Math.min(pageNum, totalPages),
      slideMeta: meta,
    });
  }

  const clampedPage = Math.max(1, Math.min(totalPages, pageNum));
  const offset = (clampedPage - 1) * docsPageHeight;

  if (viewMode === 'scroll') {
    frame.classList.add('scroll-mode');
    content.style.transform = 'none';
    frame.scrollTo({ top: offset, behavior: 'smooth' });
  } else {
    frame.classList.remove('scroll-mode');
    content.style.transform = `translateY(-${offset}px)`;
  }

  applyStateUI();
}

function goToPage(page) {
  if (!currentSession || !currentSession.file) return;
  const maxPage = Math.max(1, currentSession.state.totalPages || 1);
  const clamped = Math.max(1, Math.min(maxPage, page));
  sendWs({ type: 'host:state', currentPage: clamped });
}

async function uploadSelectedFile(file) {
  if (!file || !roomCode) return;
  const formData = new FormData();
  formData.append('file', file);

  showToast(`Opening ${file.name}...`);
  try {
    const res = await fetch(`/api/sessions/${encodeURIComponent(roomCode)}/upload`, {
      method: 'POST',
      body: formData,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Failed to open file');
    }
    showToast(`Loaded ${file.name}`);
  } catch (err) {
    showToast(err.message || 'Could not open file');
  }
}

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    els.stageWrapper.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
}

// ---------- Event Listeners ----------

els.openFileBtn.addEventListener('click', () => els.fileInput.click());
els.emptyUploadBtn.addEventListener('click', () => els.fileInput.click());

els.fileInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) uploadSelectedFile(file);
  e.target.value = '';
});

els.toggleSidebarBtn.addEventListener('click', () => {
  els.hostBody.classList.toggle('sidebar-collapsed');
  setTimeout(renderCurrentView, 220);
});

els.copyUrlBtn.addEventListener('click', async () => {
  if (!controllerUrl) return;
  try {
    await navigator.clipboard.writeText(controllerUrl);
    showToast('Controller URL copied!');
  } catch {
    showToast(controllerUrl);
  }
});

els.networkSelect.addEventListener('change', () => {
  selectedNetworkIp = els.networkSelect.value;
  refreshNetworkConnection(selectedNetworkIp, true);
});

els.refreshNetBtn.addEventListener('click', () => {
  refreshNetworkConnection('', true);
});

setInterval(() => {
  if (roomCode) refreshNetworkConnection(selectedNetworkIp, false);
}, 7000);

els.prevBtn.addEventListener('click', () => {
  if (!currentSession) return;
  goToPage(currentSession.state.currentPage - 1);
});

els.nextBtn.addEventListener('click', () => {
  if (!currentSession) return;
  goToPage(currentSession.state.currentPage + 1);
});

els.zoomInBtn.addEventListener('click', () => {
  if (!currentSession) return;
  sendWs({ type: 'host:state', zoom: (currentSession.state.zoom || 1) + 0.15 });
});

els.zoomOutBtn.addEventListener('click', () => {
  if (!currentSession) return;
  sendWs({ type: 'host:state', zoom: (currentSession.state.zoom || 1) - 0.15 });
});

els.blackoutBtn.addEventListener('click', () => {
  if (!currentSession) return;
  sendWs({ type: 'host:state', blackout: !currentSession.state.blackout });
});

els.fullscreenBtn.addEventListener('click', toggleFullscreen);

els.docModeBtn.addEventListener('click', () => {
  if (!currentSession) return;
  const nextMode = currentSession.state.docViewMode === 'scroll' ? 'paginated' : 'scroll';
  sendWs({ type: 'host:state', docViewMode: nextMode });
});

// Drag & Drop Upload
els.stageViewport.addEventListener('dragover', (e) => {
  e.preventDefault();
  els.stageViewport.classList.add('drag-over');
});

els.stageViewport.addEventListener('dragleave', () => {
  els.stageViewport.classList.remove('drag-over');
});

els.stageViewport.addEventListener('drop', (e) => {
  e.preventDefault();
  els.stageViewport.classList.remove('drag-over');
  const file = e.dataTransfer?.files?.[0];
  if (file) uploadSelectedFile(file);
});

// Keyboard shortcuts on Host
window.addEventListener('keydown', (e) => {
  if (!currentSession || !currentSession.file) return;
  if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;

  if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
    e.preventDefault();
    goToPage(currentSession.state.currentPage + 1);
  } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
    e.preventDefault();
    goToPage(currentSession.state.currentPage - 1);
  } else if (e.key === 'b' || e.key === 'B') {
    sendWs({ type: 'host:state', blackout: !currentSession.state.blackout });
  } else if (e.key === 'f' || e.key === 'F') {
    toggleFullscreen();
  }
});

window.addEventListener('resize', () => {
  clearTimeout(window._resizeRenderTimer);
  window._resizeRenderTimer = setTimeout(renderCurrentView, 140);
});

connectWebSocket();
