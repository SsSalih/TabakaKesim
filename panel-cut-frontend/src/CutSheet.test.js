import { fireEvent, render, screen } from '@testing-library/react';
import CutSheet from './CutSheet';

jest.mock('react-konva', () => Object.fromEntries(
  ['Stage', 'Layer', 'Rect', 'Line', 'Text', 'Group', 'Arrow'].map((name) => [name, () => null])));

const sheet = (count) => ({
  sheet: { width: 2800, height: 2100 }, layout: [], strips: [], offcuts: [], wastePercent: 5,
  steps: Array.from({ length: count }, (_, i) => (i === 0
    ? { stepNumber: 1, phase: 'start', description: 'Plakayı koy' }
    : { stepNumber: i + 1, phase: 'rip', stripNumber: i, measure: 600, axis: 'y', x1: 0, y1: 0, x2: 1, y2: 0 })),
});

test('biten tabakadan daha az adımlı tabakaya geçilir', () => {
  const next = jest.fn();
  const { rerender } = render(<CutSheet result={sheet(6)} unit="cm" onNextSheet={next} />);
  fireEvent.click(screen.getByText('Bitmiş hali'));
  expect(screen.getByText('Adım 6 / 6')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Sonraki tabaka'));
  expect(next).toHaveBeenCalled();
  rerender(<CutSheet result={sheet(2)} unit="cm" />);
  expect(screen.getByText('Adım 1 / 2')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Sonraki adım'));
  expect(screen.getByText('Kesim bitti')).toBeDisabled();
});
