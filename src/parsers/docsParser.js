const mammoth = require('mammoth');
const JSZip = require('jszip');

/**
 * Escape HTML special characters for safe rendering of plain-text fallbacks.
 */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Extract readable text runs from legacy binary .doc or plain text .docs buffers.
 */
function extractLegacyOrText(buffer) {
  const isOle2 =
    buffer.length >= 4 &&
    buffer[0] === 0xd0 &&
    buffer[1] === 0xcf &&
    buffer[2] === 0x11 &&
    buffer[3] === 0xe0;

  if (!isOle2) {
    const text = buffer.toString('utf8').replace(/\r\n/g, '\n').trim();
    const paragraphs = text
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
    return paragraphs.length > 0 ? paragraphs : ['(Empty document)'];
  }

  // Extract printable ASCII and UTF-16LE sequences from legacy Word .doc binary
  const rawAscii = buffer.toString('latin1');
  const utf16Chunks = [];
  let current = '';
  for (let i = 0; i + 1 < buffer.length; i += 2) {
    const code = buffer.readUInt16LE(i);
    if (
      (code >= 0x20 && code <= 0x7e) ||
      code === 0x0a ||
      code === 0x0d ||
      code === 0x09
    ) {
      current += String.fromCharCode(code);
    } else {
      if (current.trim().length >= 20) {
        utf16Chunks.push(current.trim());
      }
      current = '';
    }
  }
  if (current.trim().length >= 20) {
    utf16Chunks.push(current.trim());
  }

  const asciiChunks = (rawAscii.match(/[ -~\r\n\t]{25,}/g) || [])
    .map((s) => s.trim())
    .filter((s) => !s.includes('Microsoft Word') && !s.includes('Root Entry'));

  const chosen = utf16Chunks.length >= asciiChunks.length ? utf16Chunks : asciiChunks;
  const cleaned = chosen
    .join('\n')
    .replace(/\r/g, '\n')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line.length >= 3);

  return cleaned.length > 0
    ? cleaned
    : ['Legacy binary .doc preview: limited text could be extracted. Please save as .docx for full formatting.'];
}

/**
 * Parse a .docx, .docs, or .doc buffer into HTML + metadata for the Host & Controller.
 */
async function parseDocument(buffer, filename = 'document.docx') {
  const isZip = buffer.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b;

  if (isZip) {
    try {
      // Validate it is an OOXML word document before running mammoth
      const zip = await JSZip.loadAsync(buffer);
      if (zip.file('word/document.xml')) {
        const result = await mammoth.convertToHtml(
          { buffer },
          {
            convertImage: mammoth.images.imgElement(async (image) => {
              const base64 = await image.read('base64');
              return {
                src: `data:${image.contentType};base64,${base64}`,
              };
            }),
          }
        );

        const rawTextResult = await mammoth.extractRawText({ buffer });
        const rawText = (rawTextResult.value || '').trim();
        const wordCount = rawText ? rawText.split(/\s+/).length : 0;

        return {
          format: 'docs',
          filename,
          html: result.value || '<p><em>Empty document</em></p>',
          plainText: rawText,
          wordCount,
          warnings: (result.messages || []).map((m) => m.message),
        };
      }
    } catch (err) {
      // Fall through to legacy/text fallback if zip parsing fails
    }
  }

  const paragraphs = extractLegacyOrText(buffer);
  const html = paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('\n');
  const plainText = paragraphs.join('\n\n');
  const wordCount = plainText ? plainText.split(/\s+/).length : 0;

  return {
    format: 'docs',
    filename,
    html,
    plainText,
    wordCount,
    warnings: [],
  };
}

module.exports = {
  parseDocument,
};
