import React, { useEffect, useState } from 'react';
import { readPhoto } from './ocr';
import Icon from './Icon';
import Sheet from './Sheet';

// Resmi okur, bulunan ölçüleri düzeltilebilir liste olarak gösterir.
const PhotoImport = ({ file, onClose, onAccept }) => {
  const [url, setUrl] = useState(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [rows, setRows] = useState(null);
  const [unit, setUnit] = useState('mm');
  const [text, setText] = useState('');

  useEffect(() => {
    let active = true;
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    setRows(null);
    setError('');
    setProgress(0);
    readPhoto(file, (p) => active && setProgress(p))
      .then((result) => {
        if (!active) return;
        setRows(result.rows.map((r, i) => ({ ...r, key: i })));
        setUnit(result.unit);
        setText(result.text);
      })
      .catch((e) => active && setError(e.message || 'Resim okunamadı.'));
    return () => {
      active = false;
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  const change = (key, field, value) =>
    setRows(rows.map((r) => (r.key === key ? { ...r, [field]: value, emin: true } : r)));
  const swap = () => setRows(rows.map((r) => ({ ...r, en: r.boy, boy: r.en })));
  const addRow = () => setRows([...rows, { key: Date.now(), en: '', boy: '', adet: 1, emin: true, kaynak: '' }]);

  const factor = unit === 'cm' ? 10 : 1;
  const ready = rows && rows.length > 0
    && rows.every((r) => Number(r.en) > 0 && Number(r.boy) > 0 && Number(r.adet) >= 1 && Number.isInteger(Number(r.adet)));
  // Okuyucunun emin olamadığı satırlar: sayı dolu gelir, satır sarı kalır
  const unsure = (rows || []).map((r, i) => (r.emin ? 0 : i + 1)).filter(Boolean);
  const accept = () => {
    if (unsure.length && !window.confirm(`${unsure.length} sarı satır net okunamadı (${unsure.join(', ')}. satır). Resimle karşılaştırdınız mı? Yine de eklensin mi?`)) return;
    onAccept(rows.map((r) => ({
      width: Math.round(Number(r.en) * factor * 10) / 10,
      height: Math.round(Number(r.boy) * factor * 10) / 10,
      count: Number(r.adet),
    })));
  };

  return (
    <Sheet title="Resimden ölçü oku" wide onClose={onClose}>
      <div className="photo">
        {url && <img src={url} alt="Seçilen ölçü listesi" />}
        <div>
          {error && <p role="alert" className="alert">{error}</p>}
          {!rows && !error && (
            <>
              <p>Yazılar okunuyor… %{Math.round(progress * 100)}</p>
              <progress value={progress} max="1" />
            </>
          )}
          {rows && (
            <>
              <p>
                {rows.length > 0
                  ? `${rows.length} ölçü bulundu. Kesmeden önce resimle tek tek karşılaştırın, yanlış varsa düzeltin.`
                  : 'Ölçü bulunamadı. Daha yakından ve net çekilmiş bir resim deneyin veya elle ekleyin.'}
              </p>
              {unsure.length > 0 && (
                <p role="status" className="warn">
                  <strong>{unsure.length} satır net okunamadı ({unsure.join(', ')}. satır).</strong> Sarı satırlardaki sayılar tahmindir, resimle karşılaştırıp düzeltin.
                </p>
              )}
              <div className="photo-tools">
                <div className="segment" role="group" aria-label="Birim">
                  {['mm', 'cm'].map((u) => <button key={u} type="button" aria-pressed={unit === u} onClick={() => setUnit(u)}>{u}</button>)}
                </div>
                <button type="button" className="btn" onClick={swap}><Icon name="swap" />En ve boyu değiştir</button>
              </div>
              <div className="ocr-row muted"><span>En ({unit})</span><span>Boy ({unit})</span><span>Adet</span><span /></div>
              {rows.map((r) => (
                <div key={r.key} className="ocr-row" title={r.kaynak && `Okunan: ${r.kaynak}`} data-emin={r.emin}>
                  <input aria-label="En" type="number" inputMode="decimal" value={r.en} onChange={(e) => change(r.key, 'en', e.target.value)} />
                  <input aria-label="Boy" type="number" inputMode="decimal" value={r.boy} onChange={(e) => change(r.key, 'boy', e.target.value)} />
                  <input aria-label="Adet" type="number" inputMode="numeric" value={r.adet} onChange={(e) => change(r.key, 'adet', e.target.value)} />
                  <button type="button" className="icon-btn danger" aria-label="Satırı sil" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}><Icon name="trash" /></button>
                </div>
              ))}
              <button type="button" className="link" onClick={addRow}>+ Satır ekle</button>
              <button type="button" className="btn primary" onClick={accept} disabled={!ready}>Listeye ekle ve hesapla</button>
              <details>
                <summary>Okunan yazının tamamı</summary>
                <pre>{text}</pre>
              </details>
            </>
          )}
        </div>
      </div>
    </Sheet>
  );
};

export default PhotoImport;
