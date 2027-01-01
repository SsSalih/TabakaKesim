import { parseOlculer, vote } from './parseOlculer';

const read = (...lines) => parseOlculer(lines).rows.map((r) => [r.en, r.boy, r.adet]);

test.each([
  ['600x720 2 adet', [600, 720, 2]],
  ['2 adet 600 x 720', [600, 720, 2]],
  ['600 X 720 = 4', [600, 720, 4]],
  ['600*720*3', [600, 720, 3]],
  ['60 × 72,5 - 2 ad.', [60, 72.5, 2]],
  ['4 x 600 x 720', [600, 720, 4]],
  ['Yan dikme 600x720x18 2 adet', [600, 720, 2]],
  ['600x720 adet: 5', [600, 720, 5]],
  ['60cm x 72cm 2 adet', [60, 72, 2]],
  ['6OOx72O (3)', [600, 720, 3]],
  ['600x720', [600, 720, 1]],
  ['600 720 2', [600, 720, 2]],
  ['600x2.100 1 adet', [600, 2100, 1]],
])('%s', (line, expected) => expect(read(line)).toEqual([expected]));

test('sıra numarası adet sanılmaz, tek başına baştaki sayı adettir', () => {
  expect(read('1) 600x720', '2) 500x400', '3) 300x300')).toEqual([[600, 720, 1], [500, 400, 1], [300, 300, 1]]);
  expect(read('4 600x720', '2 500x400')).toEqual([[600, 720, 4], [500, 400, 2]]);
});

test('tablo başlığındaki sütun sırasına uyar', () => {
  expect(read('Parça Boy En Adet', 'Raf 1 720 600 2', 'Kapak 800 450 4')).toEqual([[600, 720, 2], [450, 800, 4]]);
});

test('aynı satırdaki iki ölçü ayrılır', () => {
  expect(read('600x720 2 adet   500x800 3 adet')).toEqual([[600, 720, 2], [500, 800, 3]]);
});

test('ölçü olmayan satırlar atlanır', () => {
  expect(read('Mutfak dolabı', 'Tarih 2026', '')).toEqual([]);
});

test('birimi anlar', () => {
  expect(parseOlculer(['60x72 2']).unit).toBe('cm');
  expect(parseOlculer(['60x720 2', '600x720 1']).unit).toBe('mm');
  expect(parseOlculer(['100x200 mm']).unit).toBe('mm');
});

test('okumalar tutmazsa çoğunluk alınır ve satır işaretlenir', () => {
  const pass = (...lines) => ({ ...parseOlculer(lines), text: '' });
  const { rows } = vote([pass('960x780 3', '600x720 1'), pass('560x780 3', '600x720 1'), pass('560x780 3', '600x720 1')]);
  expect(rows.map((r) => [r.en, r.emin])).toEqual([[560, false], [600, true]]);
});

test('satır sayısı tutmazsa hiçbir satıra güvenilmez', () => {
  const pass = (...lines) => ({ ...parseOlculer(lines), text: '' });
  const { rows } = vote([pass('600x720 1', '500x400 1'), pass('600x720 1'), pass('600x720 1')]);
  expect(rows).toHaveLength(2);
  expect(rows.some((r) => r.emin)).toBe(false);
});
