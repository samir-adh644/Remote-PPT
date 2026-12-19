const crypto = require('crypto');
const { generateRoomCode } = require('./utils/network');

class SessionStore {
  constructor() {
    this.sessions = new Map();
    this.files = new Map();
  }

  createSession(preferredCode = null) {
    let code = preferredCode ? String(preferredCode).toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
    if (code && this.sessions.has(code)) {
      return this.sessions.get(code);
    }
    if (!code || code.length < 4) {
      do {
        code = generateRoomCode();
      } while (this.sessions.has(code));
    }

    const session = {
      roomCode: code,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      hostWs: null,
      controllers: new Set(),
      file: null,
      state: {
        currentPage: 1,
        totalPages: 0,
        zoom: 1,
        blackout: false,
        docViewMode: 'paginated',
        laser: { active: false, x: 0.5, y: 0.5, mode: 'point' },
        annotations: {},
      },
    };

    this.sessions.set(code, session);
    return session;
  }

  getSession(roomCode) {
    if (!roomCode) return null;
    return this.sessions.get(String(roomCode).toUpperCase()) || null;
  }

  listPublicSessions() {
    const list = [];
    for (const session of this.sessions.values()) {
      // Only advertise sessions that currently have a Host connected or an active file
      if (!session.hostWs && !session.file) continue;
      list.push({
        roomCode: session.roomCode,
        hasHost: Boolean(session.hostWs),
        controllerCount: session.controllers.size,
        filename: session.file ? session.file.filename : null,
        format: session.file ? session.file.format : null,
        currentPage: session.state.currentPage,
        totalPages: session.state.totalPages,
        updatedAt: session.updatedAt,
      });
    }
    list.sort((a, b) => b.updatedAt - a.updatedAt);
    return list;
  }

  storeFile(roomCode, filePayload) {
    const session = this.getSession(roomCode);
    if (!session) return null;

    // Clean up previous file buffer if present
    if (session.file && session.file.id) {
      this.files.delete(session.file.id);
    }

    const fileId = crypto.randomUUID();
    if (filePayload.pdfBuffer) {
      this.files.set(fileId, {
        buffer: filePayload.pdfBuffer,
        mimeType: 'application/pdf',
        filename: filePayload.filename,
      });
    }

    const slideMeta =
      filePayload.format === 'pptx' && filePayload.pptxData
        ? filePayload.pptxData.slides.map((s) => ({
            number: s.number,
            title: s.title,
            previewText: s.previewText,
            notes: s.notes,
          }))
        : [];

    session.file = {
      id: fileId,
      filename: filePayload.filename,
      ext: filePayload.ext,
      format: filePayload.format,
      size: filePayload.size,
      pdfUrl: filePayload.format === 'pdf' ? `/api/files/${fileId}` : null,
      pptxData: filePayload.pptxData || null,
      docsData: filePayload.docsData || null,
      slideMeta,
    };

    session.state.currentPage = 1;
    session.state.totalPages =
      filePayload.format === 'pptx' && filePayload.pptxData
        ? filePayload.pptxData.totalSlides
        : 1;
    session.state.blackout = false;
    session.state.zoom = 1;
    session.state.laser = { active: false, x: 0.5, y: 0.5, mode: 'point' };
    session.state.annotations = {};
    session.updatedAt = Date.now();

    return session;
  }

  getStoredFile(fileId) {
    return this.files.get(fileId) || null;
  }

  /**
   * Public summary sent to Controllers (omits heavy slide XML/HTML payloads, keeps metadata & notes).
   */
  serializeControllerSnapshot(session) {
    return {
      roomCode: session.roomCode,
      hasHost: Boolean(session.hostWs),
      controllerCount: session.controllers.size,
      file: session.file
        ? {
            id: session.file.id,
            filename: session.file.filename,
            ext: session.file.ext,
            format: session.file.format,
            size: session.file.size,
            slideMeta: session.file.slideMeta,
            wordCount: session.file.docsData ? session.file.docsData.wordCount : null,
          }
        : null,
      state: { ...session.state },
    };
  }

  /**
   * Full snapshot sent to the Host (includes PPTX slides / DOCS HTML / PDF URL).
   */
  serializeHostSnapshot(session) {
    return {
      roomCode: session.roomCode,
      hasHost: Boolean(session.hostWs),
      controllerCount: session.controllers.size,
      file: session.file
        ? {
            id: session.file.id,
            filename: session.file.filename,
            ext: session.file.ext,
            format: session.file.format,
            size: session.file.size,
            pdfUrl: session.file.pdfUrl,
            pptxData: session.file.pptxData,
            docsData: session.file.docsData,
          }
        : null,
      state: { ...session.state },
    };
  }
}

module.exports = {
  SessionStore,
};
