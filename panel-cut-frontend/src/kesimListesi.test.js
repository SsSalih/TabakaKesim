import { parseCsv, parseKesimListesi } from './kesimListesi';

const CSV = `\uFEFFTabaka ölçüsü (m);2,10;2,80

TABAKALAR
Malzeme;Tabaka adedi;Net m²;Kenar bandı (m)
Gövde – Mat Beyaz 18 mm;1;1,20;3

HIRDAVAT
Grup;Malzeme;Miktar;Birim
Menteşe;Düz menteşe;4;adet

MODÜLLER – EN SAĞDAKİNDEN SOLA (ölçüler m)

1. modül;Alt dolap;0,600 × 0,720 × 0,560 m;"not; ""özel"""
Parça no;Parça;Malzeme;Boy (m);En (m);Adet;Bantlı boy kenarı;Bantlı en kenarı;Not
1;Yan;Gövde – Mat Beyaz 18 mm;0,720;0,560;2;1;0;
2;Arkalık;Arkalık – Mat Beyaz 8 mm;0,700;0,580;1;0;0;
;Cam;Temper cam;0,500;0,400;1;;;

2. modül;Davlumbaz;0,600 × 0,400 × 0,300 m;
Bu modülde kesilecek levha yok

3. modül;Alt dolap;0,600 × 0,720 × 0,560 m;
Parça no;Parça;Malzeme;Boy (m);En (m);Adet;Bantlı boy kenarı;Bantlı en kenarı;Not
1;Yan;Gövde – Mat Beyaz 18 mm;0,720;0,560;2;1;0;
3;Raf;Gövde – Mat Beyaz 18 mm;0,564;bozuk;1;0;0;
`.replace(/\n/g, '\r\n');

test('çizim uygulamasının listesi malzemeye göre toplanır', () => {
  const { groups, sheet, problems } = parseKesimListesi(parseCsv(CSV));
  expect(sheet).toEqual({ long: 2800, short: 2100 });
  expect(groups.map((g) => [g.malzeme, g.levha, g.parts.map((p) => [p.en, p.boy, p.adet])])).toEqual([
    ['Gövde – Mat Beyaz 18 mm', true, [[560, 720, 4]]],
    ['Arkalık – Mat Beyaz 8 mm', true, [[580, 700, 1]]],
    ['Temper cam', false, [[400, 500, 1]]],
  ]);
  expect(problems).toHaveLength(1);
  expect(problems[0]).toContain('bozuk');
});

test('Excel sayıları ve başlıksız birim', () => {
  const parts = (grid) => parseKesimListesi(grid).groups[0].parts.map((p) => [p.en, p.boy, p.adet]);
  expect(parts([['Boy (m)', 'En (m)', 'Adet'], [0.72, 0.5605, 2]])).toEqual([[560.5, 720, 2]]);
  expect(parts([['Boy (m)', 'En (m)', 'Adet'], [720, 560, 2]])).toEqual([[560, 720, 2]]);
  expect(parts([['En', 'Boy', 'Adet'], [60, 72.5, 1]])).toEqual([[600, 725, 1]]);
  expect(parts([['En', 'Boy'], [600, 1725]])).toEqual([[600, 1725, 1]]);
});
