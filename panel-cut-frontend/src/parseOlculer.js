// Resimden okunan yazıdaki ölçüleri { en, boy, adet } satırlarına çevirir.

const NUM = '\\d+(?:[.,]\\d+)?';
const PAIR = new RegExp(`(${NUM})\\s*x\\s*(${NUM})(?:\\s*x\\s*(${NUM}))?`, 'g');
const COUNT_WORD = '(?:adet|adt|ad|tane|pcs)(?![a-zçğıöşü])\\.?';

const toNumber = (text) => {
  // 2.800 binlik ayırıcıdır, 59,5 ondalıktır
  if (/^\d{1,2}\.\d{3}$/.test(text)) return Number(text.replace('.', ''));
  return Number(text.replace(',', '.'));
};

const isCount = (n) => Number.isInteger(n) && n >= 1 && n <= 999;
const isSize = (n) => n >= 3 && n <= 6000;

function normalize(line) {
  return line
    .replace(/[×✕✖*хХ]/g, 'x')
    // Rakamla karışan harfler: 6OO -> 600, 7l0 -> 710
    .replace(/[0-9OolI|]{2,}/g, (t) => (/\d/.test(t) ? t.replace(/[Oo]/g, '0').replace(/[lI|]/g, '1') : t))
    .toLocaleLowerCase('tr')
    .replace(/(\d)\s*(?:mm|cm)(?![a-zçğıöşü])/g, '$1 ')
    .replace(/[|[\]{}]/g, ' ');
}

// Sütun başlığı: "En Boy Adet" sırasını öğren
function readHeader(line) {
  const columns = [];
  for (const word of line.match(/[a-zçğıöşü]+/g) || []) {
    if (/^(en|eni|gen|geni[sş]li[kğ]i?|width)$/.test(word)) columns.push('en');
    else if (/^(boy|boyu|uzunluk|y[uü]kseklik|height|length)$/.test(word)) columns.push('boy');
    else if (/^(adet|adedi|adt|ad|miktar|say[ıi]|qty)$/.test(word)) columns.push('adet');
    else if (/^(kal[ıi]nl[ıi]k|kal)$/.test(word)) columns.push('diger');
  }
  return columns.includes('en') && columns.includes('boy') ? columns : null;
}

// Üçlü sayıda adet genelde sondadır; başta ise "2 x 600 x 720" gibi yazılmıştır
export function fromThree(a, b, c) {
  if (a <= 50 && c > 50 && isCount(a)) return { en: b, boy: c, adet: a };
  return { en: a, boy: b, adet: isCount(c) ? c : 1 };
}

function findCount(text) {
  const before = text.match(new RegExp(`(\\d+)\\s*${COUNT_WORD}`));
  if (before) return Number(before[1]);
  const after = text.match(new RegExp(`(?:^|[^a-zçğıöşü])${COUNT_WORD}\\s*[:=-]?\\s*(\\d+)`));
  return after ? Number(after[1]) : null;
}

/**
 * @param {Array<string | {text: string, confidence?: number}>} lines
 * @returns {{ rows: Array<{en:number, boy:number, adet:number, emin:boolean, kaynak:string}>, unit: 'mm'|'cm' }}
 */
export function parseOlculer(lines) {
  const rows = [];
  let header = null;
  let said = null;

  for (const item of lines) {
    const source = typeof item === 'string' ? item : item.text;
    const confidence = typeof item === 'string' ? 100 : item.confidence ?? 100;
    const unitWord = source.match(/(?:^|[\s\d(])(mm|cm)(?![a-z])/i);
    if (unitWord && !said) said = unitWord[1].toLowerCase();

    const line = normalize(source);
    const add = (en, boy, adet, lead = null) => {
      if (isSize(en) && isSize(boy))
        rows.push({ en, boy, adet, lead, emin: confidence >= 75, kaynak: source.trim() });
    };

    const pairs = [...line.matchAll(PAIR)];
    if (pairs.length > 0) {
      pairs.forEach((m, i) => {
        const start = i === 0 ? 0 : pairs[i - 1].index + pairs[i - 1][0].length;
        const end = m.index + m[0].length;
        const before = line.slice(start, m.index);
        const after = line.slice(end, i + 1 < pairs.length ? pairs[i + 1].index : undefined);
        let [en, boy, third] = [toNumber(m[1]), toNumber(m[2]), m[3] && toNumber(m[3])];
        let adet = findCount(after) ?? (i === 0 ? findCount(before) : null);
        let lead = null;
        if (third !== undefined) {
          const three = fromThree(en, boy, third);
          if (adet === null) ({ en, boy, adet } = three);
        }
        if (adet === null) {
          const next = after.match(/^[\s=:/\-–—>,.;(]*(\d+)(?![\d.,]*\d)/);
          if (next && isCount(Number(next[1]))) adet = Number(next[1]);
        }
        if (adet === null && i === 0) {
          const first = before.match(/^\D{0,2}(\d{1,3})\s*[).:\-–]?\s*$/);
          if (first) lead = Number(first[1]);
        }
        add(en, boy, adet, lead);
      });
      continue;
    }

    const columns = readHeader(line);
    if (columns) {
      header = columns;
      continue;
    }

    const numbers = (line.match(new RegExp(NUM, 'g')) || []).map(toNumber);
    if (header && numbers.length >= header.length) {
      const values = numbers.slice(-header.length);
      const adet = header.includes('adet') ? values[header.indexOf('adet')] : 1;
      if (isCount(adet)) add(values[header.indexOf('en')], values[header.indexOf('boy')], adet);
    } else if (numbers.length >= 3) {
      const { en, boy, adet } = fromThree(...numbers.slice(-3));
      if (en >= 10 && boy >= 10) add(en, boy, adet);
    } else if (numbers.length === 2 && numbers.every((n) => n >= 10)) {
      add(numbers[0], numbers[1], null);
    }
  }

  // Baştaki sayılar 1, 2, 3... diye gidiyorsa sıra numarasıdır, değilse adettir
  const leads = rows.filter((r) => r.lead !== null);
  const numbered = leads.length > 1 && leads.every((r, i) => i === 0 || r.lead === leads[i - 1].lead + 1);
  const result = rows.map(({ lead, ...r }) => ({ ...r, adet: r.adet ?? (!numbered && lead ? lead : 1) }));

  return { rows: result, unit: said || guessUnit(result) };
}

/** Birim yazılmamışsa: en büyük ölçü 300'ü geçmiyorsa cm'dir. */
export function guessUnit(rows) {
  const biggest = Math.max(0, ...rows.flatMap((r) => [r.en, r.boy]));
  return biggest > 0 && biggest <= 300 ? 'cm' : 'mm';
}

const mostCommon = (values) => {
  const counts = new Map();
  values.forEach((v) => counts.set(v, (counts.get(v) || 0) + 1));
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
};

/** Aynı resmin birkaç okumasını birleştirir; okumaların tutmadığı satırlar emin: false olur. */
export function vote(passes) {
  const most = Math.max(...passes.map((p) => p.rows.length));
  const full = passes.filter((p) => p.rows.length === most);
  const agreed = full.length * 2 > passes.length; // satır sayısında çoğunluk var mı
  const rows = full[0].rows.map((row, i) => {
    const result = { ...row, emin: agreed && full.some((p) => p.rows[i].emin) };
    for (const field of ['en', 'boy', 'adet']) {
      const [value, count] = mostCommon(full.map((p) => p.rows[i][field]));
      result[field] = value;
      if (count < full.length || full.length < 2) result.emin = false;
    }
    return result;
  });
  return { rows, unit: mostCommon(full.map((p) => p.unit))[0], text: full[0].text };
}
