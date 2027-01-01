import { convertMessage, describeStep, fromMm, loadUnit, toMm } from './birim';

test('varsayılan birim cm', () => expect(loadUnit()).toBe('cm'));

test('çevirme 0,1 mm duyarlığı korur', () => {
  for (const mm of [3, 59.5, 600, 1234.7]) expect(toMm(fromMm(mm, 'cm'), 'cm')).toBe(mm);
  expect(toMm('72.5', 'cm')).toBe(725);
  expect(toMm('725', 'mm')).toBe(725);
});

test('adım ve hata yazıları seçili birimde', () => {
  const result = { layout: [{ en: 600, boy: 725, stripNumber: 1, finishedAtStep: 3 }] };
  expect(describeStep({ phase: 'cross', measure: 725, stripNumber: 1, stepNumber: 3 }, result, 'cm'))
    .toBe("1. bandı 72,5 cm'den enlemesine kes: 60x72,5 parça hazır.");
  expect(describeStep({ phase: 'rip', measure: 600, stripNumber: 1, stepNumber: 2 }, result, 'mm')).toContain("600 mm'ye ayarla");
  expect(convertMessage('sığmayan (en x boy): 2500x600,5.', 'cm')).toBe('sığmayan (en x boy): 250x60,05 cm.');
});
