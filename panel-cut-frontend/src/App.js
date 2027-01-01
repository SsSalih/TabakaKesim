import React, { useState, useEffect, useRef } from 'react';
import CutSheet from './CutSheet';
import PhotoImport from './PhotoImport';
import ExcelImport from './ExcelImport';
import Icon from './Icon';
import Sheet, { closeTopSheet } from './Sheet';
import { convertMessage, fromMm, loadUnit, saveUnit, show, toMm } from './birim';
import './App.css';

const TABS = [['parts', 'Parçalar'], ['plan', 'Kesim planı'], ['saved', 'Kayıtlar']];
const EMPTY = { width: '', height: '', count: 1, material: '' };

const loadDark = () => {
  try {
    const saved = localStorage.getItem('tema');
    if (saved) return saved === 'koyu';
  } catch {
    // Saklanan ayar okunamazsa cihazın teması kullanılır
  }
  return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
};

// Planın hangi ölçülerle hesaplandığını karşılaştırmak için
const signature = ({ parts, sheet, allowRotate, allowTrim }) => JSON.stringify([
  parts.map((p) => [Number(p.width), Number(p.height), Number(p.count), p.material || '']),
  Number(sheet.width), Number(sheet.height), Number(sheet.kerfSize), !!allowRotate, !!allowTrim,
]);

const App = () => {
  // --- THEME STATE ---
  const [darkMode, setDarkMode] = useState(loadDark);

  // --- UI STATE ---
  const [tab, setTab] = useState('parts');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [withMaterial, setWithMaterial] = useState(false);
  const [typing, setTyping] = useState(false);
  const [notice, setNotice] = useState('');
  const widthRef = useRef(null);
  const fileRef = useRef(null);
  const [photo, setPhoto] = useState(null);
  const excelRef = useRef(null);
  const [excel, setExcel] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  // --- APP STATE ---
  const [optimizationResult, setOptimizationResult] = useState([]);
  const [activeSheet, setActiveSheet] = useState(0);
  const [planFor, setPlanFor] = useState('');
  const [parts, setParts] = useState([]);
  const [newPart, setNewPart] = useState(EMPTY);
  const [editingId, setEditingId] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyError, setHistoryError] = useState(false);
  const [saveName, setSaveName] = useState("");
  // Formdaki değerler seçili birimde, parça listesi her zaman mm
  const [unit, setUnit] = useState(loadUnit);
  const [sheetWidth, setSheetWidth] = useState(() => fromMm(2800, unit));
  const [sheetHeight, setSheetHeight] = useState(() => fromMm(2100, unit));
  const [kerf, setKerf] = useState(3);
  const [allowRotate, setAllowRotate] = useState(false);
  const [allowTrim, setAllowTrim] = useState(true);

  useEffect(() => {
    document.documentElement.dataset.theme = darkMode ? 'dark' : 'light';
  }, [darkMode]);

  const changeTheme = () => {
    setDarkMode(!darkMode);
    try {
      localStorage.setItem('tema', darkMode ? 'acik' : 'koyu');
    } catch {
      // Saklanamazsa yalnızca bu oturumda geçerli
    }
  };

  // Klavye açılınca ekran daralır: yazılan yere yer kalsın diye alt sekmeler gizlenir
  useEffect(() => {
    let width = window.innerWidth;
    let tallest = window.innerHeight;
    const onResize = () => {
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        tallest = 0;
      }
      tallest = Math.max(tallest, window.innerHeight);
      setTyping(window.innerHeight < tallest * 0.75);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Android uygulamasında geri tuşu önce açık pencereyi kapatır, sonra parça listesine döner
  useEffect(() => {
    window.geriTusu = () => {
      if (closeTopSheet()) return true;
      if (tab === 'parts') return false;
      setTab('parts');
      return true;
    };
    return () => { delete window.geriTusu; };
  }, [tab]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(''), 3000);
    return () => clearTimeout(timer);
  }, [notice]);

  // --- HISTORY LOGIC ---
  useEffect(() => {
    fetchHistory();
  }, []);

  const fetchHistory = () => {
    fetch('/api/Optimization/history')
      .then(res => res.json())
      .then(data => {
        setHistory(data);
        setHistoryError(false);
      })
      .catch(() => setHistoryError(true));
  };

  const loadHistoryItem = (id) => {
    fetch(`/api/Optimization/history/${id}`)
      .then(res => res.json())
      .then(item => {
        if (!item) return;

        const normalizeKeys = (obj) => {
          if (Array.isArray(obj)) return obj.map(v => normalizeKeys(v));
          if (obj !== null && typeof obj === 'object') {
            return Object.keys(obj).reduce((acc, key) => {
              const newKey = key.charAt(0).toLowerCase() + key.slice(1);
              acc[newKey] = normalizeKeys(obj[key]);
              return acc;
            }, {});
          }
          return obj;
        };

        let request = JSON.parse(item.inputJson);
        let result = JSON.parse(item.resultJson);

        request = normalizeKeys(request);
        result = normalizeKeys(result);

        setSheetWidth(fromMm(request.sheet.width, unit));
        setSheetHeight(fromMm(request.sheet.height, unit));
        setKerf(request.sheet.kerfSize);
        setAllowRotate(!!request.allowRotate);
        setAllowTrim(!!request.allowTrim);

        const uiParts = request.parts.map((p, index) => ({
          id: Date.now() + index,
          width: p.width,
          height: p.height,
          count: p.count,
          material: p.material || ''
        }));
        setParts(uiParts);
        handleCancelEdit();

        setMessage('');
        // Eski (karışık yerleşimli) kayıtlar yeni kesim mantığıyla baştan hesaplanır
        if (result.every(r => r.strips)) showResult(result, request);
        else send('calculate', request);
      })
      .catch(() => setMessage('Kayıt açılamadı. Bağlantıyı kontrol edip yeniden deneyin.'));
  };

  const handleDelete = (id) => {
    if (window.confirm("Kaydı silmek istediğinize emin misiniz?")) {
      fetch(`/api/Optimization/history/${id}`, { method: 'DELETE' })
        .then(res => {
          if (!res.ok) throw new Error();
          fetchHistory();
        })
        .catch(() => setMessage('Kayıt silinemedi. Yeniden deneyin.'));
    }
  };

  // --- APP LOGIC ---
  const changeUnit = (next) => {
    const convert = (v) => (v === '' ? '' : fromMm(toMm(v, unit), next));
    setSheetWidth(convert(sheetWidth));
    setSheetHeight(convert(sheetHeight));
    setNewPart({ ...newPart, width: convert(newPart.width), height: convert(newPart.height) });
    setMessage('');
    setUnit(next);
    saveUnit(next);
  };

  const handleSavePart = (e) => {
    e.preventDefault();
    const count = Number(newPart.count);
    if (!(Number(newPart.width) > 0 && Number(newPart.height) > 0 && count >= 1 && Number.isInteger(count))) {
      setMessage('Parçanın enini, boyunu ve adedini yazın.');
      return;
    }
    const part = { ...newPart, width: toMm(newPart.width, unit), height: toMm(newPart.height, unit) };
    if (editingId) {
      setParts(parts.map(p => p.id === editingId ? { ...part, id: editingId } : p));
      handleCancelEdit();
    } else {
      setParts([...parts, { ...part, id: Date.now() }]);
      // Malzeme alanı açıkken aynı malzemeden devam edilir
      setNewPart({ ...EMPTY, material: newPart.material });
    }
    setMessage('');
    widthRef.current.focus();
  };

  const handleEditClick = (part) => {
    setNewPart({ width: fromMm(part.width, unit), height: fromMm(part.height, unit), count: part.count, material: part.material || '' });
    setWithMaterial(!!part.material);
    setEditingId(part.id);
    widthRef.current.focus();
  };

  const handleCancelEdit = () => {
    setNewPart(EMPTY);
    setWithMaterial(false);
    setEditingId(null);
  };

  const stepCount = (by) => setNewPart({ ...newPart, count: Math.max(1, (Math.floor(Number(newPart.count)) || 0) + by) });

  const showResult = (data, request) => {
    setOptimizationResult(data);
    setActiveSheet(0);
    setPlanFor(signature(request));
    setTab('plan');
  };

  const buildRequest = (list, sheet) => ({
    parts: list.map(p => ({
      id: 0,
      width: Number(p.width),
      height: Number(p.height),
      count: Number(p.count),
      material: (p.material || '').trim() || null
    })),
    sheet: {
      width: sheet ? sheet.long : toMm(sheetWidth, unit),
      height: sheet ? sheet.short : toMm(sheetHeight, unit),
      kerfSize: Number(kerf)
    },
    allowRotate,
    allowTrim
  });

  const send = async (action, payload) => {
    setBusy(true);
    setMessage('');
    try {
      const res = await fetch(`/api/Optimization/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const text = await res.text();
        // Sunucunun kendi açıklaması düz yazıdır; JSON ise teknik hatadır
        throw new Error(text && !text.startsWith('{') ? convertMessage(text, unit) : 'Ölçüler hesaplanamadı. Değerleri kontrol edin.');
      }
      showResult(await res.json(), payload.request || payload);
      return true;
    } catch (err) {
      setMessage(err instanceof TypeError ? 'Sunucuya ulaşılamadı.' : err.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const calculate = (list, sheet) => {
    if (list.length === 0) {
      setMessage('Önce parça ekleyin.');
      return;
    }
    send('calculate', buildRequest(list, sheet));
  };

  const handleManualSave = async (e) => {
    e.preventDefault();
    if (!saveName.trim()) return;
    if (await send('save', { name: saveName.trim(), request: buildRequest(parts) })) {
      fetchHistory();
      setSaveName("");
      setSaveOpen(false);
      setNotice('Kaydedildi');
    }
  };

  const handleRemovePart = (id) => {
    setParts(parts.filter(p => p.id !== id));
    if (editingId === id) handleCancelEdit();
  };

  const handleExcelAccept = ({ parts: found, sheet, replace }) => {
    const list = [...(replace ? [] : parts), ...found.map((p, i) => ({ ...p, id: Date.now() + i }))];
    if (replace) handleCancelEdit();
    if (sheet) {
      setSheetWidth(fromMm(sheet.long, unit));
      setSheetHeight(fromMm(sheet.short, unit));
    }
    setParts(list);
    setExcel(null);
    calculate(list, sheet);
  };

  const handleClearParts = () => {
    if (window.confirm('Listedeki bütün parçalar silinsin mi?')) {
      setParts([]);
      handleCancelEdit();
    }
  };

  const handlePhotoAccept = (found) => {
    const list = [...parts, ...found.map((p, i) => ({ ...p, id: Date.now() + i }))];
    setParts(list);
    setPhoto(null);
    calculate(list);
  };

  const total = parts.reduce((sum, p) => sum + Number(p.count), 0);
  const hasPlan = optimizationResult.length > 0;
  const stale = hasPlan && planFor !== signature(buildRequest(parts));
  const alertBox = message && (
    <div role="alert" className="alert">
      <span>{message}</span>
      <button type="button" className="icon-btn" aria-label="Uyarıyı kapat" onClick={() => setMessage('')}><Icon name="close" /></button>
    </div>
  );

  return (
    <div className="app" data-tab={tab} data-typing={typing}>
      <header className="top">
        <img src="/logo.svg" alt="" />
        <h1>Kesimci</h1>
        <button type="button" className="icon-btn" onClick={changeTheme} aria-label={darkMode ? 'Aydınlık görünüme geç' : 'Karanlık görünüme geç'}>
          <Icon name={darkMode ? 'sun' : 'moon'} />
        </button>
      </header>

      <nav className="tabs" aria-label="Bölümler">
        {TABS.map(([key, name]) => (
          <button key={key} type="button" className={`tab-${key}`} aria-current={tab === key ? 'page' : undefined} onClick={() => setTab(key)}>
            <Icon name={key} />
            <span>{name}</span>
            {key === 'parts' && total > 0 && <b className="badge">{total}</b>}
          </button>
        ))}
      </nav>

      <main>
        <section className="pane pane-parts" aria-label="Parçalar">
          <div className="scroll">
            <button type="button" className="sheet-summary" onClick={() => setSettingsOpen(true)}>
              <span>
                <small>Tabaka</small>
                <strong>{String(sheetWidth).replace('.', ',')} x {String(sheetHeight).replace('.', ',')} {unit}</strong>
                <small>Testere {String(kerf).replace('.', ',')} mm{allowRotate && ' · döndürülebilir'}</small>
              </span>
              <span className="change"><Icon name="settings" />Değiştir</span>
            </button>

            <form className="card" noValidate onSubmit={handleSavePart}>
              <h2>{editingId ? 'Parçayı düzenle' : 'Parça ekle'}</h2>
              <div className="pair">
                <label>En ({unit})
                  <input ref={widthRef} aria-label="Parça eni" type="number" inputMode="decimal" step="any" value={newPart.width}
                    onChange={e => setNewPart({ ...newPart, width: e.target.value })} />
                </label>
                <label>Boy ({unit})
                  <input aria-label="Parça boyu" type="number" inputMode="decimal" step="any" value={newPart.height}
                    onChange={e => setNewPart({ ...newPart, height: e.target.value })} />
                </label>
              </div>
              {withMaterial && (
                <label>Malzeme
                  <input type="text" list="materials" placeholder="Örn: Beyaz 18 mm" value={newPart.material}
                    onChange={e => setNewPart({ ...newPart, material: e.target.value })} />
                </label>
              )}
              <datalist id="materials">
                {[...new Set(parts.map(p => p.material).filter(Boolean))].map(m => <option key={m} value={m} />)}
              </datalist>
              <div className="add-row">
                <div className="stepper">
                  <button type="button" aria-label="Adedi azalt" onClick={() => stepCount(-1)}>−</button>
                  <input aria-label="Adet" type="number" inputMode="numeric" value={newPart.count}
                    onChange={e => setNewPart({ ...newPart, count: e.target.value })} />
                  <button type="button" aria-label="Adedi artır" onClick={() => stepCount(1)}>+</button>
                  <span>adet</span>
                </div>
                <button type="submit" className="btn dark">{editingId ? 'Güncelle' : 'Ekle'}</button>
              </div>
              {(!withMaterial || editingId) && (
                <div className="links">
                  {!withMaterial && <button type="button" className="link" onClick={() => setWithMaterial(true)}>+ Malzeme yaz</button>}
                  {editingId && <button type="button" className="link" onClick={handleCancelEdit}>Vazgeç</button>}
                </div>
              )}
            </form>

            <div className="pair imports">
              <button type="button" className="btn" onClick={() => fileRef.current.click()}><Icon name="camera" />Resimden oku</button>
              <button type="button" className="btn" onClick={() => excelRef.current.click()}><Icon name="file" />Excel'den ekle</button>
            </div>
            <input ref={fileRef} type="file" accept="image/*" aria-label="Ölçü listesi resmi" hidden
              onChange={e => {
                if (e.target.files[0]) setPhoto(e.target.files[0]);
                e.target.value = '';
              }} />
            <input ref={excelRef} type="file" accept=".csv,.xlsx,.xls" aria-label="Kesim listesi dosyası" hidden
              onChange={e => {
                if (e.target.files[0]) setExcel(e.target.files[0]);
                e.target.value = '';
              }} />

            {parts.length === 0 ? (
              <p className="empty">Kesilecek parçaları yazın ya da ölçü listesinin resmini çekin.</p>
            ) : (
              <>
                <div className="list-head">
                  <h2>{total} parça</h2>
                  <button type="button" className="link danger" onClick={handleClearParts}>Hepsini sil</button>
                </div>
                <ul className="list">
                  {parts.map(p => (
                    <li key={p.id} className={editingId === p.id ? 'active' : undefined}>
                      <button type="button" className="row" onClick={() => handleEditClick(p)}>
                        <b className="count">{p.count}</b>
                        <span>
                          <strong>{show(p.width, unit)}x{show(p.height, unit)} {unit}</strong>
                          {p.material && <small>{p.material}</small>}
                        </span>
                      </button>
                      <button type="button" className="icon-btn danger" aria-label="Parçayı sil" onClick={() => handleRemovePart(p.id)}><Icon name="trash" /></button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <div className="action">
            <button type="button" className="btn primary" onClick={() => calculate(parts)} disabled={busy || parts.length === 0}>
              {busy ? 'Hesaplanıyor…' : 'Kesim planını çıkar'}
            </button>
          </div>
        </section>

        <section className="pane pane-plan" aria-label="Kesim planı">
          {!hasPlan ? (
            <div className="empty big">
              <Icon name="plan" />
              <p>Henüz kesim planı yok. Parçaları ekleyip "Kesim planını çıkar" düğmesine basın.</p>
              <button type="button" className="btn dark only-phone" onClick={() => setTab('parts')}>Parça ekle</button>
            </div>
          ) : (
            <>
              {stale && (
                <div className="stale">
                  <span>Liste değişti, plan eski.</span>
                  <button type="button" className="btn dark" disabled={busy || parts.length === 0} onClick={() => calculate(parts)}>Yenile</button>
                </div>
              )}
              <div className="plan-head">
                <div className="chips">
                  {optimizationResult.map((r, i) => (
                    <button key={i} type="button" aria-pressed={i === activeSheet} onClick={() => setActiveSheet(i)}>
                      <strong>Tabaka {i + 1}</strong>
                      <small>{r.layout.length} parça{r.material && ` · ${r.material}`}</small>
                    </button>
                  ))}
                </div>
                <button type="button" className="btn" disabled={parts.length === 0} onClick={() => { setMessage(''); setSaveOpen(true); }}><Icon name="saved" />Kaydet</button>
              </div>
              <CutSheet result={optimizationResult[activeSheet]} unit={unit}
                onNextSheet={activeSheet < optimizationResult.length - 1 ? () => setActiveSheet(activeSheet + 1) : undefined} />
            </>
          )}
        </section>

        <section className="pane pane-saved" aria-label="Kayıtlar">
          <div className="scroll">
            <div className="list-head"><h2>Kayıtlar</h2></div>
            {historyError && (
              <div className="empty">
                <p>Kayıtlar alınamadı.</p>
                <button type="button" className="btn" onClick={fetchHistory}>Yeniden dene</button>
              </div>
            )}
            {!historyError && history.length === 0 && <p className="empty">Kayıt yok. Kesim planını çıkarınca "Kaydet" ile saklayabilirsiniz.</p>}
            <ul className="list">
              {history.map(h => (
                <li key={h.id}>
                  <button type="button" className="row" onClick={() => loadHistoryItem(h.id)}>
                    <span>
                      <strong>{h.summary}</strong>
                      {h.date && <small>{new Date(h.date).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })}</small>}
                    </span>
                  </button>
                  <button type="button" className="icon-btn danger" aria-label={`${h.summary} kaydını sil`} onClick={() => handleDelete(h.id)}><Icon name="trash" /></button>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      {!saveOpen && alertBox}
      <div role="status" className="notice">{notice}</div>

      {settingsOpen && (
        <Sheet title="Tabaka ayarları" onClose={() => setSettingsOpen(false)}>
          <div className="segment" role="group" aria-label="Birim">
            {[['cm', 'Santimetre'], ['mm', 'Milimetre']].map(([key, name]) => (
              <button key={key} type="button" aria-pressed={unit === key} onClick={() => unit !== key && changeUnit(key)}>{name}</button>
            ))}
          </div>
          <div className="pair">
            <label>Uzun kenar ({unit})
              <input type="number" inputMode="decimal" step="any" value={sheetWidth} onChange={e => setSheetWidth(e.target.value)} />
            </label>
            <label>Kısa kenar ({unit})
              <input type="number" inputMode="decimal" step="any" value={sheetHeight} onChange={e => setSheetHeight(e.target.value)} />
            </label>
          </div>
          <label>Testere payı (mm)
            <input type="number" inputMode="decimal" min="0" step="0.1" value={kerf} onChange={e => setKerf(e.target.value)} />
          </label>
          <label className="check">
            <input type="checkbox" checked={allowRotate} onChange={e => setAllowRotate(e.target.checked)} />
            <span>Parçalar döndürülebilir<small>Desensiz malzemede fireyi azaltır</small></span>
          </label>
          <label className="check">
            <input type="checkbox" checked={allowTrim} onChange={e => setAllowTrim(e.target.checked)} />
            <span>Bant artığından dar parça çıkar<small>Ek kesim gerektirir</small></span>
          </label>
          <button type="button" className="btn primary" onClick={() => setSettingsOpen(false)}>Tamam</button>
        </Sheet>
      )}
      {saveOpen && (
        <Sheet title="Planı kaydet" onClose={() => setSaveOpen(false)}>
          <form onSubmit={handleManualSave}>
            <label>Kayıt adı
              <input type="text" autoFocus placeholder="Örn: Mutfak dolabı" value={saveName} onChange={e => setSaveName(e.target.value)} />
            </label>
            {alertBox}
            <button type="submit" className="btn primary" disabled={busy || !saveName.trim()}>{busy ? 'Kaydediliyor…' : 'Kaydet'}</button>
          </form>
        </Sheet>
      )}
      {excel && <ExcelImport file={excel} unit={unit} hasParts={parts.length > 0} onClose={() => setExcel(null)} onAccept={handleExcelAccept} />}
      {photo && <PhotoImport file={photo} onClose={() => setPhoto(null)} onAccept={handlePhotoAccept} />}
    </div>
  );
};

export default App;
