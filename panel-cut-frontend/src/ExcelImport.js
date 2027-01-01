import React, { useEffect, useState } from 'react';
import { readKesimListesi } from './kesimListesi';
import { show } from './birim';
import Sheet from './Sheet';

// Dosyadaki malzemeleri gösterir, seçilenleri listeye ekler.
const ExcelImport = ({ file, unit, hasParts, onClose, onAccept }) => {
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
    <Sheet title="Excel'den kesim listesi" onClose={onClose}>
        <p className="muted">{file.name}</p>
        {error && <p role="alert" className="alert">{error}</p>}
        {!list && !error && <p>Dosya okunuyor…</p>}
        {list && (
          <>
            <p>Eklenecek malzemeleri seçin. Her malzeme ayrı tabakalardan kesilir.</p>
            {list.groups.map((g) => (
              <div key={g.key} className="card">
                <label className="check">
                  <input type="checkbox" checked={!!chosen[g.key]} onChange={(e) => setChosen({ ...chosen, [g.key]: e.target.checked })} />
                  <span>{g.malzeme || 'Malzeme yazılmamış'}<small>{total(g)} parça</small></span>
                </label>
                {!g.levha && <div className="muted">Cam, ayna veya tezgah: levhadan kesilmediği için seçilmedi.</div>}
                <details>
                  <summary>Ölçüler (en x boy)</summary>
                  {g.parts.map((p) => (
                    <div key={`${p.en}x${p.boy}`}>{p.adet} adet - {show(p.en, unit)}x{show(p.boy, unit)} {unit}{p.adlar.length > 0 && ` · ${p.adlar.join(', ')}`}</div>
                  ))}
                </details>
              </div>
            ))}
            {list.problems.length > 0 && (
              <div role="alert" className="warn">
                Okunamayan satırlar eklenmeyecek:
                {list.problems.map((p) => <div key={p}>{p}</div>)}
              </div>
            )}
            {list.sheet && (
              <label className="check">
                <input type="checkbox" checked={useSheet} onChange={(e) => setUseSheet(e.target.checked)} />
                <span>Tabaka ölçüsünü dosyadan al<small>{show(list.sheet.long, unit)}x{show(list.sheet.short, unit)} {unit}</small></span>
              </label>
            )}
            {hasParts && (
              <label className="check">
                <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
                <span>Önce listedeki parçaları sil</span>
              </label>
            )}
            <button type="button" className="btn primary" onClick={accept} disabled={count === 0}>
              {count} parçayı ekle ve hesapla
            </button>
          </>
        )}
    </Sheet>
  );
};

export default ExcelImport;
