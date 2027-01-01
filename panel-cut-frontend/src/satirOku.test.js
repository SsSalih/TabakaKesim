import { decode, mergeReads } from './satirOku';

const chars = '0123456789.x= #';
// Her karakter için bir dilim, arada boş dilim; '5/6' iki olasılık demektir
const steps = (...tokens) => tokens.flatMap((token) => {
  const row = new Float64Array(chars.length + 1).fill(Math.log(0.001));
  token.split('/').forEach((c, i) => { row[chars.indexOf(c) + 1] = Math.log(i ? 0.4 : 0.59); });
  const blank = new Float64Array(chars.length + 1).fill(Math.log(0.001));
  blank[0] = Math.log(0.98);
  return [row, blank];
});
const read = (...tokens) => {
  const r = decode(steps(...tokens), chars);
  return [r.en, r.boy, r.adet];
};

test('en, boy ve adet ayrılır', () => {
  expect(read(...'210x70=1')).toEqual([210, 70, 1]);
  expect(read(...'55.3x62.8=5')).toEqual([55.3, 62.8, 5]);
  expect(read(...'70x70')).toEqual([70, 70, 1]);
  expect(read(...'60 72 4')).toEqual([60, 72, 4]);
});

test('adet başta yazılmışsa anlaşılır', () => {
  expect(read(...'2x600x720')).toEqual([600, 720, 2]);
});

test('düzene uymayan okuma yerine uyan olasılık seçilir', () => {
  expect(read('4', '2', '2/x', '2', '7', '=', '5')).toEqual([42, 27, 5]);
});

test('ölçü olmayan satır uydurulmaz, bedeli yüksek çıkar', () => {
  expect(decode(steps(...'###'), chars)?.loss ?? 99).toBeGreaterThan(6);
  expect(decode(steps(...'5551234567'), chars)?.loss ?? 99).toBeGreaterThan(6);
});

test('aynı satırın okumaları birleşir, tutmuyorsa işaretlenir', () => {
  const line = (my) => ({ x0: 0, x1: 200, points: [[100, my]], my, size: 20 });
  const r = (en, my, doubt) => ({ en, boy: 70, adet: 1, text: `${en}x70=1`, loss: 0, doubt, hasCount: true, line: line(my) });
  const rows = mergeReads([r(88, 100, 0.01), r(88, 102, 0.02), r(60, 20, 0.01), r(66, 22, 0.02), r(66, 21, 0.03)]);
  expect(rows.map((x) => [x.en, x.emin])).toEqual([[66, false], [88, true]]);
});
