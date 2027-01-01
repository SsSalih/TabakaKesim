import React, { useState, useEffect, useRef } from 'react';
import CutSheet from './CutSheet';
import PhotoImport from './PhotoImport';
import ExcelImport from './ExcelImport';
import { convertMessage, fromMm, loadUnit, saveUnit, show, toMm } from './birim';

const App = () => {
  // --- THEME STATE ---
  const [darkMode, setDarkMode] = useState(false);

  // --- UI STATE ---
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [windowSize, setWindowSize] = useState({ width: window.innerWidth, height: window.innerHeight });
  const fileRef = useRef(null);
  const [photo, setPhoto] = useState(null);
  const excelRef = useRef(null);
  const [excel, setExcel] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  // --- APP STATE ---
  const [optimizationResult, setOptimizationResult] = useState([]);
  const [activeSheet, setActiveSheet] = useState(0);
  const [parts, setParts] = useState([]);
  const [newPart, setNewPart] = useState({ width: '', height: '', count: 1, material: '' });
  const [editingId, setEditingId] = useState(null);
  const [history, setHistory] = useState([]);
  const [saveName, setSaveName] = useState("");
  // Formdaki değerler seçili birimde, parça listesi her zaman mm
  const [unit, setUnit] = useState(loadUnit);
  const [sheetWidth, setSheetWidth] = useState(() => fromMm(2800, unit));
  const [sheetHeight, setSheetHeight] = useState(() => fromMm(2100, unit));
  const [kerf, setKerf] = useState(3);
  const [allowRotate, setAllowRotate] = useState(false);
  const [allowTrim, setAllowTrim] = useState(true);

  // --- RESIZE LISTENER ---
  useEffect(() => {
    const handleResize = () => {
      setWindowSize({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Android uygulamasında geri tuşu önce açık pencereyi kapatır
  useEffect(() => {
    window.geriTusu = () => {
      if (!photo && !excel) return false;
      setPhoto(null);
      setExcel(null);
      return true;
    };
    return () => { delete window.geriTusu; };
  }, [photo, excel]);

  // --- HISTORY LOGIC ---
  useEffect(() => {
    fetchHistory();
  }, []);

  const fetchHistory = () => {
    fetch('/api/Optimization/history')
      .then(res => res.json())
      .then(data => setHistory(data))
      .catch(err => console.error("History fetch failed:", err));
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

        setMessage('');
        // Eski (karışık yerleşimli) kayıtlar yeni kesim mantığıyla baştan hesaplanır
        if (result.every(r => r.strips)) showResult(result);
        else send('calculate', request);
      })
      .catch(err => console.error("Load history failed:", err));
  };

  const handleDelete = (e, id) => {
    e.stopPropagation();
    if (window.confirm("Kaydı silmek istediğinize emin misiniz?")) {
      fetch(`/api/Optimization/history/${id}`, { method: 'DELETE' })
        .then(res => {
          if (res.ok) {
            fetchHistory();
          }
        })
        .catch(err => console.error("Delete failed:", err));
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

  const handleSavePart = () => {
    if (newPart.width && newPart.height && newPart.count) {
      const part = { ...newPart, width: toMm(newPart.width, unit), height: toMm(newPart.height, unit) };
      if (editingId) {
        setParts(parts.map(p => p.id === editingId ? { ...part, id: editingId } : p));
        setEditingId(null);
      } else {
        setParts([...parts, { ...part, id: Date.now() }]);
      }
      setNewPart({ width: '', height: '', count: 1, material: '' });
    }
  };

  const handleEditClick = (part) => {
    setNewPart({ width: fromMm(part.width, unit), height: fromMm(part.height, unit), count: part.count, material: part.material || '' });
    setEditingId(part.id);
  };

  const handleCancelEdit = () => {
    setNewPart({ width: '', height: '', count: 1, material: '' });
    setEditingId(null);
  };

  const showResult = (data) => {
    setOptimizationResult(data);
    setActiveSheet(0);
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
      showResult(await res.json());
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
      setMessage('Önce parça ekleyin veya ölçü listesinin resmini seçin.');
      return;
    }
    send('calculate', buildRequest(list, sheet));
  };

  const handleManualSave = async () => {
    if (!saveName.trim()) return;
    if (await send('save', { name: saveName.trim(), request: buildRequest(parts) })) {
      fetchHistory();
      setSaveName("");
    }
  };

  const handleRemovePart = (e, id) => {
    e.stopPropagation();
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

  // --- THEME DEFINITION ---
  const theme = {
    bg: darkMode ? '#121212' : '#f0f2f5',
    text: darkMode ? '#e0e0e0' : '#333333',
    panelBg: darkMode ? '#1e1e1e' : '#ffffff',
    panelBorder: darkMode ? '#333' : '#ddd',
    inputBg: darkMode ? '#2d2d2d' : '#fff',
    inputBorder: darkMode ? '#555' : '#ccc',
    headerBg: darkMode ? '#1f1f1f' : '#ffffff',
    headerShadow: darkMode ? '0 2px 4px rgba(0,0,0,0.5)' : '0 2px 4px rgba(0,0,0,0.1)',
    buttonPrimary: '#007bff',
    buttonText: '#ffffff',
    textMuted: darkMode ? '#aaaaaa' : '#666666',
    sheetFill: darkMode ? '#d4c6a1' : '#f4e6c1',
  };

  const isMobile = windowSize.width < 768;

  // --- STYLES ---
  const transition = 'background-color 0.4s ease, color 0.4s ease, border-color 0.4s ease, box-shadow 0.4s ease';

  const styles = {
    container: {
      height: isMobile ? 'auto' : '100vh',
      minHeight: '100vh',
      backgroundColor: theme.bg,
      color: theme.text,
      fontFamily: "'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
      display: 'flex',
      flexDirection: 'column',
      overflow: isMobile ? 'visible' : 'hidden',
      transition
    },
    header: {
      height: '60px',
      flexShrink: 0,
      backgroundColor: theme.headerBg,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '0 20px',
      boxShadow: theme.headerShadow,
      position: 'relative',
      zIndex: 20,
      transition
    },
    headerTitle: {
      margin: 0,
      fontSize: '24px',
      fontWeight: '600',
      transition
    },
    themeToggle: {
      position: 'absolute',
      right: '20px',
      background: 'none',
      border: 'none',
      fontSize: '24px',
      cursor: 'pointer',
      padding: '5px',
      transition
    },
    mainContent: {
      flex: 1,
      display: 'flex',
      flexDirection: isMobile ? 'column' : 'row',
      overflow: 'hidden',
      position: 'relative',
      transition
    },
    leftPanel: {
      width: isMobile ? '100%' : '320px',
      boxSizing: 'border-box',
      flexShrink: 0,
      backgroundColor: theme.panelBg,
      borderRight: isMobile ? 'none' : `1px solid ${theme.panelBorder}`,
      borderBottom: isMobile ? `1px solid ${theme.panelBorder}` : 'none',
      padding: '20px',
      overflowY: 'auto',
      zIndex: 10,
      transition
    },
    centerPanel: {
      flex: 1,
      display: 'flex',
      flexDirection: 'column',
      backgroundColor: theme.bg,
      overflow: 'hidden',
      position: 'relative',
      padding: '10px',
      transition
    },
    rightPanel: {
      flexShrink: 0,
      width: isMobile ? '100%' : isSidebarOpen ? '250px' : '40px',
      backgroundColor: theme.panelBg,
      borderLeft: `1px solid ${theme.panelBorder}`,
      transition: `width 0.3s ease, ${transition}`,
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
      zIndex: 10
    },
    sidebarToggleBtn: {
      width: '100%',
      height: '40px',
      background: 'none',
      border: 'none',
      cursor: 'pointer',
      fontSize: '20px',
      color: theme.text,
      borderBottom: `1px solid ${theme.panelBorder}`,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
      transition
    },
    verticalTextContainer: {
      flex: 1,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      writingMode: isMobile ? 'horizontal-tb' : 'vertical-rl',
      transform: isMobile ? 'none' : 'rotate(180deg)',
      padding: isMobile ? '10px' : 0,
      cursor: 'pointer',
      transition
    },
    verticalText: {
      fontSize: '16px',
      fontWeight: 'bold',
      letterSpacing: '2px',
      whiteSpace: 'nowrap',
      transition
    },
    input: {
      width: '100%',
      padding: '8px',
      borderRadius: '4px',
      border: `1px solid ${theme.inputBorder}`,
      backgroundColor: theme.inputBg,
      color: theme.text,
      boxSizing: 'border-box',
      transition
    },
    label: {
      display: 'block',
      marginBottom: '5px',
      fontSize: '14px',
      color: theme.text,
      transition
    },
    button: {
      padding: '10px 15px',
      fontSize: '14px',
      cursor: 'pointer',
      backgroundColor: theme.buttonPrimary,
      color: theme.buttonText,
      border: 'none',
      borderRadius: '4px',
      fontWeight: '500',
      transition: 'opacity 0.2s, background-color 0.4s ease'
    },
    listItem: {
      marginBottom: '0',
      padding: '10px',
      borderBottom: `1px solid ${theme.panelBorder}`,
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      cursor: 'pointer',
      transition
    },
    canvasContainer: {
      flex: 1,
      width: '100%',
      height: '100%',
      backgroundColor: darkMode ? '#121212' : '#e0e0e0',
      border: `1px solid ${theme.panelBorder}`,
      borderRadius: '4px',
      overflow: 'auto',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      transition
    }
  };

  return (
    <div style={styles.container}>
      {/* HEADER */}
      <header style={styles.header}>
        <img src="/logo.svg" alt="" style={{ width: '38px', height: '38px', marginRight: '10px' }} />
        <h1 style={styles.headerTitle}>Kesimci</h1>
        <button
          onClick={() => setDarkMode(!darkMode)}
          style={styles.themeToggle}
          title={darkMode ? "Aydınlık Moda Geç" : "Karanlık Moda Geç"}
        >
          {darkMode ? "☀️" : "🌙"}
        </button>
      </header>

      {/* MAIN CONTENT ROW */}
      <div style={styles.mainContent}>

        {/* LEFT PANEL: INPUT FORM */}
        <div style={styles.leftPanel}>
          <h3 style={{ marginTop: 0 }}>Tabaka & Parça</h3>

          <div style={{ marginBottom: '15px' }}>
            <label style={styles.label} htmlFor="unit">Birim</label>
            <select id="unit" value={unit} onChange={e => changeUnit(e.target.value)} style={styles.input}>
              <option value="cm">Santimetre (cm)</option>
              <option value="mm">Milimetre (mm)</option>
            </select>
          </div>

          <div style={{ marginBottom: '15px' }}>
            <label style={styles.label}>Tabaka Uzun Kenar ({unit})</label>
            <input
              type="number"
              value={sheetWidth}
              onChange={e => setSheetWidth(e.target.value)}
              style={styles.input}
            />
          </div>
          <div style={{ marginBottom: '20px' }}>
            <label style={styles.label}>Tabaka Kısa Kenar ({unit})</label>
            <input
              type="number"
              value={sheetHeight}
              onChange={e => setSheetHeight(e.target.value)}
              style={styles.input}
            />
          </div>

          <div style={{ marginBottom: '15px' }}>
            <label style={styles.label} htmlFor="kerf">Testere Payı (mm)</label>
            <input
              id="kerf"
              type="number"
              min="0"
              step="0.1"
              value={kerf}
              onChange={e => setKerf(e.target.value)}
              style={styles.input}
            />
          </div>
          <label style={{ ...styles.label, cursor: 'pointer' }}>
            <input type="checkbox" checked={allowRotate} onChange={e => setAllowRotate(e.target.checked)} />
            {' '}Parçalar döndürülebilir (desensiz malzeme)
          </label>
          <label style={{ ...styles.label, cursor: 'pointer' }}>
            <input type="checkbox" checked={allowTrim} onChange={e => setAllowTrim(e.target.checked)} />
            {' '}Bant artığından dar parça da çıkar (ek kesim)
          </label>

          <hr style={{ borderColor: theme.panelBorder, margin: '20px 0' }} />

          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            aria-label="Ölçü listesi resmi"
            style={{ display: 'none' }}
            onChange={e => {
              if (e.target.files[0]) setPhoto(e.target.files[0]);
              e.target.value = '';
            }}
          />
          <button onClick={() => fileRef.current.click()} style={{ ...styles.button, width: '100%', marginBottom: '8px', backgroundColor: '#6f42c1' }}>
            📷 Resimden ölçü oku
          </button>
          <input
            ref={excelRef}
            type="file"
            accept=".csv,.xlsx,.xls"
            aria-label="Kesim listesi dosyası"
            style={{ display: 'none' }}
            onChange={e => {
              if (e.target.files[0]) setExcel(e.target.files[0]);
              e.target.value = '';
            }}
          />
          <button onClick={() => excelRef.current.click()} style={{ ...styles.button, width: '100%', marginBottom: '15px', backgroundColor: '#1d6f42' }}>
            📄 Excel'den kesim listesi ekle
          </button>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
            <div>
              <label style={styles.label}>En ({unit})</label>
              <input
                aria-label="Parça eni"
                type="number"
                value={newPart.width}
                onChange={e => setNewPart({ ...newPart, width: e.target.value })}
                style={styles.input}
              />
            </div>
            <div>
              <label style={styles.label}>Boy ({unit})</label>
              <input
                aria-label="Parça boyu"
                type="number"
                value={newPart.height}
                onChange={e => setNewPart({ ...newPart, height: e.target.value })}
                style={styles.input}
              />
            </div>
          </div>
          <div style={{ marginBottom: '10px' }}>
            <label style={styles.label}>Adet</label>
            <input
              type="number"
              value={newPart.count}
              onChange={e => setNewPart({ ...newPart, count: e.target.value })}
              style={styles.input}
            />
          </div>

          <div style={{ marginBottom: '10px' }}>
            <label style={styles.label} htmlFor="material">Malzeme (isteğe bağlı)</label>
            <input
              id="material"
              type="text"
              list="materials"
              placeholder="Örn: Beyaz 18 mm"
              value={newPart.material}
              onChange={e => setNewPart({ ...newPart, material: e.target.value })}
              style={styles.input}
            />
            <datalist id="materials">
              {[...new Set(parts.map(p => p.material).filter(Boolean))].map(m => <option key={m} value={m} />)}
            </datalist>
          </div>

          <div style={{ display: 'flex', gap: '10px', marginBottom: '20px' }}>
            <button
              onClick={handleSavePart}
              style={{ ...styles.button, flex: 1, backgroundColor: editingId ? '#ffc107' : '#28a745', color: editingId ? '#000' : '#fff' }}
            >
              {editingId ? 'Güncelle' : 'Ekle'}
            </button>
            {editingId && (
              <button
                onClick={handleCancelEdit}
                style={{ ...styles.button, backgroundColor: '#dc3545' }}
              >
                İptal
              </button>
            )}
          </div>

          <div style={{ maxHeight: '240px', overflowY: 'auto', marginBottom: '20px', border: `1px solid ${theme.panelBorder}`, borderRadius: '4px', padding: '10px' }}>
            <div style={{ fontSize: '12px', color: theme.textMuted, marginBottom: '5px' }}>
              Eklenen Parçalar ({parts.reduce((acc, p) => acc + Number(p.count), 0)}):
              {parts.length > 0 && <button onClick={handleClearParts} style={{ background: 'none', border: 'none', color: '#dc3545', cursor: 'pointer', fontSize: '12px' }}>Hepsini sil</button>}
            </div>
            {parts.map(p => (
              <div
                key={p.id}
                onClick={() => handleEditClick(p)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  padding: '4px 8px',
                  fontSize: '13px',
                  cursor: 'pointer',
                  backgroundColor: editingId === p.id ? (darkMode ? '#333' : '#e9ecef') : 'transparent',
                  borderRadius: '2px',
                  marginBottom: '2px'
                }}
              >
                <span style={{ flex: 1 }}>{p.count} adet - {show(p.width, unit)}x{show(p.height, unit)} {unit} {editingId === p.id && <b>(Dz)</b>}
                  {p.material && <span style={{ display: 'block', fontSize: '11px', color: theme.textMuted }}>{p.material}</span>}
                </span>
                <button aria-label="Parçayı sil" onClick={e => handleRemovePart(e, p.id)} style={{ background: 'none', border: 'none', color: '#dc3545', fontSize: '18px', lineHeight: 1, cursor: 'pointer' }}>×</button>
              </div>
            ))}
          </div>

          <button onClick={() => calculate(parts)} disabled={busy} style={{ ...styles.button, width: '100%', marginBottom: '20px' }}>
            {busy ? 'Hesaplanıyor…' : 'Hesapla ve Çiz'}
          </button>

          <div style={{ borderTop: `1px solid ${theme.panelBorder}`, paddingTop: '15px' }}>
            <label style={styles.label}>Kayıt Adı:</label>
            <div style={{ display: 'flex', gap: '5px' }}>
              <input
                type="text"
                placeholder="Örn: Mutfak Dolabı"
                value={saveName}
                onChange={e => setSaveName(e.target.value)}
                style={styles.input}
              />
              <button
                onClick={handleManualSave}
                disabled={!saveName.trim()}
                style={{ ...styles.button, backgroundColor: saveName.trim() ? '#17a2b8' : theme.panelBorder, cursor: saveName.trim() ? 'pointer' : 'not-allowed' }}
              >
                Kaydet
              </button>
            </div>
          </div>
        </div>

        {/* CENTER PANEL: CANVAS AREA */}
        <div style={styles.centerPanel}>
          {message && (
            <div role="alert" style={{ padding: '10px', marginBottom: '8px', borderRadius: '4px', backgroundColor: '#f8d7da', color: '#842029' }}>{message}</div>
          )}
          {optimizationResult.length === 0 ? (
            <div style={{ margin: 'auto', textAlign: 'center', color: theme.textMuted, padding: '20px' }}>
              <p>Parçaları elle ekleyin veya ölçü listesinin resmini seçin.</p>
              <p>Tabaka önce enlere göre boydan boya bantlara, sonra bantlar boylara kesilir.</p>
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', flexShrink: 0, maxHeight: '130px', overflowY: 'auto' }}>
                {optimizationResult.map((r, i) => (
                  <button
                    key={i}
                    aria-pressed={i === activeSheet}
                    onClick={() => setActiveSheet(i)}
                    style={{ ...styles.button, padding: '8px 12px', backgroundColor: i === activeSheet ? '#007bff' : '#6c757d' }}
                  >
                    Tabaka {i + 1} ({r.layout.length} parça){r.material && <span style={{ display: 'block', fontSize: '11px', fontWeight: 400 }}>{r.material}</span>}
                  </button>
                ))}
              </div>
              <CutSheet result={optimizationResult[activeSheet]} unit={unit} theme={theme} styles={styles} isMobile={isMobile} />
            </>
          )}
        </div>

        {/* RIGHT PANEL: COLLAPSIBLE HISTORY */}
        <div style={styles.rightPanel}>
          <button
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            style={styles.sidebarToggleBtn}
            title={isSidebarOpen ? "Gizle" : "Göster"}
          >
            ⋮
          </button>

          {!isSidebarOpen ? (
            <div onClick={() => setIsSidebarOpen(true)} style={styles.verticalTextContainer}>
              <span style={styles.verticalText}>KAYDEDİLENLER</span>
            </div>
          ) : (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <h4 style={{ margin: '10px 0', textAlign: 'center' }}>Kaydedilenler</h4>
              <ul style={{ padding: 0, listStyle: 'none', flex: 1, overflowY: 'auto' }}>
                {history.map(h => (
                  <li
                    key={h.id}
                    style={styles.listItem}
                    onClick={() => loadHistoryItem(h.id)}
                  >
                    <span style={{ fontSize: '13px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '170px' }} title={h.summary}>
                      {h.summary}
                    </span>
                    <button
                      onClick={(e) => handleDelete(e, h.id)}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '0', flexShrink: 0 }}
                      title="Sil"
                    >
                      <img src="/trash.png" alt="Sil" style={{ height: '18px', width: 'auto', opacity: 0.7 }} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

      </div>
      {excel && (
        <ExcelImport file={excel} unit={unit} hasParts={parts.length > 0} theme={theme} styles={styles} onClose={() => setExcel(null)} onAccept={handleExcelAccept} />
      )}
      {photo && (
        <PhotoImport file={photo} theme={theme} styles={styles} isMobile={isMobile} onClose={() => setPhoto(null)} onAccept={handlePhotoAccept} />
      )}
    </div>
  );
};

export default App;