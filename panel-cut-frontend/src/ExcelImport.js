import React, { useEffect, useState } from 'react';
import { readKesimListesi } from './kesimListesi';
import { show } from './birim';

// Dosyadaki malzemeleri gösterir, seçilenleri listeye ekler.
const ExcelImport = ({ file, unit, hasParts, theme, styles, onClose, onAccept }) => {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [chosen, setChosen] = useState({});
  const [useSheet, setUseSheet] = useState(true);
  const [replace, setReplace] = useState(false);

  useEffect(() => {
    let active = true;
    setList(null);
    setError('');
    readKesimListesi(file)
      .then((result) => {
        if (!active) return;
        setList(result);
        setChosen(Object.fromEntries(result.groups.map((g) => [g.key, g.levha])));
      })
      .catch((e) => active && setError(e.message || 'Dosya okunamadı.'));
    return () => { active = false; };
  }, [file]);

  const groups = list ? list.groups.filter((g) => chosen[g.key]) : [];
  const total = (g) => g.parts.reduce((sum, p) => sum + p.adet, 0);
  const count = groups.reduce((sum, g) => sum + total(g), 0);
  const accept = () => onAccept({
    parts: groups.flatMap((g) => g.parts.map((p) => ({ width: p.en, height: p.boy, count: p.adet, material: g.malzeme }))),
    sheet: useSheet ? list.sheet : null,
    replace: hasParts && replace,
  });

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '10px' }}>
      <div role="dialog" aria-label="Excel'den kesim listesi ekle" style={{ background: theme.panelBg, color: theme.text, borderRadius: '8px', width: '100%', maxWidth: '640px', maxHeight: '100%', overflowY: 'auto', padding: '16px', boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0 }}>Excel'den kesim listesi ekle</h3>
          <button onClick={onClose} style={{ ...styles.button, backgroundColor: '#6c757d' }}>Kapat</button>
        </div>
        <p style={{ fontSize: '13px', color: theme.textMuted, overflowWrap: 'anywhere' }}>{file.name}</p>
        {error && <p role="alert" style={{ color: '#dc3545' }}>{error}</p>}
        {!list && !error && <p>Dosya okunuyor…</p>}
        {list && (
          <>
            <p>Eklenecek malzemeleri seçin. Her malzeme ayrı tabakalardan kesilir.</p>
            {list.groups.map((g) => (
              <div key={g.key} style={{ border: `1px solid ${theme.panelBorder}`, borderRadius: '4px', padding: '8px 10px', marginBottom: '6px' }}>
                <label style={{ cursor: 'pointer', fontWeight: 600 }}>
                  <input type="checkbox" checked={!!chosen[g.key]} onChange={(e) => setChosen({ ...chosen, [g.key]: e.target.checked })} />
                  {' '}{g.malzeme || 'Malzeme yazılmamış'} ({total(g)} parça)
                </label>
                {!g.levha && <div style={{ fontSize: '13px', color: theme.textMuted }}>Cam, ayna veya tezgah: levhadan kesilmediği için seçilmedi.</div>}
                <details style={{ fontSize: '13px', marginTop: '4px' }}>
                  <summary>Ölçüler (en x boy)</summary>
                  {g.parts.map((p) => (
                    <div key={`${p.en}x${p.boy}`}>{p.adet} adet - {show(p.en, unit)}x{show(p.boy, unit)} {unit}{p.adlar.length > 0 && ` · ${p.adlar.join(', ')}`}</div>
                  ))}
                </details>
              </div>
            ))}
            {list.problems.length > 0 && (
              <div role="alert" style={{ backgroundColor: '#fff3cd', color: '#664d03', padding: '8px 10px', borderRadius: '4px', marginBottom: '8px', fontSize: '13px' }}>
                Okunamayan satırlar eklenmeyecek:
                {list.problems.map((p) => <div key={p}>{p}</div>)}
              </div>
            )}
            {list.sheet && (
              <label style={{ display: 'block', margin: '10px 0', cursor: 'pointer' }}>
                <input type="checkbox" checked={useSheet} onChange={(e) => setUseSheet(e.target.checked)} />
                {' '}Tabaka ölçüsünü dosyadan al: {show(list.sheet.long, unit)}x{show(list.sheet.short, unit)} {unit}
              </label>
            )}
            {hasParts && (
              <label style={{ display: 'block', margin: '10px 0', cursor: 'pointer' }}>
                <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
                {' '}Önce listedeki parçaları sil
              </label>
            )}
            <button onClick={accept} disabled={count === 0} style={{ ...styles.button, width: '100%', backgroundColor: count ? '#28a745' : theme.panelBorder }}>
              {count} parçayı ekle ve hesapla
            </button>
          </>
        )}
      </div>
    </div>
  );
};

export default ExcelImport;
