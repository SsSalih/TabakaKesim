import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from './App';

jest.mock('./CutSheet', () => ({ result }) => <div>fire {result.wastePercent}</div>);
jest.mock('./ocr', () => ({ readPhoto: jest.fn() }));

const reply = (body, ok = true) => Promise.resolve({
  ok, json: () => Promise.resolve(body), text: () => Promise.resolve(String(body)),
});

const addPart = () => {
  fireEvent.change(screen.getByLabelText('Parça eni'), { target: { value: '60' } });
  fireEvent.change(screen.getByLabelText('Parça boyu'), { target: { value: '72' } });
  fireEvent.click(screen.getByText('Ekle'));
};

test('parça eklenir, hesaplanır ve tabaka gösterilir', async () => {
  global.fetch = jest.fn((url) => reply(url.endsWith('calculate') ? [{ wastePercent: 12, layout: [], strips: [], steps: [] }] : []));
  render(<App />);
  addPart();
  fireEvent.click(screen.getByText('Kesim planını çıkar'));
  expect(await screen.findByText('fire 12')).toBeInTheDocument();
  const body = JSON.parse(fetch.mock.calls.find(([u]) => u.endsWith('calculate'))[1].body);
  expect(body.parts).toEqual([{ id: 0, width: 600, height: 720, count: 1, material: null }]);
  expect([body.allowTrim, body.allowRotate]).toEqual([true, false]);
});

test('birim değişince form ve liste çevrilir, seçim hatırlanır', () => {
  global.fetch = jest.fn(() => reply([]));
  render(<App />);
  addPart();
  expect(screen.getByText(/60x72 cm/)).toBeInTheDocument();
  fireEvent.click(screen.getByText('Değiştir'));
  expect(screen.getByDisplayValue('280')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Milimetre'));
  expect(screen.getByText(/600x720 mm/)).toBeInTheDocument();
  expect(screen.getByDisplayValue('2800')).toBeInTheDocument();
  expect(localStorage.getItem('birim')).toBe('mm');
  localStorage.clear();
});

test('sunucunun hata açıklaması gösterilir', async () => {
  global.fetch = jest.fn((url) => (url.endsWith('calculate') ? reply('Tabakaya sığmayan parça var', false) : reply([])));
  render(<App />);
  addPart();
  fireEvent.click(screen.getByText('Kesim planını çıkar'));
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('sığmayan'));
});

test('plan çıkınca plan sekmesi açılır, liste değişince eski olduğu söylenir, geri tuşu listeye döner', async () => {
  global.fetch = jest.fn((url) => reply(url.endsWith('calculate') ? [{ wastePercent: 12, layout: [], strips: [], steps: [] }] : []));
  render(<App />);
  addPart();
  fireEvent.click(screen.getByText('Kesim planını çıkar'));
  await screen.findByText('fire 12');
  const plan = screen.getByRole('button', { name: 'Kesim planı' });
  expect(plan).toHaveAttribute('aria-current', 'page');
  expect(screen.queryByText(/plan eski/)).toBeNull();
  addPart();
  expect(screen.getByText(/plan eski/)).toBeInTheDocument();

  fireEvent.click(screen.getByText('Değiştir'));
  act(() => { expect(window.geriTusu()).toBe(true); });
  expect(screen.queryByRole('dialog')).toBeNull();
  act(() => { expect(window.geriTusu()).toBe(true); });
  expect(plan).not.toHaveAttribute('aria-current');
  expect(window.geriTusu()).toBe(false);
});

test('plan adıyla kaydedilir', async () => {
  global.fetch = jest.fn((url) => reply(/calculate|save/.test(url) ? [{ wastePercent: 12, layout: [], strips: [], steps: [] }] : []));
  render(<App />);
  addPart();
  fireEvent.click(screen.getByText('Kesim planını çıkar'));
  await screen.findByText('fire 12');
  fireEvent.click(screen.getByText('Kaydet'));
  fireEvent.change(screen.getByLabelText('Kayıt adı'), { target: { value: 'Mutfak' } });
  fireEvent.submit(screen.getByLabelText('Kayıt adı'));
  expect(await screen.findByText('Kaydedildi')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByText(/plan eski/)).toBeNull();
});
