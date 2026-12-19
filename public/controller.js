import { renderAnnotations } from '/annotationCanvas.js';

const els = {
  ctrlRoomSubtitle: document.getElementById('ctrlRoomSubtitle'),
  connDot: document.getElementById('connDot'),
  connLabel: document.getElementById('connLabel'),
  switchRoomBtn: document.getElementById('switchRoomBtn'),
  joinView: document.getElementById('joinView'),
  discoveredSessions: document.getElementById('discoveredSessions'),
  manualJoinForm: document.getElementById('manualJoinForm'),
  manualRoomInput: document.getElementById('manualRoomInput'),
  remoteView: document.getElementById('remoteView'),
  fileNameLabel: document.getElementById('fileNameLabel'),
  ctrlPageCount: document.getElementById('ctrlPageCount'),
  formatChip: document.getElementById('formatChip'),
  progressFill: document.getElementById('progressFill'),
  slideSummaryText: document.getElementById('slideSummaryText'),
  ctrlNotesWrap: document.getElementById('ctrlNotesWrap'),
  ctrlNotesBox: document.getElementById('ctrlNotesBox'),
  ctrlPrevBtn: document.getElementById('ctrlPrevBtn'),
  ctrlNextBtn: document.getElementById('ctrlNextBtn'),
  ctrlFirstBtn: document.getElementById('ctrlFirstBtn'),
  ctrlLastBtn: document.getElementById('ctrlLastBtn'),
  ctrlJumpToggleBtn: document.getElementById('ctrlJumpToggleBtn'),
  ctrlBlackoutBtn: document.getElementById('ctrlBlackoutBtn'),
  ctrlZoomOutBtn: document.getElementById('ctrlZoomOutBtn'),
  ctrlZoomInBtn: document.getElementById('ctrlZoomInBtn'),
  ctrlFullscreenBtn: document.getElementById('ctrlFullscreenBtn'),
  ctrlDocModeBtn: document.getElementById('ctrlDocModeBtn'),
  jumpPanel: document.getElementById('jumpPanel'),
  jumpGrid: document.getElementById('jumpGrid'),
  padModeLabel: document.getElementById('padModeLabel'),
  modePointBtn: document.getElementById('modePointBtn'),
  modeHighlightBtn: document.getElementById('modeHighlightBtn'),
  modeEraseBtn: document.getElementById('modeEraseBtn'),
  clearHighlightsBtn: document.getElementById('clearHighlightsBtn'),
  laserPad: document.getElementById('laserPad'),
  laserPadCanvas: document.getElementById('laserPadCanvas'),
  laserPadHint: document.getElementById('laserPadHint'),
  toast: document.getElementById('toast'),
};

let ws = null;
let roomCode = (new URLSearchParams(window.location.search).get('room') || '').trim().toUpperCase();
let sessionData = null;
let discoveryTimer = null;
let shouldReconnect = true;
let manualSwitch = false;

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    els.toast.classList.add('hidden');
  }, 2400);
}

function haptic() {
  if (navigator.vibrate) {
    try {
      navigator.vibrate(14);
    } catch {
      // ignore
    }
  }
}

function sendCommand(action, extra = {}) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  haptic();
  ws.send(JSON.stringify({ type: 'control:command', action, ...extra }));
}

function showJoinView() {
  els.joinView.classList.remove('hidden');
  els.remoteView.classList.add('hidden');
  els.switchRoomBtn.classList.add('hidden');
  els.connDot.className = 'dot';
  els.connLabel.textContent = 'Not connected';
  els.ctrlRoomSubtitle.textContent = 'Same-network presentation remote';
  refreshDiscoveredSessions();
  if (!discoveryTimer) {
    discoveryTimer = setInterval(refreshDiscoveredSessions, 3500);
  }
}

function showRemoteView() {
  els.joinView.classList.add('hidden');
  els.remoteView.classList.remove('hidden');
  els.switchRoomBtn.classList.remove('hidden');
  if (discoveryTimer) {
    clearInterval(discoveryTimer);
    discoveryTimer = null;
  }
}

async function refreshDiscoveredSessions() {
  try {
    const res = await fetch('/api/sessions');
    const data = await res.json();
    const sessions = data.sessions || [];
    if (sessions.length === 0) {
      els.discoveredSessions.innerHTML =
        '<div style="font-size:0.85rem;color:var(--text-muted);padding:6px 0;">No active Host rooms found yet on this network.</div>';
      return;
    }

    if (sessions.length === 1 && !roomCode && !manualSwitch) {
      connectToRoom(sessions[0].roomCode);
      return;
    }

    els.discoveredSessions.innerHTML = sessions
      .map((s) => {
        const fileText = s.filename
          ? `${s.filename} • ${s.currentPage}/${s.totalPages || 1}`
          : 'No file opened yet';
        return `
          <div class="session-mini-item">
            <div style="min-width:0;">
              <div style="font-weight:700;font-size:0.92rem;">Room ${s.roomCode}</div>
              <div style="font-size:0.78rem;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${fileText}</div>
            </div>
            <button type="button" class="btn btn-primary" data-join-room="${s.roomCode}" style="padding:8px 14px;">
              Connect
            </button>
          </div>
        `;
      })
      .join('');

    els.discoveredSessions.querySelectorAll('[data-join-room]').forEach((btn) => {
      btn.addEventListener('click', () => {
        connectToRoom(btn.getAttribute('data-join-room'));
      });
    });
  } catch {
    // Ignore transient polling failures
  }
}

function connectToRoom(code) {
  roomCode = String(code || '').trim().toUpperCase();
  if (!roomCode) return;

  const url = new URL(window.location.href);
  url.searchParams.set('room', roomCode);
  window.history.replaceState({}, '', url);

  if (ws) {
    shouldReconnect = false;
    ws.close();
  }

  shouldReconnect = true;
  openWebSocket();
}

function openWebSocket() {
  if (!roomCode) {
    showJoinView();
    return;
  }

  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${protocol}//${window.location.host}/ws`);

  ws.addEventListener('open', () => {
    ws.send(JSON.stringify({ type: 'controller:register', roomCode }));
  });

  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);

    if (msg.type === 'controller:init') {
      sessionData = msg.session;
      showRemoteView();
      renderControllerState();
    } else if (msg.type === 'file:loaded') {
      sessionData = msg.session;
      renderControllerState();
    } else if (msg.type === 'state:updated') {
      if (!sessionData) return;
      sessionData.state = msg.state;
      sessionData.hasHost = msg.hasHost;
      sessionData.controllerCount = msg.controllerCount;
      renderControllerState();
    } else if (msg.type === 'presence:updated') {
      if (!sessionData) return;
      sessionData.hasHost = msg.hasHost;
      sessionData.controllerCount = msg.controllerCount;
      renderConnectionStatus();
    } else if (msg.type === 'annotations:updated') {
      if (!sessionData) return;
      if (!sessionData.state.annotations) sessionData.state.annotations = {};
      sessionData.state.annotations[msg.page] = msg.strokes || [];
      drawPadAnnotations();
    } else if (msg.type === 'annotations:point') {
      if (!sessionData) return;
      if (!sessionData.state.annotations) sessionData.state.annotations = {};
      if (!sessionData.state.annotations[msg.page]) {
        sessionData.state.annotations[msg.page] = [];
      }
      const list = sessionData.state.annotations[msg.page];
      if (!list[msg.strokeIndex]) {
        list[msg.strokeIndex] = { kind: msg.kind || 'highlight', points: [] };
      }
      list[msg.strokeIndex].points.push(msg.point);
      drawPadAnnotations();
    } else if (msg.type === 'error') {
      showToast(msg.message || 'Could not join room');
      if (msg.code === 'ROOM_NOT_FOUND') {
        shouldReconnect = false;
        roomCode = '';
        showJoinView();
      }
    }
  });

  ws.addEventListener('close', () => {
    els.connDot.className = 'dot warn';
    els.connLabel.textContent = 'Reconnecting...';
    if (shouldReconnect && roomCode) {
      setTimeout(openWebSocket, 1800);
    }
  });
}

function renderConnectionStatus() {
  if (!sessionData) return;
  els.ctrlRoomSubtitle.textContent = `Room ${sessionData.roomCode}`;
  if (sessionData.hasHost) {
    els.connDot.className = 'dot online';
    els.connLabel.textContent = 'Host Online';
  } else {
    els.connDot.className = 'dot warn';
    els.connLabel.textContent = 'Waiting for Host';
  }
}

function renderControllerState() {
  if (!sessionData) return;
  renderConnectionStatus();

  const file = sessionData.file;
  const st = sessionData.state;

  const hasFile = Boolean(file);
  const total = hasFile ? Math.max(1, st.totalPages || 1) : 0;
  const current = hasFile ? Math.max(1, Math.min(total, st.currentPage || 1)) : 0;

  els.ctrlPrevBtn.disabled = !hasFile || current <= 1;
  els.ctrlNextBtn.disabled = !hasFile || current >= total;
  els.ctrlFirstBtn.disabled = !hasFile || current <= 1;
  els.ctrlLastBtn.disabled = !hasFile || current >= total;
  els.ctrlJumpToggleBtn.disabled = !hasFile;
  els.ctrlBlackoutBtn.disabled = !hasFile;
  els.ctrlZoomOutBtn.disabled = !hasFile;
  els.ctrlZoomInBtn.disabled = !hasFile;
  els.ctrlFullscreenBtn.disabled = !hasFile;
  els.ctrlBlackoutBtn.classList.toggle('btn-active', Boolean(st.blackout));

  if (!hasFile) {
    els.fileNameLabel.textContent = 'Waiting for Host to open a file...';
    els.ctrlPageCount.textContent = 'No File Loaded';
    els.formatChip.classList.add('hidden');
    els.progressFill.style.width = '0%';
    els.slideSummaryText.textContent = 'Upload a .pptx, .pdf, or .docs file on the Host screen.';
    els.ctrlNotesWrap.classList.add('hidden');
    els.ctrlDocModeBtn.classList.add('hidden');
    els.jumpPanel.classList.add('hidden');
    return;
  }

  const unit = file.format === 'pptx' ? 'Slide' : 'Page';
  els.fileNameLabel.textContent = file.filename;
  els.ctrlPageCount.textContent = `${unit} ${current} / ${total}`;
  els.formatChip.textContent = file.ext.replace('.', '').toUpperCase();
  els.formatChip.classList.remove('hidden');
  els.progressFill.style.width = `${Math.round((current / total) * 100)}%`;

  if (file.format === 'docs') {
    els.ctrlDocModeBtn.classList.remove('hidden');
    els.ctrlDocModeBtn.textContent =
      st.docViewMode === 'scroll' ? 'Paginated Mode' : 'Scroll Mode';
  } else {
    els.ctrlDocModeBtn.classList.add('hidden');
  }

  const meta = (file.slideMeta || [])[current - 1];
  if (meta && meta.title) {
    els.slideSummaryText.textContent = meta.title;
  } else {
    els.slideSummaryText.textContent =
      file.wordCount ? `Document • ~${file.wordCount} words` : `${file.filename}`;
  }

  if (meta && meta.notes) {
    els.ctrlNotesBox.textContent = meta.notes;
    els.ctrlNotesWrap.classList.remove('hidden');
  } else {
    els.ctrlNotesWrap.classList.add('hidden');
  }

  renderJumpGrid(total, current);
  drawPadAnnotations();
}

function drawPadAnnotations() {
  if (!sessionData || !sessionData.file) {
    renderAnnotations(els.laserPadCanvas, [], { minHighlightWidth: 8, minEraseWidth: 12 });
    return;
  }
  const page = sessionData.state.currentPage || 1;
  const annotations = sessionData.state.annotations || {};
  renderAnnotations(els.laserPadCanvas, annotations[page] || [], {
    minHighlightWidth: 8,
    minEraseWidth: 12,
  });
}

function renderJumpGrid(total, current) {
  els.jumpGrid.innerHTML = '';
  for (let i = 1; i <= total; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `jump-btn${i === current ? ' active' : ''}`;
    btn.textContent = String(i);
    btn.addEventListener('click', () => {
      sendCommand('goto', { page: i });
    });
    els.jumpGrid.appendChild(btn);
  }
}

// ---------- Event Listeners ----------

els.manualJoinForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const code = els.manualRoomInput.value.trim().toUpperCase();
  if (!code) {
    showToast('Please enter a Room Code');
    return;
  }
  connectToRoom(code);
});

els.switchRoomBtn.addEventListener('click', () => {
  manualSwitch = true;
  shouldReconnect = false;
  if (ws) ws.close();
  roomCode = '';
  sessionData = null;
  const url = new URL(window.location.href);
  url.searchParams.delete('room');
  window.history.replaceState({}, '', url);
  showJoinView();
});

els.ctrlPrevBtn.addEventListener('click', () => sendCommand('prev'));
els.ctrlNextBtn.addEventListener('click', () => sendCommand('next'));
els.ctrlFirstBtn.addEventListener('click', () => sendCommand('first'));
els.ctrlLastBtn.addEventListener('click', () => sendCommand('last'));
els.ctrlBlackoutBtn.addEventListener('click', () => sendCommand('blackout'));
els.ctrlZoomInBtn.addEventListener('click', () => sendCommand('zoom-in'));
els.ctrlZoomOutBtn.addEventListener('click', () => sendCommand('zoom-out'));
els.ctrlFullscreenBtn.addEventListener('click', () => sendCommand('fullscreen'));
els.ctrlDocModeBtn.addEventListener('click', () => {
  if (!sessionData) return;
  const nextMode = sessionData.state.docViewMode === 'scroll' ? 'paginated' : 'scroll';
  sendCommand('doc-mode', { mode: nextMode });
});

els.ctrlJumpToggleBtn.addEventListener('click', () => {
  els.jumpPanel.classList.toggle('hidden');
});

// Touch / Pointer Laser & Edit Pad (Point, Highlight, Erase)
let padMode = 'point'; // 'point' | 'highlight' | 'erase'
let padPointerActive = false;
let lastPadSent = 0;

function setPadMode(mode) {
  padMode = mode;
  els.modePointBtn.classList.toggle('active', mode === 'point');
  els.modeHighlightBtn.classList.toggle('active-highlight', mode === 'highlight');
  els.modeEraseBtn.classList.toggle('active-erase', mode === 'erase');

  if (mode === 'highlight') {
    els.padModeLabel.textContent = 'Mode: Highlight';
    els.laserPadHint.textContent = 'Drag here to draw highlights on Host screen';
  } else if (mode === 'erase') {
    els.padModeLabel.textContent = 'Mode: Erase';
    els.laserPadHint.textContent = 'Drag over highlights here to erase them';
  } else {
    els.padModeLabel.textContent = 'Mode: Point';
    els.laserPadHint.textContent = 'Hold & drag finger here to point on Host screen';
  }
}

els.modePointBtn.addEventListener('click', () => setPadMode('point'));
els.modeHighlightBtn.addEventListener('click', () => setPadMode('highlight'));
els.modeEraseBtn.addEventListener('click', () => setPadMode('erase'));
els.clearHighlightsBtn.addEventListener('click', () => sendCommand('annotate-clear'));

function getNormalizedPadCoords(e) {
  const rect = els.laserPad.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
    y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
  };
}

function sendPadPointer(phase, e) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  const now = Date.now();
  const minInterval = padMode === 'point' ? 30 : 16;
  if (phase === 'move' && now - lastPadSent < minInterval) return;
  lastPadSent = now;

  const { x, y } = getNormalizedPadCoords(e);

  if (padMode === 'point') {
    ws.send(
      JSON.stringify({
        type: 'control:command',
        action: 'laser',
        active: phase !== 'end',
        mode: 'point',
        x,
        y,
      })
    );
    return;
  }

  if (phase === 'start') {
    ws.send(
      JSON.stringify({
        type: 'control:command',
        action: 'annotate-start',
        mode: padMode,
        x,
        y,
      })
    );
  } else if (phase === 'move') {
    ws.send(
      JSON.stringify({
        type: 'control:command',
        action: 'annotate-move',
        x,
        y,
      })
    );
  } else {
    ws.send(JSON.stringify({ type: 'control:command', action: 'annotate-end' }));
  }
}

els.laserPad.addEventListener('pointerdown', (e) => {
  padPointerActive = true;
  els.laserPad.setPointerCapture?.(e.pointerId);
  sendPadPointer('start', e);
});

els.laserPad.addEventListener('pointermove', (e) => {
  if (!padPointerActive) return;
  sendPadPointer('move', e);
});

function stopPadPointer(e) {
  if (!padPointerActive) return;
  padPointerActive = false;
  sendPadPointer('end', e);
}

els.laserPad.addEventListener('pointerup', stopPadPointer);
els.laserPad.addEventListener('pointercancel', stopPadPointer);

window.addEventListener('resize', drawPadAnnotations);

// Keyboard arrows when Controller is used on a laptop
window.addEventListener('keydown', (e) => {
  if (!sessionData || !sessionData.file) return;
  if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;

  if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
    e.preventDefault();
    sendCommand('next');
  } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
    e.preventDefault();
    sendCommand('prev');
  }
});

if (roomCode) {
  openWebSocket();
} else {
  showJoinView();
}
