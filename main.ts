import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { constants, deflateSync } from 'node:zlib';
import { decodePng, filterImage, filterRow, ihdrOf, pngOf, storedPng } from './png.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const EMPTY = new Uint8Array(0);

function transparentKeyOf(rgba) {
  let key = null;
  for (let d = 0; d < rgba.length; d += 4) {
    if (rgba[d + 3] === 255) continue;
    if (rgba[d + 3] !== 0) return null;
    const v = ((rgba[d] << 16) | (rgba[d + 1] << 8) | rgba[d + 2]) >>> 0;
    if (key === null) key = v;
    else if (key !== v) return null;
  }
  if (key === null) return null;
  for (let d = 0; d < rgba.length; d += 4) {
    if (rgba[d + 3] !== 255) continue;
    if ((((rgba[d] << 16) | (rgba[d + 1] << 8) | rgba[d + 2]) >>> 0) === key) return null;
  }
  return key;
}
function coloursOf(rgba) {
  const seen = new Map();
  let many = false;
  for (let i = 0, d = 0; d < rgba.length; i++, d += 4) {
    const w = ((rgba[d] << 24) | (rgba[d + 1] << 16) | (rgba[d + 2] << 8) | rgba[d + 3]) >>> 0;
    const c = seen.get(w);
    if (c === undefined) {
      if (seen.size === 256) {
        many = true;
        break;
      }
      seen.set(w, { r: rgba[d], g: rgba[d + 1], b: rgba[d + 2], a: rgba[d + 3], count: 1, first: i, w });
    } else c.count++;
  }
  return many ? null : [...seen.values()];
}

function isGrey(rgba) {
  for (let d = 0; d < rgba.length; d += 4) if (rgba[d] !== rgba[d + 1] || rgba[d] !== rgba[d + 2]) return false;
  return true;
}

function isOpaque(rgba) {
  for (let d = 3; d < rgba.length; d += 4) if (rgba[d] !== 255) return false;
  return true;
}

function paletteForm(rgba, colours, order) {
  const sorted = [...colours];
  if (order === 'count') sorted.sort((x, y) => y.count - x.count || x.first - y.first || x.w - y.w);
  else if (order === 'luminance') sorted.sort((x, y) => 299 * x.r + 587 * x.g + 114 * x.b - (299 * y.r + 587 * y.g + 114 * y.b) || x.first - y.first);
  else sorted.sort((x, y) => x.first - y.first);
  const clear = sorted.filter((c) => c.a !== 255);
  clear.sort((x, y) => x.a - y.a || y.count - x.count || x.first - y.first);
  const entries = clear.concat(sorted.filter((c) => c.a === 255));
  const index = new Map();
  entries.forEach((c, k) => index.set(c.w, k));
  const plte = new Uint8Array(entries.length * 3);
  entries.forEach((c, k) => {
    plte[k * 3] = c.r;
    plte[k * 3 + 1] = c.g;
    plte[k * 3 + 2] = c.b;
  });
  const opaqueFrom = entries.length - entries.filter((c) => c.a === 255).length;
  const trns = opaqueFrom > 0 ? Uint8Array.from(entries.slice(0, opaqueFrom), (c) => c.a) : null;
  const n = rgba.length >>> 2;
  const samples = new Uint8Array(n);
  for (let i = 0, d = 0; i < n; i++, d += 4) {
    samples[i] = index.get(((rgba[d] << 24) | (rgba[d + 1] << 16) | (rgba[d + 2] << 8) | rgba[d + 3]) >>> 0);
  }
  return { ct: 3, bpp: 1, samples, plte, trns, name: 'palette-' + order };
}
function formsOf(rgba, width, height) {
  const n = width * height;
  const colours = coloursOf(rgba);
  const grey = isGrey(rgba);
  const opaque = isOpaque(rgba);
  const forms = [];
  if (colours !== null) for (const order of ['count', 'first', 'luminance']) forms.push(paletteForm(rgba, colours, order));
  if (grey && opaque) {
    const samples = new Uint8Array(n);
    for (let i = 0, d = 0; i < n; i++, d += 4) samples[i] = rgba[d];
    forms.push({ ct: 0, bpp: 1, samples, plte: null, trns: null, name: 'grey' });
  }
  if (grey && !opaque) {
    const samples = new Uint8Array(n * 2);
    for (let i = 0, d = 0; i < n; i++, d += 4) {
      samples[i * 2] = rgba[d];
      samples[i * 2 + 1] = rgba[d + 3];
    }
    forms.push({ ct: 4, bpp: 2, samples, plte: null, trns: null, name: 'grey-alpha' });
  }
  if (!grey && opaque) {
    const samples = new Uint8Array(n * 3);
    for (let i = 0, d = 0; i < n; i++, d += 4) {
      samples[i * 3] = rgba[d];
      samples[i * 3 + 1] = rgba[d + 1];
      samples[i * 3 + 2] = rgba[d + 2];
    }
    forms.push({ ct: 2, bpp: 3, samples, plte: null, trns: null, name: 'rgb' });
  }
  if (!grey && !opaque) {
    const key = transparentKeyOf(rgba);
    if (key !== null) {
      const samples = new Uint8Array(n * 3);
      for (let i = 0, d = 0; i < n; i++, d += 4) {
        samples[i * 3] = rgba[d];
        samples[i * 3 + 1] = rgba[d + 1];
        samples[i * 3 + 2] = rgba[d + 2];
      }
      const trns = new Uint8Array(6);
      trns[1] = (key >>> 16) & 0xff;
      trns[3] = (key >>> 8) & 0xff;
      trns[5] = key & 0xff;
      forms.push({ ct: 2, bpp: 3, samples, plte: null, trns, name: 'rgb-key' });
    }
    forms.push({ ct: 6, bpp: 4, samples: rgba, plte: null, trns: null, name: 'rgba' });
  }
  return forms;
}
const FILTER_CHOICES = [0, 1, 2, 3, 4, 'minsum'];
const STRATEGIES = [constants.Z_DEFAULT_STRATEGY, constants.Z_FILTERED, constants.Z_RLE];
const CONTEXT = 8192;

function pngFile(width, height, form, raw) {
  const parts = [['IHDR', ihdrOf(width, height, form.ct)]];
  if (form.plte !== null) parts.push(['PLTE', form.plte]);
  if (form.trns !== null) parts.push(['tRNS', form.trns]);
  parts.push(['IDAT', raw]);
  parts.push(['IEND', EMPTY]);
  return pngOf(parts);
}

function bruteFilter(samples, width, height, bpp) {
  const stride = width * bpp;
  const raw = new Uint8Array((stride + 1) * height);
  const trial = Array.from({ length: 5 }, () => new Uint8Array(stride));
  const scratch = new Uint8Array(CONTEXT + stride + 1);
  let pos = 0;
  for (let y = 0; y < height; y++) {
    const cur = samples.subarray(y * stride, (y + 1) * stride);
    const prev = y === 0 ? null : samples.subarray((y - 1) * stride, y * stride);
    const ctxLen = Math.min(CONTEXT, pos);
    scratch.set(raw.subarray(pos - ctxLen, pos), 0);
    let bestLen = Infinity;
    let bestType = 0;
    for (let type = 0; type < 5; type++) {
      filterRow(type, cur, prev, bpp, trial[type]);
      scratch[ctxLen] = type;
      scratch.set(trial[type], ctxLen + 1);
      const len = deflateSync(scratch.subarray(0, ctxLen + 1 + stride), { level: 5 }).length;
      if (len < bestLen) {
        bestLen = len;
        bestType = type;
      }
    }
    filterRow(bestType, cur, prev, bpp, raw.subarray(pos + 1, pos + 1 + stride));
    raw[pos] = bestType;
    pos += stride + 1;
  }
  return raw;
}
function squeeze(rgba, width, height) {
  const forms = formsOf(rgba, width, height);
  if (process.env.MAKEFUN_DEBUG) console.log('forms', forms.map((f) => `${f.name}/${f.ct}`).join(' '));
  const tried = [];
  for (const form of forms) {
    for (const choice of FILTER_CHOICES) {
      const filtered = filterImage(form.samples, width, height, form.bpp, choice);
      const cheap = deflateSync(filtered, { level: 5, memLevel: 9 }).length;
      tried.push({ form, choice, cheap });
    }
  }
  tried.sort((a, b) => a.cheap - b.cheap);
  let best = null;
  for (const f of tried.slice(0, 2)) {
    const filtered = filterImage(f.form.samples, width, height, f.form.bpp, f.choice);
    for (const strategy of STRATEGIES) {
      const idat = deflateSync(filtered, { level: 9, memLevel: 9, windowBits: 15, strategy });
      const file = pngFile(width, height, f.form, idat);
      if (best === null || file.length < best.file.length) best = { file, form: f.form.name, choice: String(f.choice), idat };
    }
  }
  const walk = bruteFilter(tried[0].form.samples, width, height, tried[0].form.bpp);
  for (const strategy of STRATEGIES) {
    const idat = deflateSync(walk, { level: 9, memLevel: 9, windowBits: 15, strategy });
    const file = pngFile(width, height, tried[0].form, idat);
    if (file.length < best.file.length) best = { file, form: tried[0].form.name, choice: 'brute', idat };
  }
  return best;
}
const ids = readdirSync(I).filter((d) => /^i\d{3}$/.test(d)).sort();
for (const id of ids) {
  const bytes = new Uint8Array(readFileSync(join(I, id, 'image.png')));
  const image = decodePng(bytes);
  if (!image.ok) throw new Error(`${id}/image.png: ${image.why}`);
  let file;
  try {
    file = squeeze(image.rgba, image.width, image.height).file;
  } catch (why) {
    // one instance must never cost the whole set: fall back to the stored-form PNG, still exact
    console.error(`${id}: squeeze failed (${why && why.message}), writing the stored form`);
    file = storedPng(image.rgba, image.width, image.height);
  }
  mkdirSync([O, id].join('/'), { recursive: true });
  writeFileSync(join(O, id, 'image.png'), file);
  if (process.env.MAKEFUN_VERBOSE) console.log(id, file.length);
}
