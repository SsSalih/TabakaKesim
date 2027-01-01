import { render, screen, fireEvent } from '@testing-library/react';
import PhotoImport from './PhotoImport';
import { readPhoto } from './ocr';

jest.mock('./ocr', () => ({ readPhoto: jest.fn() }));

test('net okunamayan satır dolu gelir, sarı kalır ve kullanıcı uyarılır', async () => {
  URL.createObjectURL = () => 'blob:x';
  URL.revokeObjectURL = () => {};
  readPhoto.mockResolvedValue({
    unit: 'cm', text: '', rows: [
      { en: 70, boy: 70, adet: 5, emin: true, kaynak: '70x70=5' },
      { en: 54.5, boy: 39.5, adet: 2, emin: false, kaynak: '54.5x39.5=2' },
    ],
  });
  const onAccept = jest.fn();
  const file = new File(['x'], 'liste.jpg');
  render(<PhotoImport file={file} onClose={() => {}} onAccept={onAccept} />);

  expect(await screen.findByRole('status')).toHaveTextContent('1 satır net okunamadı (2. satır)');
  const en = screen.getAllByLabelText('En');
  expect(en[1]).toHaveValue(54.5);
  // eslint-disable-next-line testing-library/no-node-access
  expect(en.map((x) => x.closest('.ocr-row').dataset.emin)).toEqual(['true', 'false']);

  window.confirm = jest.fn(() => false);
  fireEvent.click(screen.getByText('Listeye ekle ve hesapla'));
  expect(window.confirm).toHaveBeenCalled();
  expect(onAccept).not.toHaveBeenCalled();

  // Kullanıcı düzeltince uyarı kalkar
  fireEvent.change(en[1], { target: { value: '54.2' } });
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('Listeye ekle ve hesapla'));
  expect(onAccept).toHaveBeenCalledWith([{ width: 700, height: 700, count: 5 }, { width: 542, height: 395, count: 2 }]);
});
