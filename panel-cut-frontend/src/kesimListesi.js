// Mobilya çizim uygulamasının kesim listesini (CSV veya Excel) okur.
// "Boy" ve "En" başlığı olan her tabloyu tanır; bütün ölçüler mm olarak döner.

const plain = (cell) => String(cell ?? '').trim().toLocaleLowerCase('tr');
const unitOf = (text) => (text.match(/\((mm|cm|m)\)/) || [])[1] || null;

const COLUMNS = {
  boy: /^(boy|boyu|uzunluk|yükseklik)$/,
  en: /^(en|eni|genişlik)$/,
  adet: /^(adet|adedi|miktar)$/,
  malzeme: /^(malzeme|levha|renk)$/,
  parca: /^(parça|parça adı|ad|açıklama)$/,
  kod: /^(parça no|no|kod)$/,
};

export function toNumber(cell) {
  if (typeof cell === 'number') return Number.isFinite(cell) ? cell : null;
  let text = String(cell ?? '').trim();
  if (text.includes(',')) text = text.replace(/\./g, '').replace(',', '.');
  return /^\d+(\.\d+)?$/.test(text) ? Number(text) : null;
}

function readHeader(row) {
  const header = { unit: null };
  row.forEach((cell, i) => {
    const text = plain(cell);
    const name = text.replace(/\((mm|cm|m)\)/, '').trim();
    for (const [key, pattern] of Object.entries(COLUMNS)) {
      if (header[key] === undefined && pattern.test(name)) {
        header[key] = i;
        if (key === 'boy' || key === 'en') header.unit = header.unit || unitOf(text);
      }
    }
  });
  return header.boy !== undefined && header.en !== undefined ? header : null;
}

const MM = { mm: 1, cm: 10, m: 1000 };
// Excel'in yerel ayarı "0,720" yazısını 720 sayısına çevirebilir: 20 metreden büyükse değer zaten mm'dir
const toMm = (value, unit) => Math.round((unit === 'm' && value > 20 ? value : value * MM[unit]) * 10) / 10;

export function parseKesimListesi(grid) {
  const found = [];
  const problems = [];
  let header = null;
  let sheet = null;

  grid.forEach((row, index) => {
    const first = plain(row[0]);
    if (first.startsWith('tabaka ölçüsü')) {
      const [a, b] = [toNumber(row[1]), toNumber(row[2])];
      const unit = unitOf(first) || 'm';
      if (a > 0 && b > 0) sheet = { long: toMm(Math.max(a, b), unit), short: toMm(Math.min(a, b), unit) };
      return;
    }
    const next = readHeader(row);
    if (next) {
      header = next;
      return;
    }
    if (!header) return;

    const boy = toNumber(row[header.boy]);
    const en = toNumber(row[header.en]);
    if (boy === null && en === null) return; // başlık, boş satır, toplam
    const adet = header.adet === undefined ? 1 : toNumber(row[header.adet]);
    if (!(boy > 0 && en > 0 && adet >= 1 && Number.isInteger(adet))) {
      problems.push(`${index + 1}. satır: ${row.filter((c) => c !== null && c !== '').join(' ')}`);
      return;
    }
    found.push({
      boy, en, adet,
      unit: header.unit,
      malzeme: header.malzeme === undefined ? '' : String(row[header.malzeme] ?? '').trim(),
      parca: header.parca === undefined ? '' : String(row[header.parca] ?? '').trim(),
      // Çizim uygulaması cam, ayna ve tezgaha parça numarası vermez
      levha: header.kod === undefined || plain(row[header.kod]) !== '',
    });
  });

  const biggest = Math.max(0, ...found.filter((f) => !f.unit).flatMap((f) => [f.boy, f.en]));
  const guess = biggest < 10 ? 'm' : biggest <= 300 ? 'cm' : 'mm';

  // Modüllere dağılmış aynı parçalar tek satırda toplanır
  const groups = new Map();
  for (const f of found) {
    const en = toMm(f.en, f.unit || guess);
    const boy = toMm(f.boy, f.unit || guess);
    const groupKey = `${f.levha}|${f.malzeme}`;
    if (!groups.has(groupKey)) groups.set(groupKey, { key: groupKey, malzeme: f.malzeme, levha: f.levha, parts: new Map() });
    const { parts } = groups.get(groupKey);
    const key = `${en}x${boy}`;
    if (!parts.has(key)) parts.set(key, { en, boy, adet: 0, adlar: [] });
    const part = parts.get(key);
    part.adet += f.adet;
    if (f.parca && !part.adlar.includes(f.parca)) part.adlar.push(f.parca);
  }

  return {
    groups: [...groups.values()].map((g) => ({
      ...g,
      parts: [...g.parts.values()].sort((a, b) => b.en - a.en || b.boy - a.boy),
    })).sort((a, b) => b.levha - a.levha),
    sheet,
    problems,
  };
}

/** Tırnaklı hücreleri de bilen CSV okuyucu; ayracı dosyadan anlar. */
export function parseCsv(text) {
  const clean = text.replace(/^\uFEFF/, '');
  const count = (c) => clean.split(c).length;
  const separator = [';', '\t'].sort((a, b) => count(b) - count(a)).find((c) => count(c) > 1) || ',';
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === separator) {
      row.push(cell);
      cell = '';
    } else if (c === '\n') {
      rows.push([...row, cell.replace(/\r$/, '')]);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

function decode(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(buffer);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1254').decode(buffer); // Excel'in eski Türkçe kaydı
  }
}

export async function readKesimListesi(file) {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let grid;
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    try {
      const { default: readExcel } = await import('read-excel-file/universal-single-thread');
      grid = (await readExcel(new Blob([buffer]))).flatMap((s) => s.data);
    } catch {
      throw new Error('Excel dosyası açılamadı. Dosya bozuk veya şifreli olabilir.');
    }
  } else if (bytes[0] === 0xd0 && bytes[1] === 0xcf) {
    throw new Error('Eski .xls biçimi okunamıyor. Excel\'de "Farklı kaydet" ile .xlsx olarak kaydedin.');
  } else {
    grid = parseCsv(decode(buffer));
  }
  const list = parseKesimListesi(grid);
  if (list.groups.length === 0) throw new Error('Dosyada kesim ölçüsü bulunamadı. "Boy" ve "En" başlıklı bir tablo olmalı.');
  return list;
}
