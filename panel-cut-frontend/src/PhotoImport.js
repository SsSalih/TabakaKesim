import React, { useEffect, useState } from 'react';
import { readPhoto } from './ocr';

// Resmi okur, bulunan ölçüleri düzeltilebilir liste olarak gösterir.
const PhotoImport = ({ file, theme, styles, isMobile, onClose, onAccept }) => {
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
  const accept = () => onAccept(rows.map((r) => ({
    width: Math.round(Number(r.en) * factor * 10) / 10,
    height: Math.round(Number(r.boy) * factor * 10) / 10,
    count: Number(r.adet),
  })));

  const cell = { ...styles.input, padding: '6px' };
  const grid = { display: 'grid', gridTemplateColumns: '1fr 1fr 64px 36px', gap: '6px', alignItems: 'center' };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '10px' }}>
      <div role="dialog" aria-label="Resimden ölçü oku" style={{ background: theme.panelBg, color: theme.text, borderRadius: '8px', width: '100%', maxWidth: '1000px', maxHeight: '100%', overflowY: 'auto', padding: '16px', boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0 }}>Resimden ölçü oku</h3>
          <button onClick={onClose} style={{ ...styles.button, backgroundColor: '#6c757d' }}>Kapat</button>
        </div>

        <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', gap: '16px', marginTop: '12px' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            {url && <img src={url} alt="Seçilen ölçü listesi" style={{ width: '100%', maxHeight: isMobile ? '35vh' : '65vh', objectFit: 'contain', background: '#8882' }} />}
          </div>

          <div style={{ flex: 1, minWidth: 0 }}>
            {error && <p role="alert" style={{ color: '#dc3545' }}>{error}</p>}
            {!rows && !error && (
              <>
                <p>Yazılar okunuyor… %{Math.round(progress * 100)}</p>
                <progress value={progress} max="1" style={{ width: '100%' }} />
              </>
            )}
            {rows && (
              <>
                <p style={{ marginTop: 0 }}>
                  {rows.length > 0
                    ? `${rows.length} ölçü bulundu. Kesmeden önce resimle tek tek karşılaştırın, yanlış varsa düzeltin.`
                    : 'Ölçü bulunamadı. Daha yakından ve net çekilmiş bir resim deneyin veya elle ekleyin.'}
                </p>
                <div style={{ display: 'flex', gap: '8px', marginBottom: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <label>Birim{' '}
                    <select value={unit} onChange={(e) => setUnit(e.target.value)} style={{ ...styles.input, width: 'auto' }}>
                      <option value="mm">mm</option>
                      <option value="cm">cm</option>
                    </select>
                  </label>
                  <button onClick={swap} style={{ ...styles.button, padding: '8px 10px', backgroundColor: '#6c757d' }}>En ⇄ Boy değiştir</button>
                </div>
                <div style={{ ...grid, fontSize: '13px', color: theme.textMuted, marginBottom: '4px' }}>
                  <span>En ({unit})</span><span>Boy ({unit})</span><span>Adet</span><span />
                </div>
                {rows.map((r) => (
                  <div key={r.key} title={r.kaynak && `Okunan: ${r.kaynak}`} data-emin={r.emin} style={{ ...grid, marginBottom: '6px', outline: r.emin ? 'none' : '2px solid #ffc107', borderRadius: '4px' }}>
                    <input aria-label="En" type="number" value={r.en} onChange={(e) => change(r.key, 'en', e.target.value)} style={cell} />
                    <input aria-label="Boy" type="number" value={r.boy} onChange={(e) => change(r.key, 'boy', e.target.value)} style={cell} />
                    <input aria-label="Adet" type="number" value={r.adet} onChange={(e) => change(r.key, 'adet', e.target.value)} style={cell} />
                    <button aria-label="Satırı sil" onClick={() => setRows(rows.filter((x) => x.key !== r.key))} style={{ ...styles.button, padding: '6px', backgroundColor: '#dc3545' }}>×</button>
                  </div>
                ))}
                {rows.some((r) => !r.emin) && <p style={{ fontSize: '13px' }}>Sarı çerçeveli satırlar net okunamadı, özellikle kontrol edin.</p>}
                <button onClick={addRow} style={{ ...styles.button, backgroundColor: '#6c757d', width: '100%', marginBottom: '8px' }}>Satır ekle</button>
                <button onClick={accept} disabled={!ready} style={{ ...styles.button, backgroundColor: ready ? '#28a745' : theme.panelBorder, width: '100%' }}>Listeye ekle ve hesapla</button>
                <details style={{ marginTop: '10px', fontSize: '13px' }}>
                  <summary>Okunan yazının tamamı</summary>
                  <pre style={{ whiteSpace: 'pre-wrap' }}>{text}</pre>
                </details>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default PhotoImport;
