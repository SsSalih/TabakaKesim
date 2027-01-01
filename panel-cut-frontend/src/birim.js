// Ölçüler her yerde mm olarak saklanır; burada yalnızca ekrandaki birime çevrilir.
const KEY = 'birim';
const factor = (unit) => (unit === 'cm' ? 10 : 1);

export const loadUnit = () => {
  try {
    return localStorage.getItem(KEY) === 'mm' ? 'mm' : 'cm';
  } catch {
    return 'cm';
  }
};

export const saveUnit = (unit) => {
  try {
    localStorage.setItem(KEY, unit);
  } catch {
    // Gizli pencerede saklanamayabilir, ayar yine de bu oturumda geçerli
  }
};

// 0,1 mm duyarlık korunur
export const toMm = (value, unit) => Math.round(Number(value) * factor(unit) * 10) / 10;
export const fromMm = (mm, unit) => Math.round((Number(mm) / factor(unit)) * 100) / 100;
export const show = (mm, unit) => String(fromMm(mm, unit)).replace('.', ',');

/** Kesim adımının ekrandaki açıklaması. */
export function describeStep(step, result, unit) {
  const size = (v) => `${show(v, unit)} ${unit}`;
  const n = step.stripNumber;
  const part = result.layout.find((p) => p.finishedAtStep === step.stepNumber && p.stripNumber === n);
  const name = part && `${show(part.en, unit)}x${show(part.boy, unit)}`;
  switch (step.phase) {
    case 'rip':
      return `Dayamayı ${size(step.measure)}'ye ayarla, boydan boya kes: ${n}. bant (${size(step.measure)}) ayrıldı.`;
    case 'cross':
      return `${n}. bandı ${size(step.measure)}'den enlemesine kes: ${name ? `${name} parça hazır.` : 'parça ayrıldı, daraltılacak.'}`;
    case 'trim':
      return `Ayrılan parçayı ${size(step.measure)}'ye daralt: ${name} parça hazır.`;
    default:
      return step.description;
  }
}

/** Sunucu hata yazısındaki 2500x600 gibi mm ölçüleri seçili birime çevirir. */
export const convertMessage = (text, unit) =>
  text.replace(/(\d+(?:,\d+)?)x(\d+(?:,\d+)?)/g, (_, a, b) =>
    `${show(a.replace(',', '.'), unit)}x${show(b.replace(',', '.'), unit)} ${unit}`);
