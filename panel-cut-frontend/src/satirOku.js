// El yazısı ölçü satırlarını bulur ve okur. Ağın eğitimi: egitim/egit.py
// Yalnızca rakam, nokta, çarpı ve eşittir bilir; "en x boy = adet" düzenine uymayan satırı almaz.

import { fromThree } from './parseOlculer.js';

const H = 48;

/** public/model/rakam.bin dosyasını açar. */
export function loadNet(buffer) {
  const size = new DataView(buffer).getUint32(0, true);
  const { layers, chars } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size)));
  const bytes = new Uint8Array(buffer);
  let at = 4 + size;
  const floats = (n) => {
    const part = new Float32Array(bytes.slice(at, at + n * 4).buffer);
    at += n * 4;
    return part;
  };
  for (const l of layers) {
    const scale = floats(l.o);
    l.bias = floats(l.o);
    const per = (l.dw ? 1 : l.i) * l.k[0] * l.k[1];
    const q = new Int8Array(buffer, at, l.o * per);
    at += q.length;
    l.w = Float32Array.from(q, (v, i) => v * scale[Math.floor(i / per)]);
  }
  return { layers, chars };
}

function conv(l, x, h, w) {
  const [kh, kw] = l.k, [sh, sw] = l.s, [ph, pw] = l.p;
  const oh = Math.floor((h + 2 * ph - kh) / sh) + 1;
  const ow = Math.floor((w + 2 * pw - kw) / sw) + 1;
  const out = new Float32Array(l.o * oh * ow);
  const inputs = l.dw ? 1 : l.i;
  if (!l.dw && kh === 1 && kw === 1) return [pointwise(l, x, out, h * w), h, w];
  for (let o = 0; o < l.o; o++) {
    const base = o * oh * ow;
    out.fill(l.bias[o], base, base + oh * ow);
    for (let i = 0; i < inputs; i++) {
      const from = (l.dw ? o : i) * h * w;
      for (let a = 0; a < kh; a++) {
        for (let b = 0; b < kw; b++) {
          const v = l.w[((o * inputs + i) * kh + a) * kw + b];
          if (v === 0) continue;
          const x0 = Math.max(0, Math.ceil((pw - b) / sw));
          const x1 = Math.min(ow, Math.floor((w - 1 + pw - b) / sw) + 1);
          for (let y = 0; y < oh; y++) {
            const sy = y * sh + a - ph;
            if (sy < 0 || sy >= h) continue;
            const src = from + sy * w + b - pw;
            const dst = base + y * ow;
            for (let c = x0; c < x1; c++) out[dst + c] += v * x[src + c * sw];
          }
        }
      }
    }
    if (l.relu) for (let k = base; k < base + oh * ow; k++) if (out[k] < 0) out[k] = 0;
  }
  return [out, oh, ow];
}

// 1x1 evrişim işin çoğudur; dörder girdiyle hızlanır
function pointwise(l, x, out, n) {
  for (let o = 0; o < l.o; o++) {
    const y = out.subarray(o * n, (o + 1) * n).fill(l.bias[o]);
    const at = o * l.i;
    let i = 0;
    for (; i + 4 <= l.i; i += 4) {
      const a = l.w[at + i], b = l.w[at + i + 1], c = l.w[at + i + 2], d = l.w[at + i + 3];
      const p = i * n, q = p + n, r = q + n, s = r + n;
      for (let k = 0; k < n; k++) y[k] += a * x[p + k] + b * x[q + k] + c * x[r + k] + d * x[s + k];
    }
    for (; i < l.i; i++) {
      const a = l.w[at + i], p = i * n;
      for (let k = 0; k < n; k++) y[k] += a * x[p + k];
    }
    if (l.relu) for (let k = 0; k < n; k++) if (y[k] < 0) y[k] = 0;
  }
  return out;
}

/** 48 nokta yüksekliğindeki satırın her dilimi için karakter log-olasılıkları. */
export function runNet(net, pixels, width) {
  let x = pixels, h = H, w = width;
  for (const l of net.layers) [x, h, w] = conv(l, x, h, w);
  const n = net.chars.length + 1;
  const steps = [];
  for (let t = 0; t < w; t++) {
    const row = new Float64Array(n);
    let max = -Infinity, sum = 0;
    for (let c = 0; c < n; c++) max = Math.max(max, (row[c] = x[c * w + t]));
    for (let c = 0; c < n; c++) sum += Math.exp(row[c] - max);
    for (let c = 0; c < n; c++) row[c] -= max + Math.log(sum);
    steps.push(row);
  }
  return steps;
}

// Satır düzeni: [yazı] en[.k] x boy[.k] [= adet] [yazı]. Her durum: karakter -> sonraki durum
const D = '0123456789', D1 = '123456789';
const RULES = (() => {
  const s = {};
  const go = (from, chars, to) => { for (const c of chars) (s[from] = s[from] || {})[c] = to; };
  go('bas', '#', 'bas');
  const size = (from, name) => {
    go(from, D1, `${name}1`);
    for (let i = 1; i < 4; i++) go(`${name}${i}`, D, `${name}${i + 1}`);
    for (let i = 1; i <= 4; i++) go(`${name}${i}`, '.', `${name}n`);
    go(`${name}n`, D, `${name}k`);
    return [1, 2, 3, 4, 'k'].map((i) => name + i);
  };
  for (const e of size('bas', 'en')) { go(e, 'x', 'carpi'); go(e, ' ', 'ara'); }
  const end = size('carpi', 'boy');
  for (const e of end) { go(e, '=x ', 'esit'); go(e, '#', 'son'); }
  for (const e of size('ara', 'cboy')) go(e, '=x ', 'esit'); // çarpı yoksa adet şart
  go('esit', D1, 'adet1');
  go('adet1', D, 'adet2');
  go('adet2', D, 'adet3');
  for (const a of ['adet1', 'adet2', 'adet3']) { go(a, '#', 'son'); end.push(a); }
  go('son', '#', 'son');
  end.push('son');
  return { s, end: new Set(end) };
})();

// Düğüm: bir duruma belirli bir karakterle varış
const NODES = (() => {
  const nodes = [{ state: 'bas', c: '', from: [] }];
  for (const moves of Object.values(RULES.s)) {
    for (const [c, state] of Object.entries(moves)) {
      if (!nodes.some((d) => d.c === c && d.state === state)) nodes.push({ state, c, from: [] });
    }
  }
  for (const d of nodes) {
    if (d.c) nodes.forEach((e, j) => { if (RULES.s[e.state]?.[d.c] === d.state) d.from.push(j); });
  }
  return nodes;
})();

/** Düzene uyan en olası okumayı bulur. */
export function decode(steps, chars, maxDigits = 4) {
  const nodes = NODES, n = nodes.length;
  const sym = nodes.map((d) => chars.indexOf(d.c) + 1);
  // Her düğüm için iki puan: son dilim karakterin kendisi (on) ya da boş (off)
  let on = new Float64Array(n).fill(-Infinity), off = new Float64Array(n).fill(-Infinity);
  let onText = new Array(n).fill(''), offText = new Array(n).fill('');
  off[0] = 0;
  let free = 0;
  for (const row of steps) {
    free += Math.max(...row);
    const on2 = new Float64Array(n).fill(-Infinity), off2 = new Float64Array(n).fill(-Infinity);
    const onText2 = new Array(n).fill(''), offText2 = new Array(n).fill('');
    for (let i = 0; i < n; i++) {
      if (maxDigits < 4 && nodes[i].state.endsWith('4')) continue;
      const stay = on[i] > off[i];
      off2[i] = (stay ? on[i] : off[i]) + row[0];
      offText2[i] = stay ? onText[i] : offText[i];
      if (i === 0) continue;
      let p = on[i], from = -1, blank = false;
      for (const j of nodes[i].from) {
        if (off[j] > p) { p = off[j]; from = j; blank = true; }
        if (nodes[j].c !== nodes[i].c && on[j] > p) { p = on[j]; from = j; blank = false; }
      }
      if (p === -Infinity) continue;
      on2[i] = p + row[sym[i]];
      onText2[i] = from < 0 ? onText[i] : (blank ? offText : onText)[from] + nodes[i].c;
    }
    on = on2; off = off2; onText = onText2; offText = offText2;
  }
  let best = null;
  for (let i = 0; i < n; i++) {
    if (!RULES.end.has(nodes[i].state)) continue;
    if (on[i] > (best ? best.p : -Infinity)) best = { p: on[i], text: onText[i] };
    if (off[i] > (best ? best.p : -Infinity)) best = { p: off[i], text: offText[i] };
  }
  if (!best) return null;
  const m = best.text.match(/^#*([\d.]+)([x ])([\d.]+)(?:([=x ])(\d+))?#*$/);
  return {
    text: best.text,
    ...(m[5] && m[4] !== '=' ? fromThree(Number(m[1]), Number(m[3]), Number(m[5]))
      : { en: Number(m[1]), boy: Number(m[3]), adet: Number(m[5] || 1) }),
    hasCount: Boolean(m[5]),
    loss: free - best.p, // düzene uydurmanın bedeli; 0 ise ağ zaten böyle okudu
    doubt: -best.p / best.text.length,
  };
}

// --- Resimde satır bulma ---

/** Mürekkep haritası: kağıda göre ne kadar koyu (0..1). Gölge ve ışık farkı silinir. */
export function inkMap(gray, w, h) {
  const r = Math.max(12, Math.round(Math.max(w, h) / 45));
  const mean = (value, use) => {
    const W = w + 1;
    const sum = new Float64Array(W * (h + 1)), count = new Float64Array(W * (h + 1));
    for (let y = 0; y < h; y++) {
      let s = 0, n = 0;
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (use(i)) { s += value[i]; n++; }
        sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + s;
        count[(y + 1) * W + x + 1] = count[y * W + x + 1] + n;
      }
    }
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const a = Math.max(0, y - r) * W, b = Math.min(h, y + r + 1) * W;
      for (let x = 0; x < w; x++) {
        const c = Math.max(0, x - r), d = Math.min(w, x + r + 1);
        const n = count[b + d] - count[a + d] - count[b + c] + count[a + c];
        out[y * w + x] = n ? (sum[b + d] - sum[a + d] - sum[b + c] + sum[a + c]) / n : value[y * w + x];
      }
    }
    return out;
  };
  const rough = mean(gray, () => true);
  const paper = mean(gray, (i) => gray[i] >= rough[i] * 0.96); // kalem izini ortalamaya katma
  const ink = new Float32Array(w * h);
  for (let i = 0; i < ink.length; i++) ink[i] = Math.min(1, Math.max(0, (paper[i] - gray[i]) / (paper[i] + 12)));
  return ink;
}

function components(ink, w, h, threshold) {
  const seen = new Int32Array(w * h); // 0: kağıt, k: k. leke
  const stack = new Int32Array(w * h);
  const found = [];
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || ink[start] < threshold) continue;
    let top = 0, x0 = w, x1 = 0, y0 = h, y1 = 0, n = 0;
    const id = found.length + 1;
    stack[top++] = start;
    seen[start] = id;
    while (top) {
      const i = stack[--top], x = i % w, y = (i - x) / w;
      n++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (!seen[j] && ink[j] >= threshold) { seen[j] = id; stack[top++] = j; }
        }
      }
    }
    found.push({ id, x0, x1, y0, y1, n, h: y1 - y0 + 1, w: x1 - x0 + 1, cy: (y0 + y1) / 2 });
  }
  return { found, labels: seen };
}

const quantile = (values, q) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) * q)];

/**
 * Yan yana duran, boyları benzeyen lekeleri satır yapar. El yazısında satır düz gitmez:
 * her leke sağındaki en uygun komşuya bağlanır, kesit de satırın kıvrımını izler.
 */
export function findLines(ink, w, h) {
  const lines = [];
  for (const threshold of [0.22, 0.32, 0.14, 0.45]) {
    const { found, labels } = components(ink, w, h, threshold);
    const marks = repair(found, labels, ink, w)
      .filter((c) => c.h >= 9 && c.h <= h * 0.15 && c.w <= c.h * 6 && c.n >= 12)
      .sort((a, b) => a.x0 - b.x0);
    if (marks.length > 6000) continue;
    const chains = chainMarks(marks);
    const owner = new Int32Array(found.length + 1); // leke -> satır
    chains.forEach((chain, c) => { if (chain.length > 2) chain.forEach((m) => m.ids.forEach((id) => { owner[id] = c + 1; })); });
    chains.forEach((chain, c) => {
      const line = describe(chain);
      if (!line) return;
      const crop = (l) => {
        const cut = (size) => cropLine(ink, w, h, { ...l, size }, labels, owner, c + 1);
        return { ...l, ...cut(l.size), zoom: (k) => ({ ...l, ...cut(l.size * k) }) };
      };
      // Satır başına yapışan tel, kenar çizgisi gibi lekeleri atan başka haller
      const cuts = chain.map((m, i) => i).filter((i) => i > 0 && i < chain.length - 2 && chain[i].x0 - chain[i - 1].x1 > 1.1 * line.size);
      const others = cuts.slice(0, 3).map((i) => describe(chain.slice(i))).filter(Boolean);
      lines.push({ ...crop(line), others: others.map(crop) });
    });
  }
  return lines;
}

/** Üst üste değen iki satırın rakamlarını ayırır, kopuk çizilmiş rakamın parçalarını birleştirir. */
function repair(found, labels, ink, w) {
  const usual = found.filter((c) => c.h >= 9 && c.n >= 12).map((c) => c.h);
  if (!usual.length) return [];
  const size = quantile(usual, 0.5);
  for (const c of [...found]) {
    if (c.h < 1.7 * size || c.h > 2.8 * size || c.w > 1.8 * size || c.w < 0.75 * size || c.n < 30) continue;
    // En az mürekkepli yatay hat
    let cut = 0, least = Infinity;
    for (let y = Math.round(c.y0 + 0.35 * c.h); y <= c.y0 + 0.65 * c.h; y++) {
      let sum = 0;
      for (let x = c.x0; x <= c.x1; x++) if (labels[y * w + x] === c.id) sum += ink[y * w + x];
      if (sum < least) { least = sum; cut = y; }
    }
    const part = (from, to, id) => {
      let x0 = w, x1 = 0, n = 0;
      for (let y = from; y <= to; y++) {
        for (let x = c.x0; x <= c.x1; x++) {
          if (labels[y * w + x] !== c.id) continue;
          labels[y * w + x] = id;
          n++;
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
        }
      }
      return { id, x0, x1, y0: from, y1: to, n, h: to - from + 1, w: x1 - x0 + 1, cy: (from + to) / 2 };
    };
    const low = part(cut, c.y1, found.length + 1);
    if (low.n < 12) continue;
    found.push(low);
    Object.assign(c, part(c.y0, cut - 1, c.id));
  }
  const pieces = found.filter((c) => c.n >= 8 && c.h >= 3).map((c) => ({ ...c, ids: [c.id] })).sort((a, b) => a.x0 - b.x0);
  for (let i = 0; i < pieces.length; i++) {
    for (let j = i + 1; j < pieces.length && pieces[i]; j++) {
      const a = pieces[i], b = pieces[j];
      if (!b) continue;
      if (b.x0 > a.x1) break;
      const y0 = Math.min(a.y0, b.y0), y1 = Math.max(a.y1, b.y1);
      const gap = Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1);
      const shared = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) + 1;
      if (gap < 0 || gap > 0.2 * size || y1 - y0 + 1 > 1.25 * size || shared < 0.5 * Math.min(a.w, b.w)) continue;
      const x0 = Math.min(a.x0, b.x0), x1 = Math.max(a.x1, b.x1);
      pieces[i] = { ids: [...a.ids, ...b.ids], x0, x1, y0, y1, n: a.n + b.n, h: y1 - y0 + 1, w: x1 - x0 + 1, cy: (y0 + y1) / 2 };
      pieces[j] = null;
    }
  }
  return pieces.filter(Boolean);
}

/** Lekeleri soldan sağa zincirler. Küçük işaretler (virgül, nokta) zinciri koparmasın diye parçalar yinelenerek birleşir. */
function chainMarks(marks) {
  let chains = marks.map((m) => [m]);
  for (let round = 0; round < 8; round++) {
    const ends = chains.map((c) => {
      const size = quantile(c.map((m) => m.h), 0.7);
      const big = c.filter((m) => m.h >= 0.6 * size);
      return { size, head: big[0], tail: big[big.length - 1] };
    });
    const tallest = Math.max(0, ...ends.map((e) => e.size));
    const order = ends.map((_, i) => i).sort((i, j) => ends[i].head.x0 - ends[j].head.x0);
    const right = [], left = [];
    for (const i of order) {
      const a = ends[i];
      let lo = 0, hi = order.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (ends[order[mid]].head.x0 < a.tail.x0) lo = mid + 1; else hi = mid; }
      for (let k = lo; k < order.length; k++) {
        const j = order[k], b = ends[j], big = Math.max(a.size, b.size);
        if (b.head.x0 - a.tail.x1 > 4.5 * tallest) break;
        if (i === j) continue;
        const ratio = big / Math.min(a.size, b.size);
        const gap = Math.max(0, b.head.x0 - a.tail.x1) / big, step = Math.abs(a.tail.cy - b.head.cy) / big;
        if (gap > 4.5 || ratio > 2.3 || b.head.x1 <= a.tail.x1) continue;
        if (step > 0.55 + 0.25 * Math.min(gap, 2.5)) continue; // boşluk büyükse kayma da büyük olabilir
        const cost = gap + 5 * step * step + 2 * Math.log(ratio); // kare: alt satıra atlamak pahalı olsun
        if (!right[i] || cost < right[i].cost) right[i] = { to: j, cost };
        if (!left[j] || cost < left[j].cost) left[j] = { to: i, cost };
      }
    }
    const next = [];
    const linked = (i) => right[i] && left[right[i].to].to === i;
    for (const i of order) {
      if (left[i] && linked(left[i].to) && right[left[i].to].to === i) continue; // başı değil
      const whole = [...chains[i]];
      for (let k = i; linked(k);) { k = right[k].to; whole.push(...chains[k]); }
      next.push(whole.sort((x, y) => x.x0 - y.x0));
    }
    if (next.length === chains.length) break;
    chains = next;
  }
  return chains;
}

function describe(chain) {
  if (chain.length < 3) return null;
  const size = quantile(chain.map((m) => m.h), 0.7);
  const x0 = chain[0].x0, x1 = Math.max(...chain.map((m) => m.x1));
  if (x1 - x0 < 1.8 * size || x1 - x0 > 40 * size) return null;
  return { x0, x1, size, marks: chain.length, points: chain.map((m) => [(m.x0 + m.x1) / 2, m.cy]), my: quantile(chain.map((m) => m.cy), 0.5) };
}

/** Satırın x noktasındaki orta yüksekliği: yakındaki lekelerin yumuşatılmış ortası. */
function centerAt(line, x) {
  let sum = 0, weight = 0;
  const near = Math.max(line.x0, Math.min(line.x1, x));
  for (const [px, py] of line.points) {
    const d = (px - near) / (1.1 * line.size);
    const k = Math.exp(-0.5 * d * d) + 1e-9;
    sum += k * py;
    weight += k;
  }
  return sum / weight;
}

/** Satırı düzeltip 48 nokta yüksekliğe getirir; başka satırlara ait lekeleri siler. */
function cropLine(ink, w, h, line, labels, owner, self) {
  const scale = line.size / 28; // ağdaki rakam boyu
  const from = line.x0 - 0.9 * line.size, to = line.x1 + 0.9 * line.size;
  const width = Math.max(24, Math.round((to - from) / scale));
  const out = new Float32Array(width * H);
  if (width > 1100) return { pixels: out, width };
  const k = Math.max(1, Math.round(scale)); // küçültürken ortalama al
  const other = (i) => owner[labels[i]] !== 0 && owner[labels[i]] !== self;
  const at = (ix, iy) => {
    const i = iy * w + ix;
    return other(i) || (ix > 0 && iy > 0 && (other(i - 1) || other(i + 1) || other(i - w) || other(i + w))) ? 0 : ink[i];
  };
  for (let x = 0; x < width; x++) {
    for (let b = 0; b < k; b++) {
      const px = from + (x + (b + 0.5) / k) * scale, ix = Math.floor(px), fx = px - ix;
      if (ix < 0 || ix >= w - 1) continue;
      const cy = centerAt(line, px);
      for (let y = 0; y < H; y++) {
        for (let a = 0; a < k; a++) {
          const py = cy + (y + (a + 0.5) / k - H / 2) * scale, iy = Math.floor(py), fy = py - iy;
          if (iy < 0 || iy >= h - 1) continue;
          out[y * width + x] += ((at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx) * (1 - fy)
            + (at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx) * fy) / (k * k);
        }
      }
    }
  }
  const dark = Math.max(0.12, Float32Array.from(out).sort()[Math.floor(out.length * 0.98)]);
  for (let i = 0; i < out.length; i++) out[i] = Math.min(1, out[i] / dark);
  return { pixels: out, width };
}

/**
 * Gri resimdeki ölçü satırlarını okur.
 * @returns {Promise<Array<{en:number, boy:number, adet:number, emin:boolean, kaynak:string}>>}
 */
export async function readLines(net, gray, w, h, onProgress = () => {}) {
  const ink = inkMap(gray, w, h);
  // Eşik sırası korunur: önce en temiz sonuç veren eşikler okunur
  const lines = findLines(ink, w, h).slice(0, 400);
  const found = [];
  const accept = (line, steps, digits) => {
    const r = decode(steps, net.chars, digits);
    return r && r.en >= 3 && r.boy >= 3 && r.loss < 6 && r.doubt < 1.2 ? { ...r, line, steps } : null;
  };
  const read = (line) => (line.width > 1100 ? null : accept(line, runNet(net, line.pixels, line.width)));
  for (let i = 0; i < lines.length; i++) {
    // Aynı satır iki kez net ve aynı okunduysa üçüncüye gerek yok
    const same = found.filter((r) => cost(r) < 0.6 && sameLine(r.line, lines[i]));
    if (same.some((r, k) => same.slice(k + 1).some((q) => key(q) === key(r)))) continue;
    let best = read(lines[i]);
    if (!best || cost(best) >= 2) {
      // Baştaki lekeleri atmak ancak belirgin biçimde daha iyi okutuyorsa kabul
      for (const r of lines[i].others.map(read)) if (r && (!best || cost(r) + 2 < cost(best))) best = r;
    }
    if (best) found.push(best);
    if (i % 4 === 3) {
      onProgress((i + 1) / lines.length);
      await new Promise((done) => setTimeout(done)); // ekran donmasın
    }
  }
  // Liste santimetreyse 4 haneli ölçü olamaz: 75,4'ün virgülü 1 sanılmıştır (7514)
  const small = found.filter((r) => Math.max(r.en, r.boy) <= 300).length;
  const cm = small > found.length / 2;
  const rows = mergeReads(!cm ? found : found.map((r) => {
    if (Math.max(r.en, r.boy) < 1000) return r;
    const again = accept(r.line, r.steps, 3);
    return again ? { ...again, forced: true } : { ...r, forced: true };
  }));
  // Son denetim: net görünen satırı başka büyütmelerle de oku, sonuç değişiyorsa emin değiliz
  for (const r of rows) {
    for (const k of ZOOMS) {
      if (!r.emin) break;
      const again = read(r.line.zoom(k));
      if (!again || key(again) !== key(r)) r.emin = false;
      await new Promise((done) => setTimeout(done));
    }
  }
  return rows;
}

const ZOOMS = [0.85, 1.2, 1.4];

const cost = (r) => r.loss + r.doubt * r.text.length + (r.hasCount ? 0 : 3);

const key = (r) => `${r.en}x${r.boy}=${r.adet}`;

function sameLine(a, b) {
  const x = (Math.max(a.x0, b.x0) + Math.min(a.x1, b.x1)) / 2;
  return Math.min(a.x1, b.x1) > Math.max(a.x0, b.x0)
    && Math.abs(centerAt(a, x) - centerAt(b, x)) < 0.6 * Math.max(a.size, b.size);
}

/** Aynı satırın farklı eşiklerle okunmuş halleri oylanır. */
export function mergeReads(found) {
  const groups = [];
  for (const r of [...found].sort((a, b) => cost(a) - cost(b))) {
    const same = groups.find((g) => sameLine(g[0].line, r.line));
    if (same) same.push(r);
    else groups.push([r]);
  }
  return groups
    .map((group) => {
      // Net okuma ve satırın daha çoğunu gören okuma ağır basar
      const widest = Math.max(...group.map((r) => r.text.length));
      const votes = new Map();
      for (const r of group) votes.set(key(r), (votes.get(key(r)) || 0) + Math.exp(-cost(r) / 2) * (r.text.length / widest) ** 2);
      const winner = [...votes].sort((a, b) => b[1] - a[1])[0][0];
      const best = group.find((r) => key(r) === winner);
      // Yanlış kesim pahalı: ancak net okunduysa ve en az iki okuma, hiç itirazsız tutuyorsa emin ol
      const agree = group.length > 1 && group.every((r) => key(r) === winner || cost(r) > 4);
      return { ...best, emin: cost(best) < 0.6 && agree && !group.some((r) => r.forced) && Math.max(best.en, best.boy) <= 3000, kaynak: best.text.replace(/#/g, '…') };
    })
    .sort((a, b) => a.line.my - b.line.my);
}
