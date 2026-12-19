function applyBackground(el, bg) {
  if (!bg || bg.type === 'none') {
    el.style.background = '#ffffff';
    return;
  }
  if (bg.type === 'solid' && bg.color) {
    el.style.background = bg.color;
  } else if (bg.type === 'gradient' && bg.css) {
    el.style.background = bg.css;
  } else if (bg.type === 'image' && bg.src) {
    el.style.backgroundImage = `url("${bg.src}")`;
    el.style.backgroundSize = 'cover';
    el.style.backgroundPosition = 'center';
  }
}

function buildTextBodyElement(textBody) {
  const wrap = document.createElement('div');
  wrap.style.position = 'relative';
  wrap.style.width = '100%';
  wrap.style.height = '100%';
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.justifyContent = textBody.vAlign || 'flex-start';
  const pad = textBody.padding || { left: 8, right: 8, top: 4, bottom: 4 };
  wrap.style.padding = `${pad.top}px ${pad.right}px ${pad.bottom}px ${pad.left}px`;
  wrap.style.overflow = 'hidden';
  wrap.style.wordBreak = 'break-word';

  for (const para of textBody.paragraphs || []) {
    const pEl = document.createElement('div');
    pEl.style.textAlign = para.align || 'left';
    pEl.style.lineHeight = '1.24';
    pEl.style.marginBottom = '0.28em';
    if (para.level > 0) {
      pEl.style.paddingLeft = `${para.level * 18}px`;
    }

    if (para.bullet && para.runs && para.runs.length > 0) {
      const bulletSpan = document.createElement('span');
      const firstStyle = para.runs[0].style || {};
      bulletSpan.textContent = `${para.bullet} `;
      bulletSpan.style.fontSize = `${firstStyle.fontSize || 18}pt`;
      bulletSpan.style.color = firstStyle.color || '#1E293B';
      bulletSpan.style.marginRight = '4px';
      pEl.appendChild(bulletSpan);
    }

    if (!para.runs || para.runs.length === 0) {
      pEl.innerHTML = '&nbsp;';
    } else {
      for (const run of para.runs) {
        if (run.text === '\n') {
          pEl.appendChild(document.createElement('br'));
          continue;
        }
        const span = document.createElement('span');
        span.textContent = run.text;
        const s = run.style || {};
        if (s.fontSize) span.style.fontSize = `${s.fontSize}pt`;
        if (s.bold) span.style.fontWeight = '700';
        if (s.italic) span.style.fontStyle = 'italic';
        if (s.underline || s.strike) {
          span.style.textDecoration = `${s.underline ? 'underline ' : ''}${s.strike ? 'line-through' : ''}`.trim();
        }
        if (s.color) span.style.color = s.color;
        if (s.fontFamily) span.style.fontFamily = `"${s.fontFamily}", "Plus Jakarta Sans", sans-serif`;
        pEl.appendChild(span);
      }
    }

    wrap.appendChild(pEl);
  }

  return wrap;
}

function renderSvgPolygonShape(el, fill, stroke) {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.style.position = 'absolute';
  svg.style.inset = '0';
  svg.style.width = '100%';
  svg.style.height = '100%';
  svg.style.pointerEvents = 'none';

  let shapeNode;
  const g = el.geometry;
  if (g === 'triangle') {
    shapeNode = document.createElementNS(svgNS, 'polygon');
    shapeNode.setAttribute('points', '50,2 98,98 2,98');
  } else if (g === 'rightArrow') {
    shapeNode = document.createElementNS(svgNS, 'polygon');
    shapeNode.setAttribute('points', '2,28 62,28 62,6 98,50 62,94 62,72 2,72');
  } else if (g === 'leftArrow') {
    shapeNode = document.createElementNS(svgNS, 'polygon');
    shapeNode.setAttribute('points', '98,28 38,28 38,6 2,50 38,94 38,72 98,72');
  } else if (g === 'diamond') {
    shapeNode = document.createElementNS(svgNS, 'polygon');
    shapeNode.setAttribute('points', '50,2 98,50 50,98 2,50');
  } else if (g === 'line') {
    shapeNode = document.createElementNS(svgNS, 'line');
    shapeNode.setAttribute('x1', '0');
    shapeNode.setAttribute('y1', '50');
    shapeNode.setAttribute('x2', '100');
    shapeNode.setAttribute('y2', '50');
  }

  if (!shapeNode) return null;

  if (fill && fill.type === 'solid') {
    shapeNode.setAttribute('fill', fill.color);
  } else {
    shapeNode.setAttribute('fill', 'none');
  }

  if (stroke) {
    shapeNode.setAttribute('stroke', stroke.color);
    shapeNode.setAttribute('stroke-width', String(Math.max(1.5, stroke.width * 1.4)));
    shapeNode.setAttribute('vector-effect', 'non-scaling-stroke');
  } else {
    shapeNode.setAttribute('stroke', 'none');
  }

  svg.appendChild(shapeNode);
  return svg;
}

export function renderPptxSlide(container, pptxData, slideIndex, zoom = 1) {
  container.innerHTML = '';
  const slide = pptxData.slides[slideIndex];
  if (!slide) return;

  const baseW = pptxData.width || 960;
  const baseH = pptxData.height || 540;

  const availW = Math.max(260, container.clientWidth - 36);
  const availH = Math.max(200, container.clientHeight - 36);
  const fitScale = Math.min(availW / baseW, availH / baseH);
  const scale = Math.max(0.25, fitScale * zoom);

  const frame = document.createElement('div');
  frame.className = 'pptx-frame';
  frame.style.width = `${Math.round(baseW * scale)}px`;
  frame.style.height = `${Math.round(baseH * scale)}px`;

  const canvas = document.createElement('div');
  canvas.className = 'pptx-canvas';
  canvas.style.width = `${baseW}px`;
  canvas.style.height = `${baseH}px`;
  canvas.style.transform = `scale(${scale})`;

  applyBackground(canvas, slide.background);

  for (const el of slide.elements || []) {
    const box = document.createElement('div');
    box.style.position = 'absolute';
    box.style.left = `${el.x}px`;
    box.style.top = `${el.y}px`;
    box.style.width = `${Math.max(1, el.w)}px`;
    box.style.height = `${Math.max(1, el.h)}px`;

    const transforms = [];
    if (el.rot) transforms.push(`rotate(${el.rot}deg)`);
    if (el.flipH) transforms.push('scaleX(-1)');
    if (el.flipV) transforms.push('scaleY(-1)');
    if (transforms.length > 0) box.style.transform = transforms.join(' ');

    if (el.kind === 'image') {
      const img = document.createElement('img');
      img.src = el.src;
      img.alt = 'Slide image';
      img.style.width = '100%';
      img.style.height = '100%';
      img.style.objectFit = 'contain';
      img.style.display = 'block';
      if (el.stroke) {
        img.style.border = `${el.stroke.width}px solid ${el.stroke.color}`;
      }
      box.appendChild(img);
    } else if (el.kind === 'table') {
      const table = document.createElement('table');
      table.style.width = '100%';
      table.style.height = '100%';
      table.style.borderCollapse = 'collapse';
      table.style.tableLayout = 'fixed';
      for (const row of el.rows || []) {
        const tr = document.createElement('tr');
        for (const cell of row) {
          const td = document.createElement('td');
          td.style.border = '1px solid #cbd5e1';
          td.style.verticalAlign = 'middle';
          if (cell.fill && cell.fill.type === 'solid') {
            td.style.backgroundColor = cell.fill.color;
          }
          if (cell.textBody) {
            td.appendChild(buildTextBodyElement(cell.textBody));
          }
          tr.appendChild(td);
        }
        table.appendChild(tr);
      }
      box.appendChild(table);
    } else if (el.kind === 'shape') {
      const polygonSvg = renderSvgPolygonShape(el, el.fill, el.stroke);
      if (polygonSvg) {
        box.appendChild(polygonSvg);
      } else {
        if (el.fill && el.fill.type === 'solid') {
          box.style.backgroundColor = el.fill.color;
        } else if (el.fill && el.fill.type === 'gradient') {
          box.style.background = el.fill.css;
        } else if (el.fill && el.fill.type === 'image') {
          box.style.backgroundImage = `url("${el.fill.src}")`;
          box.style.backgroundSize = 'cover';
        }

        if (el.stroke) {
          const borderStyle = el.stroke.dash && el.stroke.dash !== 'solid' ? 'dashed' : 'solid';
          box.style.border = `${el.stroke.width}px ${borderStyle} ${el.stroke.color}`;
        }

        if (el.geometry === 'roundRect') {
          box.style.borderRadius = `${Math.min(el.w, el.h) * 0.14}px`;
        } else if (el.geometry === 'ellipse') {
          box.style.borderRadius = '50%';
        }
      }

      if (el.textBody) {
        box.appendChild(buildTextBodyElement(el.textBody));
      }
    }

    canvas.appendChild(box);
  }

  frame.appendChild(canvas);
  container.appendChild(frame);
}
