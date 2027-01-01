import { createWorker } from 'tesseract.js';
import { guessUnit, parseOlculer, vote } from './parseOlculer';
import { loadNet, readLines } from './satirOku';

async function open(file) {
  try {
    return await createImageBitmap(file);
  } catch {
    throw new Error('Bu resim açılamadı. JPG veya PNG olarak deneyin.');
  }
}

function draw(bitmap, limit) {
  const scale = Math.min(3, limit / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  const w = (canvas.width = Math.max(1, Math.round(bitmap.width * scale)));
  const h = (canvas.height = Math.max(1, Math.round(bitmap.height * scale)));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, w, h);
  return { canvas, ctx, w, h };
}

// --- Ölçü satırı okuyucu: yalnızca "en x boy = adet" bilir, el yazısını da okur ---

let netPromise = null;

function getNet() {
  if (!netPromise) {
    netPromise = fetch(`${process.env.PUBLIC_URL}/model/rakam.bin`).then(async (r) => {
      if (!r.ok) throw new Error('model yok');
      return loadNet(await r.arrayBuffer());
    });
    netPromise.catch(() => { netPromise = null; });
  }
  return netPromise;
}

function turn({ gray, w, h }) {
  const out = new Uint8ClampedArray(gray.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[x * h + h - 1 - y] = gray[y * w + x];
  return { gray: out, w: h, h: w };
}

async function readHandwriting(bitmap, onProgress) {
  const net = await getNet();
  const { ctx, w, h } = draw(bitmap, 1600);
  const px = ctx.getImageData(0, 0, w, h).data;
  const gray = new Uint8ClampedArray(w * h);
  for (let i = 0; i < gray.length; i++) gray[i] = 0.3 * px[i * 4] + 0.59 * px[i * 4 + 1] + 0.11 * px[i * 4 + 2];

  // Telefon yere bakarken resim yan dönebiliyor: düz okunamazsa çevirip dene
  let image = { gray, w, h };
  let best = [];
  for (let side = 0; side < 4; side++) {
    const rows = await readLines(net, image.gray, image.w, image.h, (p) => onProgress((side + p) / (side + 1)));
    const sure = (list) => list.filter((r) => r.emin).length;
    if (sure(rows) > sure(best) || (side === 0 && rows.length)) best = rows;
    if (sure(best) > 0) break;
    image = turn(image);
  }
  return best;
}

// --- Basılı yazı ve tablolar için Tesseract ---

// Gölgeyi siler, tablo çizgilerini temizler, yazıyı okunacak boya getirir.
function prepare(bitmap) {
  const { canvas, ctx, w, h } = draw(bitmap, 2200);
  const image = ctx.getImageData(0, 0, w, h);
  const px = image.data;
  const gray = new Uint8ClampedArray(w * h);
  let sum = 0;
  for (let i = 0; i < gray.length; i++) {
    gray[i] = 0.3 * px[i * 4] + 0.59 * px[i * 4 + 1] + 0.11 * px[i * 4 + 2];
    sum += gray[i];
  }
  if (sum / gray.length < 110) for (let i = 0; i < gray.length; i++) gray[i] = 255 - gray[i];

  // Her noktayı çevresinin ortalamasına oranla: kağıttaki gölge kaybolur
  const integral = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += gray[y * w + x];
      integral[(y + 1) * (w + 1) + x + 1] = integral[y * (w + 1) + x + 1] + row;
    }
  }
  const r = Math.round(Math.max(w, h) / 40);
  const clean = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const mean = (integral[y1 * (w + 1) + x1] - integral[y0 * (w + 1) + x1]
        - integral[y1 * (w + 1) + x0] + integral[y0 * (w + 1) + x0]) / ((y1 - y0) * (x1 - x0));
      const ratio = gray[y * w + x] / Math.max(1, mean);
      clean[y * w + x] = Math.min(1, Math.max(0, (ratio - 0.45) / 0.45)) * 255;
    }
  }

  // Yazıdan çok daha uzun düz çizgiler tablo çizgisidir
  const erase = [];
  const scan = (outer, inner, at, minRun) => {
    for (let a = 0; a < outer; a++) {
      let run = 0;
      for (let b = 0; b <= inner; b++) {
        if (b < inner && clean[at(a, b)] < 150) run++;
        else {
          if (run >= minRun) for (let k = b - run; k < b; k++) erase.push(at(a, k));
          run = 0;
        }
      }
    }
  };
  scan(h, w, (y, x) => y * w + x, Math.round(w / 6));
  scan(w, h, (x, y) => y * w + x, Math.round(h / 6));
  for (const i of erase) clean[i] = 255;

  for (let i = 0; i < clean.length; i++) {
    px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = clean[i];
    px[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

let workerPromise = null;
let report = () => {};

function getWorker() {
  if (!workerPromise) {
    const base = `${window.location.origin}${process.env.PUBLIC_URL}/ocr`;
    workerPromise = createWorker('eng', 1, {
      workerPath: `${base}/worker.min.js`,
      corePath: `${base}/tesseract-core-simd-lstm.wasm.js`,
      langPath: base,
      logger: (m) => m.status === 'recognizing text' && report(m.progress),
    });
    workerPromise.catch(() => { workerPromise = null; });
  }
  return workerPromise;
}

/** Resimdeki ölçüleri okur. */
export async function readPhoto(file, onProgress) {
  const bitmap = await open(file);
  try {
    let rows = [];
    try {
      rows = await readHandwriting(bitmap, onProgress);
    } catch (e) {
      console.warn('El yazısı okuyucu çalışmadı', e);
    }
    const mine = {
      rows: rows.map(({ en, boy, adet, emin, kaynak }) => ({ en, boy, adet, emin, kaynak })),
      unit: guessUnit(rows),
      text: rows.map((r) => r.kaynak).join('\n'),
    };
    // Satırlarda yazı ya da çarpısız sütun varsa başlık, birim ve "adet" sözü önemlidir; onları Tesseract okur
    const plain = rows.some((r) => r.emin) && rows.every((r) => /^#*[\d.]+x[^# ]+$/.test(r.text));
    if (plain) return mine;

    onProgress(0);
    let printed;
    try {
      printed = await readPrinted(bitmap, onProgress);
    } catch (e) {
      if (rows.length) return mine;
      throw e;
    }
    const sure = (r) => r.rows.filter((x) => x.emin).length;
    return sure(printed) > 0 && sure(printed) >= sure(mine) ? printed : rows.length ? mine : printed;
  } finally {
    bitmap.close();
  }
}

async function readPrinted(bitmap, onProgress) {
  const canvas = prepare(bitmap);
  let worker;
  try {
    worker = await getWorker();
  } catch {
    throw new Error('Yazı okuma dosyaları yüklenemedi. Sayfayı yenileyip tekrar deneyin.');
  }

  // Tek okuma 5 ile 9'u karıştırabiliyor. Yazıyı üç ayrı boyda okuyup oylarız;
  // okumalar tutmazsa satır "emin değil" diye işaretlenir.
  const passes = [];
  const read = async (image, mode) => {
    report = (p) => onProgress(Math.min(1, (passes.length + p) / 4));
    await worker.setParameters({ tessedit_pageseg_mode: mode });
    const { data } = await worker.recognize(image, { rotateAuto: true }, { text: true, blocks: true });
    const lines = (data.blocks || []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
    const heights = lines.flatMap((l) => l.words)
      .filter((word) => /\d/.test(word.text)).map((word) => word.bbox.y1 - word.bbox.y0).sort((a, b) => a - b);
    passes.push({
      ...parseOlculer(lines.map((l) => ({ text: l.text.trim(), confidence: l.confidence }))),
      text: lines.map((l) => l.text.trim()).join('\n'),
    });
    return heights[Math.floor(heights.length / 2)] || 0;
  };

  const height = await read(canvas, '6');
  const sizes = height ? [30, 42, 24] : [];
  for (const size of sizes) await read(resize(canvas, size / height), size === 42 ? '4' : '6');
  if (!height) await read(canvas, '4');
  return vote(passes);
}

function resize(canvas, scale) {
  const small = document.createElement('canvas');
  const pad = 20; // kenara yapışık yazı okunmuyor
  small.width = Math.max(1, Math.round(canvas.width * scale)) + 2 * pad;
  small.height = Math.max(1, Math.round(canvas.height * scale)) + 2 * pad;
  const ctx = small.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, small.width, small.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(canvas, pad, pad, small.width - 2 * pad, small.height - 2 * pad);
  return small;
}
