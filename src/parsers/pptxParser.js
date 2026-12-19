const path = require('path');
const JSZip = require('jszip');
const { XMLParser } = require('fast-xml-parser');

const EMU_PER_PX = 9525; // 914400 EMU per inch / 96 px per inch

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '',
  preserveOrder: true,
  trimValues: false,
  parseTagValue: false,
});

// ---------- Ordered XML AST Helpers ----------

function tagNameOf(node) {
  if (!node || typeof node !== 'object') return null;
  for (const key of Object.keys(node)) {
    if (key !== ':@' && key !== '#text') return key;
  }
  return null;
}

function attrsOf(node) {
  return (node && node[':@']) || {};
}

function childrenOf(node, filterTag = null) {
  const tag = tagNameOf(node);
  if (!tag) return [];
  const arr = node[tag];
  if (!Array.isArray(arr)) return [];
  if (!filterTag) return arr;
  return arr.filter((child) => tagNameOf(child) === filterTag);
}

function childOf(node, targetTag) {
  const tag = tagNameOf(node);
  if (!tag) return null;
  const arr = node[tag];
  if (!Array.isArray(arr)) return null;
  for (const child of arr) {
    if (tagNameOf(child) === targetTag) return child;
  }
  return null;
}

function findPath(node, tags) {
  let curr = node;
  for (const t of tags) {
    if (!curr) return null;
    curr = childOf(curr, t);
  }
  return curr;
}

function textOf(node) {
  const tag = tagNameOf(node);
  if (!tag) return '';
  const arr = node[tag];
  if (!Array.isArray(arr)) return '';
  let out = '';
  for (const item of arr) {
    if (Object.prototype.hasOwnProperty.call(item, '#text')) {
      out += item['#text'];
    } else {
      out += textOf(item);
    }
  }
  return out;
}

// ---------- Color & Unit Helpers ----------

function emuToPx(val) {
  const num = Number(val);
  return Number.isFinite(num) ? num / EMU_PER_PX : 0;
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return { r: 0, g: 0, b: 0 };
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function rgbToHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function applyColorModifiers(hex, colorNode) {
  if (!hex || !colorNode) return hex;
  const lumModNode = childOf(colorNode, 'a:lumMod');
  const lumOffNode = childOf(colorNode, 'a:lumOff');
  const alphaNode = childOf(colorNode, 'a:alpha');
  const tintNode = childOf(colorNode, 'a:tint');
  const shadeNode = childOf(colorNode, 'a:shade');

  let { r, g, b } = hexToRgb(hex);

  if (tintNode) {
    const tint = Number(attrsOf(tintNode).val || 100000) / 100000;
    r = r * tint + 255 * (1 - tint);
    g = g * tint + 255 * (1 - tint);
    b = b * tint + 255 * (1 - tint);
  }

  if (shadeNode) {
    const shade = Number(attrsOf(shadeNode).val || 100000) / 100000;
    r *= shade;
    g *= shade;
    b *= shade;
  }

  if (lumModNode || lumOffNode) {
    const mod = lumModNode ? Number(attrsOf(lumModNode).val || 100000) / 100000 : 1;
    const off = lumOffNode ? Number(attrsOf(lumOffNode).val || 0) / 100000 : 0;
    r = r * mod + 255 * off;
    g = g * mod + 255 * off;
    b = b * mod + 255 * off;
  }

  const outHex = rgbToHex(r, g, b);
  if (alphaNode) {
    const alpha = Math.max(0, Math.min(1, Number(attrsOf(alphaNode).val || 100000) / 100000));
    const rgb = hexToRgb(outHex);
    return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha.toFixed(3)})`;
  }
  return outHex;
}

const DEFAULT_THEME_COLORS = {
  dk1: '#1E293B',
  lt1: '#FFFFFF',
  dk2: '#334155',
  lt2: '#F1F5F9',
  accent1: '#16A34A',
  accent2: '#22C55E',
  accent3: '#0EA5E9',
  accent4: '#F59E0B',
  accent5: '#8B5CF6',
  accent6: '#EC4899',
  hlink: '#0284C7',
  folHlink: '#6366F1',
};

const SCHEME_ALIASES = {
  tx1: 'dk1',
  tx2: 'dk2',
  bg1: 'lt1',
  bg2: 'lt2',
};

function resolveColorNode(colorNode, themeColors) {
  if (!colorNode) return null;
  const srgb = childOf(colorNode, 'a:srgbClr');
  if (srgb) {
    const hex = '#' + (attrsOf(srgb).val || '000000');
    return applyColorModifiers(hex, srgb);
  }
  const scheme = childOf(colorNode, 'a:schemeClr');
  if (scheme) {
    const rawName = attrsOf(scheme).val || 'dk1';
    const mapped = SCHEME_ALIASES[rawName] || rawName;
    const baseHex = themeColors[mapped] || DEFAULT_THEME_COLORS[mapped] || '#1E293B';
    return applyColorModifiers(baseHex, scheme);
  }
  const sys = childOf(colorNode, 'a:sysClr');
  if (sys) {
    const lastClr = attrsOf(sys).lastClr;
    const hex = lastClr ? '#' + lastClr : '#1E293B';
    return applyColorModifiers(hex, sys);
  }
  const prst = childOf(colorNode, 'a:prstClr');
  if (prst) {
    return attrsOf(prst).val || null;
  }
  return null;
}

function resolveFill(containerNode, themeColors, mediaResolver) {
  if (!containerNode) return null;
  if (childOf(containerNode, 'a:noFill')) {
    return { type: 'none' };
  }
  const solid = childOf(containerNode, 'a:solidFill');
  if (solid) {
    const color = resolveColorNode(solid, themeColors);
    return color ? { type: 'solid', color } : null;
  }
  const grad = childOf(containerNode, 'a:gradFill');
  if (grad) {
    const gsLst = childOf(grad, 'a:gsLst');
    const stops = [];
    if (gsLst) {
      for (const gs of childrenOf(gsLst, 'a:gs')) {
        const pos = Number(attrsOf(gs).pos || 0) / 1000;
        const color = resolveColorNode(gs, themeColors) || '#FFFFFF';
        stops.push({ pos, color });
      }
    }
    stops.sort((a, b) => a.pos - b.pos);
    const lin = childOf(grad, 'a:lin');
    const ang = lin ? Math.round(Number(attrsOf(lin).ang || 0) / 60000) : 180;
    const cssAngle = (ang + 90) % 360;
    if (stops.length > 0) {
      const stopStr = stops.map((s) => `${s.color} ${s.pos.toFixed(1)}%`).join(', ');
      return {
        type: 'gradient',
        css: `linear-gradient(${cssAngle}deg, ${stopStr})`,
      };
    }
  }
  const blipFill = childOf(containerNode, 'a:blipFill');
  if (blipFill && mediaResolver) {
    const blip = childOf(blipFill, 'a:blip');
    const rId = blip ? attrsOf(blip)['r:embed'] : null;
    if (rId) {
      const dataUrl = mediaResolver(rId);
      if (dataUrl) {
        return { type: 'image', src: dataUrl };
      }
    }
  }
  return null;
}

// ---------- Zip & Relationship Helpers ----------

function normalizeZipPath(baseFile, target) {
  if (!target) return null;
  if (target.startsWith('/')) return target.slice(1);
  const dir = path.posix.dirname(baseFile);
  return path.posix.normalize(path.posix.join(dir, target));
}

async function readXml(zip, filePath) {
  const file = zip.file(filePath);
  if (!file) return null;
  const xmlText = await file.async('string');
  return xmlParser.parse(xmlText);
}

async function readRels(zip, partPath) {
  const dir = path.posix.dirname(partPath);
  const base = path.posix.basename(partPath);
  const relsPath = path.posix.join(dir, '_rels', `${base}.rels`);
  const parsed = await readXml(zip, relsPath);
  const map = {};
  if (!parsed) return map;
  const root = parsed.find((n) => tagNameOf(n) === 'Relationships');
  if (!root) return map;
  for (const rel of childrenOf(root, 'Relationship')) {
    const a = attrsOf(rel);
    if (a.Id && a.Target) {
      map[a.Id] = {
        type: a.Type || '',
        target: a.TargetMode === 'External' ? a.Target : normalizeZipPath(partPath, a.Target),
        external: a.TargetMode === 'External',
      };
    }
  }
  return map;
}

function mimeTypeFromExt(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const map = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.bmp': 'image/bmp',
  };
  return map[ext] || 'application/octet-stream';
}

async function getMediaDataUrl(zip, cache, targetPath) {
  if (!targetPath) return null;
  if (cache.has(targetPath)) return cache.get(targetPath);
  const file = zip.file(targetPath);
  if (!file) return null;
  const ext = path.extname(targetPath).toLowerCase();
  // Skip EMF/WMF vector metafiles that browsers cannot natively display in <img>
  if (ext === '.emf' || ext === '.wmf') return null;
  const base64 = await file.async('base64');
  const dataUrl = `data:${mimeTypeFromExt(targetPath)};base64,${base64}`;
  cache.set(targetPath, dataUrl);
  return dataUrl;
}

// ---------- Theme Parser ----------

function parseTheme(themeAst) {
  const themeColors = { ...DEFAULT_THEME_COLORS };
  const themeFonts = { major: 'Calibri', minor: 'Calibri' };
  if (!themeAst) return { themeColors, themeFonts };

  const root = themeAst.find((n) => tagNameOf(n) === 'a:theme');
  const elements = findPath(root, ['a:themeElements']);
  if (!elements) return { themeColors, themeFonts };

  const clrScheme = childOf(elements, 'a:clrScheme');
  if (clrScheme) {
    for (const key of Object.keys(DEFAULT_THEME_COLORS)) {
      const node = childOf(clrScheme, `a:${key}`);
      if (!node) continue;
      const srgb = childOf(node, 'a:srgbClr');
      const sys = childOf(node, 'a:sysClr');
      if (srgb && attrsOf(srgb).val) {
        themeColors[key] = '#' + attrsOf(srgb).val;
      } else if (sys && attrsOf(sys).lastClr) {
        themeColors[key] = '#' + attrsOf(sys).lastClr;
      }
    }
  }

  const fontScheme = childOf(elements, 'a:fontScheme');
  if (fontScheme) {
    const majorLatin = findPath(fontScheme, ['a:majorFont', 'a:latin']);
    const minorLatin = findPath(fontScheme, ['a:minorFont', 'a:latin']);
    if (majorLatin && attrsOf(majorLatin).typeface) {
      themeFonts.major = attrsOf(majorLatin).typeface;
    }
    if (minorLatin && attrsOf(minorLatin).typeface) {
      themeFonts.minor = attrsOf(minorLatin).typeface;
    }
  }

  return { themeColors, themeFonts };
}

// ---------- Transform & Text Extraction ----------

function extractXfrm(xfrmNode) {
  if (!xfrmNode) return null;
  const a = attrsOf(xfrmNode);
  const off = childOf(xfrmNode, 'a:off');
  const ext = childOf(xfrmNode, 'a:ext');
  if (!off || !ext) return null;
  const offA = attrsOf(off);
  const extA = attrsOf(ext);
  return {
    x: emuToPx(offA.x || 0),
    y: emuToPx(offA.y || 0),
    w: emuToPx(extA.cx || 0),
    h: emuToPx(extA.cy || 0),
    rot: a.rot ? Number(a.rot) / 60000 : 0,
    flipH: a.flipH === '1',
    flipV: a.flipV === '1',
  };
}

function resolveFontFamily(typeface, themeFonts) {
  if (!typeface) return null;
  if (typeface.startsWith('+mj')) return themeFonts.major;
  if (typeface.startsWith('+mn')) return themeFonts.minor;
  return typeface;
}

function extractRunStyle(rPrNode, themeColors, themeFonts, defaultStyle = {}) {
  const style = { ...defaultStyle };
  if (!rPrNode) return style;
  const a = attrsOf(rPrNode);

  if (a.sz) style.fontSize = Math.round((Number(a.sz) / 100) * 10) / 10;
  if (a.b !== undefined) style.bold = a.b === '1' || a.b === 'true';
  if (a.i !== undefined) style.italic = a.i === '1' || a.i === 'true';
  if (a.u !== undefined && a.u !== 'none') style.underline = true;
  if (a.strike !== undefined && a.strike !== 'noStrike') style.strike = true;

  const color = resolveColorNode(rPrNode, themeColors);
  if (color) style.color = color;

  const latin = childOf(rPrNode, 'a:latin');
  if (latin && attrsOf(latin).typeface) {
    style.fontFamily = resolveFontFamily(attrsOf(latin).typeface, themeFonts);
  }

  return style;
}

function extractTextBody(txBodyNode, themeColors, themeFonts, placeholderStyle = {}) {
  if (!txBodyNode) return null;
  const bodyPr = childOf(txBodyNode, 'a:bodyPr');
  const bodyAttrs = attrsOf(bodyPr);

  const vAlignMap = { t: 'flex-start', ctr: 'center', b: 'flex-end' };
  const vAlign = vAlignMap[bodyAttrs.anchor] || placeholderStyle.vAlign || 'flex-start';

  const padLeft = bodyAttrs.lIns !== undefined ? emuToPx(bodyAttrs.lIns) : 9.6;
  const padRight = bodyAttrs.rIns !== undefined ? emuToPx(bodyAttrs.rIns) : 9.6;
  const padTop = bodyAttrs.tIns !== undefined ? emuToPx(bodyAttrs.tIns) : 4.8;
  const padBottom = bodyAttrs.bIns !== undefined ? emuToPx(bodyAttrs.bIns) : 4.8;

  const lstStyle = childOf(txBodyNode, 'a:lstStyle');
  const paragraphs = [];

  for (const pNode of childrenOf(txBodyNode, 'a:p')) {
    const pPr = childOf(pNode, 'a:pPr');
    const pAttrs = attrsOf(pPr);
    const lvl = Number(pAttrs.lvl || 0);
    const lvlTag = `a:lvl${lvl + 1}pPr`;
    const lvlPr = lstStyle ? childOf(lstStyle, lvlTag) : null;
    const lvlAttrs = attrsOf(lvlPr);

    const algnMap = { l: 'left', ctr: 'center', r: 'right', just: 'justify' };
    const align =
      algnMap[pAttrs.algn] ||
      algnMap[lvlAttrs.algn] ||
      placeholderStyle.align ||
      'left';

    let bullet = null;
    if (pPr && childOf(pPr, 'a:buNone')) {
      bullet = null;
    } else {
      const buChar = (pPr && childOf(pPr, 'a:buChar')) || (lvlPr && childOf(lvlPr, 'a:buChar'));
      const buAuto = (pPr && childOf(pPr, 'a:buAutoNum')) || (lvlPr && childOf(lvlPr, 'a:buAutoNum'));
      if (buChar) {
        bullet = attrsOf(buChar).char || '•';
      } else if (buAuto) {
        bullet = '•';
      } else if (placeholderStyle.isBody && lvl > 0) {
        bullet = '•';
      }
    }

    const defRPr =
      (pPr && childOf(pPr, 'a:defRPr')) ||
      (lvlPr && childOf(lvlPr, 'a:defRPr')) ||
      null;
    const baseRunStyle = extractRunStyle(defRPr, themeColors, themeFonts, {
      fontSize: placeholderStyle.fontSize || 18,
      color: placeholderStyle.color || '#1E293B',
      bold: placeholderStyle.bold || false,
      fontFamily: themeFonts.minor,
    });

    const runs = [];
    const pTag = tagNameOf(pNode);
    const pChildren = pNode[pTag] || [];
    for (const child of pChildren) {
      const cTag = tagNameOf(child);
      if (cTag === 'a:r' || cTag === 'a:fld') {
        const rPr = childOf(child, 'a:rPr');
        const tNode = childOf(child, 'a:t');
        const text = tNode ? textOf(tNode) : '';
        if (text) {
          runs.push({
            text,
            style: extractRunStyle(rPr, themeColors, themeFonts, baseRunStyle),
          });
        }
      } else if (cTag === 'a:br') {
        runs.push({ text: '\n', style: baseRunStyle });
      }
    }

    paragraphs.push({
      align,
      level: lvl,
      bullet,
      runs,
    });
  }

  return {
    vAlign,
    padding: { left: padLeft, right: padRight, top: padTop, bottom: padBottom },
    paragraphs,
  };
}

// ---------- Placeholder Map ----------

function collectPlaceholders(spTreeNode) {
  const byIdx = new Map();
  const byType = new Map();
  if (!spTreeNode) return { byIdx, byType };

  for (const sp of childrenOf(spTreeNode, 'p:sp')) {
    const ph = findPath(sp, ['p:nvSpPr', 'p:nvPr', 'p:ph']);
    if (!ph) continue;
    const phAttrs = attrsOf(ph);
    const xfrm = extractXfrm(findPath(sp, ['p:spPr', 'a:xfrm']));
    const entry = {
      type: phAttrs.type || 'obj',
      idx: phAttrs.idx,
      xfrm,
    };
    if (phAttrs.idx !== undefined) byIdx.set(String(phAttrs.idx), entry);
    if (phAttrs.type) byType.set(phAttrs.type, entry);
  }
  return { byIdx, byType };
}

function defaultPlaceholderStyle(phType) {
  switch (phType) {
    case 'ctrTitle':
      return { fontSize: 40, bold: true, align: 'center', vAlign: 'center', isBody: false };
    case 'title':
      return { fontSize: 28, bold: true, align: 'left', vAlign: 'center', isBody: false };
    case 'subTitle':
      return { fontSize: 22, bold: false, align: 'center', vAlign: 'flex-start', isBody: false };
    case 'body':
    case 'obj':
      return { fontSize: 18, bold: false, align: 'left', vAlign: 'flex-start', isBody: true };
    case 'ftr':
    case 'dt':
    case 'sldNum':
      return { fontSize: 12, bold: false, align: 'left', vAlign: 'center', isBody: false };
    default:
      return { fontSize: 18, bold: false, align: 'left', vAlign: 'flex-start', isBody: false };
  }
}

// ---------- Shape Tree Extractor ----------

function parseLine(lnNode, themeColors) {
  if (!lnNode || childOf(lnNode, 'a:noFill')) return null;
  const wEmu = Number(attrsOf(lnNode).w || 12700);
  const width = Math.max(1, Math.round(emuToPx(wEmu) * 10) / 10);
  const solid = childOf(lnNode, 'a:solidFill');
  const color = solid ? resolveColorNode(solid, themeColors) : null;
  if (!color) return null;
  const dashNode = childOf(lnNode, 'a:prstDash');
  const dash = dashNode ? attrsOf(dashNode).val : 'solid';
  return { width, color, dash };
}

function extractShapesFromTree(
  spTreeNode,
  themeColors,
  themeFonts,
  mediaResolver,
  placeholders = null,
  groupTransform = null
) {
  const elements = [];
  if (!spTreeNode) return elements;
  const treeTag = tagNameOf(spTreeNode);
  const nodes = spTreeNode[treeTag] || [];

  const mapBox = (box) => {
    if (!groupTransform || !box) return box;
    return {
      x: groupTransform.offsetX + (box.x - groupTransform.chX) * groupTransform.scaleX,
      y: groupTransform.offsetY + (box.y - groupTransform.chY) * groupTransform.scaleY,
      w: box.w * groupTransform.scaleX,
      h: box.h * groupTransform.scaleY,
      rot: (box.rot || 0) + (groupTransform.rot || 0),
      flipH: box.flipH,
      flipV: box.flipV,
    };
  };

  for (const node of nodes) {
    const tag = tagNameOf(node);

    if (tag === 'p:sp') {
      const spPr = childOf(node, 'p:spPr');
      const phNode = findPath(node, ['p:nvSpPr', 'p:nvPr', 'p:ph']);
      const phAttrs = attrsOf(phNode);
      const phType = phAttrs.type || (phNode ? 'body' : null);

      let box = extractXfrm(childOf(spPr, 'a:xfrm'));
      if (!box && phNode && placeholders) {
        const inherited =
          (phAttrs.idx !== undefined && placeholders.byIdx.get(String(phAttrs.idx))) ||
          (phType && placeholders.byType.get(phType));
        if (inherited && inherited.xfrm) {
          box = { ...inherited.xfrm };
        }
      }
      if (!box) continue;
      box = mapBox(box);

      const prstGeom = childOf(spPr, 'a:prstGeom');
      const geometry = prstGeom ? attrsOf(prstGeom).prst || 'rect' : 'rect';
      const fill = resolveFill(spPr, themeColors, mediaResolver);
      const stroke = parseLine(childOf(spPr, 'a:ln'), themeColors);
      const textBody = extractTextBody(
        childOf(node, 'p:txBody'),
        themeColors,
        themeFonts,
        phType ? defaultPlaceholderStyle(phType) : {}
      );

      elements.push({
        kind: 'shape',
        geometry,
        phType,
        ...box,
        fill,
        stroke,
        textBody,
      });
    } else if (tag === 'p:pic') {
      const spPr = childOf(node, 'p:spPr');
      let box = extractXfrm(childOf(spPr, 'a:xfrm'));
      if (!box) continue;
      box = mapBox(box);

      const blip = findPath(node, ['p:blipFill', 'a:blip']);
      const rId = blip ? attrsOf(blip)['r:embed'] : null;
      const src = rId ? mediaResolver(rId) : null;
      if (src) {
        const stroke = parseLine(childOf(spPr, 'a:ln'), themeColors);
        elements.push({
          kind: 'image',
          ...box,
          src,
          stroke,
        });
      }
    } else if (tag === 'p:graphicFrame') {
      let box = extractXfrm(childOf(node, 'p:xfrm'));
      if (!box) continue;
      box = mapBox(box);

      const tbl = findPath(node, ['a:graphic', 'a:graphicData', 'a:tbl']);
      if (tbl) {
        const rows = [];
        for (const tr of childrenOf(tbl, 'a:tr')) {
          const cells = [];
          for (const tc of childrenOf(tr, 'a:tc')) {
            const tcPr = childOf(tc, 'a:tcPr');
            const fill = resolveFill(tcPr, themeColors, mediaResolver);
            const textBody = extractTextBody(childOf(tc, 'a:txBody'), themeColors, themeFonts, {
              fontSize: 13,
            });
            cells.push({ fill, textBody });
          }
          rows.push(cells);
        }
        elements.push({
          kind: 'table',
          ...box,
          rows,
        });
      }
    } else if (tag === 'p:grpSp') {
      const grpSpPr = childOf(node, 'p:grpSpPr');
      const xfrm = childOf(grpSpPr, 'a:xfrm');
      const outer = extractXfrm(xfrm);
      const chOff = childOf(xfrm, 'a:chOff');
      const chExt = childOf(xfrm, 'a:chExt');

      if (outer && chOff && chExt) {
        const chX = emuToPx(attrsOf(chOff).x || 0);
        const chY = emuToPx(attrsOf(chOff).y || 0);
        const chW = emuToPx(attrsOf(chExt).cx || 1) || outer.w || 1;
        const chH = emuToPx(attrsOf(chExt).cy || 1) || outer.h || 1;
        const mappedOuter = mapBox(outer);

        const nested = extractShapesFromTree(
          node,
          themeColors,
          themeFonts,
          mediaResolver,
          placeholders,
          {
            offsetX: mappedOuter.x,
            offsetY: mappedOuter.y,
            chX,
            chY,
            scaleX: mappedOuter.w / chW,
            scaleY: mappedOuter.h / chH,
            rot: mappedOuter.rot || 0,
          }
        );
        elements.push(...nested);
      } else {
        const nested = extractShapesFromTree(
          node,
          themeColors,
          themeFonts,
          mediaResolver,
          placeholders,
          groupTransform
        );
        elements.push(...nested);
      }
    }
  }

  return elements;
}

function mergePlaceholders(masterPh, layoutPh) {
  const byIdx = new Map(masterPh.byIdx);
  const byType = new Map(masterPh.byType);
  for (const [k, v] of layoutPh.byIdx.entries()) byIdx.set(k, v);
  for (const [k, v] of layoutPh.byType.entries()) byType.set(k, v);
  return { byIdx, byType };
}

function summarizeSlideText(elements) {
  let title = '';
  const snippets = [];

  for (const el of elements) {
    if (el.kind === 'shape' && el.textBody) {
      const text = el.textBody.paragraphs
        .map((p) => p.runs.map((r) => r.text).join(''))
        .join('\n')
        .trim();
      if (!text) continue;
      if (!title && (el.phType === 'title' || el.phType === 'ctrTitle')) {
        title = text.split('\n')[0];
      }
      snippets.push(text);
    }
  }

  if (!title && snippets.length > 0) {
    title = snippets[0].split('\n')[0].slice(0, 80);
  }

  return {
    title: title || '',
    previewText: snippets.join('\n').slice(0, 500),
  };
}

// ---------- Main PPTX Parser ----------

async function parsePptx(buffer, filename = 'presentation.pptx') {
  const zip = await JSZip.loadAsync(buffer);
  const presAst = await readXml(zip, 'ppt/presentation.xml');
  if (!presAst) {
    throw new Error('Invalid PPTX file: missing ppt/presentation.xml');
  }

  const presRoot = presAst.find((n) => tagNameOf(n) === 'p:presentation');
  const sldSz = childOf(presRoot, 'p:sldSz');
  const sldSzAttrs = attrsOf(sldSz);
  const width = sldSzAttrs.cx ? Math.round(emuToPx(sldSzAttrs.cx)) : 960;
  const height = sldSzAttrs.cy ? Math.round(emuToPx(sldSzAttrs.cy)) : 540;

  const presRels = await readRels(zip, 'ppt/presentation.xml');

  // Parse theme (use theme1.xml or first theme found in rels)
  let themePath = 'ppt/theme/theme1.xml';
  for (const rel of Object.values(presRels)) {
    if (rel.type.includes('/theme') && rel.target) {
      themePath = rel.target;
      break;
    }
  }
  const themeAst = await readXml(zip, themePath);
  const { themeColors, themeFonts } = parseTheme(themeAst);

  // Ordered slide paths from p:sldIdLst
  const slidePaths = [];
  const sldIdLst = childOf(presRoot, 'p:sldIdLst');
  if (sldIdLst) {
    for (const sldId of childrenOf(sldIdLst, 'p:sldId')) {
      const rId = attrsOf(sldId)['r:id'];
      const rel = presRels[rId];
      if (rel && rel.target) {
        slidePaths.push(rel.target);
      }
    }
  }

  // Fallback if sldIdLst is absent
  if (slidePaths.length === 0) {
    const fallback = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
      .sort((a, b) => {
        const na = Number(a.match(/(\d+)/)[1]);
        const nb = Number(b.match(/(\d+)/)[1]);
        return na - nb;
      });
    slidePaths.push(...fallback);
  }

  const mediaCache = new Map();
  const layoutCache = new Map();
  const masterCache = new Map();

  async function loadMaster(masterPath) {
    if (!masterPath) return null;
    if (masterCache.has(masterPath)) return masterCache.get(masterPath);
    const ast = await readXml(zip, masterPath);
    const rels = await readRels(zip, masterPath);
    const root = ast ? ast.find((n) => tagNameOf(n) === 'p:sldMaster') : null;
    const cSld = childOf(root, 'p:cSld');
    const spTree = childOf(cSld, 'p:spTree');

    // Preload media referenced by master
    const mediaMap = new Map();
    for (const [rId, rel] of Object.entries(rels)) {
      if (rel.type.includes('/image') && rel.target) {
        const dataUrl = await getMediaDataUrl(zip, mediaCache, rel.target);
        if (dataUrl) mediaMap.set(rId, dataUrl);
      }
    }

    const bgPr = findPath(cSld, ['p:bg', 'p:bgPr']);
    const bg = resolveFill(bgPr, themeColors, (id) => mediaMap.get(id));
    const placeholders = collectPlaceholders(spTree);

    // Non-placeholder decorative shapes from master
    const bgElements = extractShapesFromTree(
      spTree,
      themeColors,
      themeFonts,
      (id) => mediaMap.get(id),
      null
    ).filter((el) => !el.phType);

    const data = { bg, placeholders, bgElements };
    masterCache.set(masterPath, data);
    return data;
  }

  async function loadLayout(layoutPath) {
    if (!layoutPath) return null;
    if (layoutCache.has(layoutPath)) return layoutCache.get(layoutPath);
    const ast = await readXml(zip, layoutPath);
    const rels = await readRels(zip, layoutPath);
    const root = ast ? ast.find((n) => tagNameOf(n) === 'p:sldLayout') : null;
    const cSld = childOf(root, 'p:cSld');
    const spTree = childOf(cSld, 'p:spTree');

    let masterData = null;
    for (const rel of Object.values(rels)) {
      if (rel.type.includes('/slideMaster') && rel.target) {
        masterData = await loadMaster(rel.target);
        break;
      }
    }

    const mediaMap = new Map();
    for (const [rId, rel] of Object.entries(rels)) {
      if (rel.type.includes('/image') && rel.target) {
        const dataUrl = await getMediaDataUrl(zip, mediaCache, rel.target);
        if (dataUrl) mediaMap.set(rId, dataUrl);
      }
    }

    const bgPr = findPath(cSld, ['p:bg', 'p:bgPr']);
    const bg = resolveFill(bgPr, themeColors, (id) => mediaMap.get(id)) || (masterData && masterData.bg) || null;
    const layoutPh = collectPlaceholders(spTree);
    const placeholders = masterData ? mergePlaceholders(masterData.placeholders, layoutPh) : layoutPh;

    const showMasterSp = attrsOf(root).showMasterSp !== '0';
    const layoutDecor = extractShapesFromTree(
      spTree,
      themeColors,
      themeFonts,
      (id) => mediaMap.get(id),
      null
    ).filter((el) => !el.phType);

    const bgElements = [
      ...(showMasterSp && masterData ? masterData.bgElements : []),
      ...layoutDecor,
    ];

    const data = { bg, placeholders, bgElements };
    layoutCache.set(layoutPath, data);
    return data;
  }

  const slides = [];

  for (let i = 0; i < slidePaths.length; i++) {
    const slidePath = slidePaths[i];
    const slideAst = await readXml(zip, slidePath);
    if (!slideAst) continue;

    const slideRels = await readRels(zip, slidePath);
    const slideRoot = slideAst.find((n) => tagNameOf(n) === 'p:sld');
    const cSld = childOf(slideRoot, 'p:cSld');
    const spTree = childOf(cSld, 'p:spTree');

    let layoutData = null;
    let notesText = '';

    const mediaMap = new Map();
    for (const [rId, rel] of Object.entries(slideRels)) {
      if (rel.type.includes('/slideLayout') && rel.target) {
        layoutData = await loadLayout(rel.target);
      } else if (rel.type.includes('/image') && rel.target) {
        const dataUrl = await getMediaDataUrl(zip, mediaCache, rel.target);
        if (dataUrl) mediaMap.set(rId, dataUrl);
      } else if (rel.type.includes('/notesSlide') && rel.target) {
        const notesAst = await readXml(zip, rel.target);
        if (notesAst) {
          const notesRoot = notesAst.find((n) => tagNameOf(n) === 'p:notes');
          const notesTree = findPath(notesRoot, ['p:cSld', 'p:spTree']);
          if (notesTree) {
            const notesParts = [];
            for (const sp of childrenOf(notesTree, 'p:sp')) {
              const ph = findPath(sp, ['p:nvSpPr', 'p:nvPr', 'p:ph']);
              const phType = ph ? attrsOf(ph).type : null;
              if (phType === 'sldNum' || phType === 'sldImg') continue;
              const txt = textOf(childOf(sp, 'p:txBody')).trim();
              if (txt) notesParts.push(txt);
            }
            notesText = notesParts.join('\n').trim();
          }
        }
      }
    }

    const bgPr = findPath(cSld, ['p:bg', 'p:bgPr']);
    const bg =
      resolveFill(bgPr, themeColors, (id) => mediaMap.get(id)) ||
      (layoutData && layoutData.bg) ||
      { type: 'solid', color: '#FFFFFF' };

    const slideElements = extractShapesFromTree(
      spTree,
      themeColors,
      themeFonts,
      (id) => mediaMap.get(id),
      layoutData ? layoutData.placeholders : null
    );

    const showMasterSp = attrsOf(slideRoot).showMasterSp !== '0';
    const combinedElements = [
      ...(showMasterSp && layoutData ? layoutData.bgElements : []),
      ...slideElements,
    ];

    const summary = summarizeSlideText(combinedElements);

    slides.push({
      index: i,
      number: i + 1,
      background: bg,
      elements: combinedElements,
      notes: notesText,
      title: summary.title || `Slide ${i + 1}`,
      previewText: summary.previewText,
    });
  }

  return {
    format: 'pptx',
    filename,
    width,
    height,
    totalSlides: slides.length,
    slides,
  };
}

module.exports = {
  parsePptx,
};
