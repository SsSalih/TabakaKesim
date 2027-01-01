import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Stage, Layer, Rect, Line, Text, Group, Arrow } from 'react-konva';
import { describeStep, show } from './birim';

const PHASES = { rip: '1. EN: bantları ayır', cross: '2. BOY: bantları kes' };

// Tek tabakanın çizimi ve kesim adımları
const CutSheet = ({ result, unit, theme, styles, isMobile }) => {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [box, setBox] = useState({ width: 600, height: 400 });
  const boxRef = useRef(null);
  const activeRef = useRef(null);

  const { steps, layout, strips, offcuts, sheet } = result;
  const step = steps[index];
  const last = steps.length - 1;

  useEffect(() => {
    setIndex(0);
    setPlaying(false);
  }, [result]);

  useLayoutEffect(() => {
    const element = boxRef.current;
    const measure = () => setBox({ width: element.clientWidth, height: element.clientHeight });
    measure();
    if (!window.ResizeObserver) return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!playing) return undefined;
    if (index >= last) {
      setPlaying(false);
      return undefined;
    }
    const timer = setTimeout(() => setIndex(index + 1), 1200);
    return () => clearTimeout(timer);
  }, [playing, index, last]);

  // Yalnızca listenin içinde kaydır, sayfa yerinden oynamasın
  useEffect(() => {
    const row = activeRef.current;
    if (row) row.parentNode.scrollTop = row.offsetTop - row.parentNode.clientHeight / 2;
  }, [index]);

  const go = (i) => {
    setPlaying(false);
    setIndex(Math.max(0, Math.min(last, i)));
  };

  const scale = Math.max(0.02, Math.min((box.width - 24) / sheet.width, (box.height - 24) / sheet.height));
  const s = (v) => v * scale;
  const len = (v) => show(v, unit);
  const done = (number) => step.stepNumber >= number;
  const finishedCount = layout.filter((p) => done(p.finishedAtStep)).length;
  const allDone = index === last;

  const label = (key, part, text, color, bold) => {
    const w = s(part.w), h = s(part.h);
    const upright = w < 46 && h > w; // dar parçada yazıyı dik yaz
    const along = upright ? h : w, across = upright ? w : h;
    const size = Math.min(15, across * 0.45, along / (text.length * 0.6));
    if (size < 6) return null;
    return (
      <Text key={key} x={s(part.x)} y={upright ? s(part.y) + h : s(part.y)} rotation={upright ? -90 : 0}
        width={along} height={across} align="center" verticalAlign="middle" text={text} fontSize={size}
        fontStyle={bold ? 'bold' : 'normal'} fill={color} wrap="none" listening={false} />
    );
  };

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', padding: '8px 0' }}>
        <button aria-label="Önceki adım" onClick={() => go(index - 1)} disabled={index === 0} style={{ ...styles.button, padding: '8px 14px', opacity: index === 0 ? 0.5 : 1 }}>◀</button>
        <span style={{ fontSize: '14px' }}>Adım {index + 1} / {steps.length}</span>
        <button aria-label="Sonraki adım" onClick={() => go(index + 1)} disabled={allDone} style={{ ...styles.button, padding: '8px 14px', opacity: allDone ? 0.5 : 1 }}>▶</button>
        <button
          onClick={() => {
            if (allDone) setIndex(0);
            setPlaying(!playing);
          }}
          style={{ ...styles.button, padding: '8px 14px', backgroundColor: '#28a745' }}
        >{playing ? 'Durdur' : 'Oynat'}</button>
        <button onClick={() => go(last)} style={{ ...styles.button, padding: '8px 14px', backgroundColor: '#6c757d' }}>Sonuç</button>
        <span style={{ fontSize: '14px', marginLeft: 'auto' }}>
          Kesilen {finishedCount}/{layout.length} parça · Fire %{String(result.wastePercent).replace('.', ',')}
        </span>
      </div>

      <div aria-live="polite" style={{ padding: '10px', marginBottom: '8px', borderRadius: '4px', backgroundColor: theme.panelBg, border: `1px solid ${theme.panelBorder}`, fontSize: '17px', fontWeight: 600 }}>
        {describeStep(step, result, unit)}
      </div>

      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: isMobile ? 'column' : 'row', gap: '8px' }}>
        <div ref={boxRef} style={{ ...styles.canvasContainer, flex: isMobile ? 'none' : 1, height: isMobile ? '300px' : 'auto', minWidth: 0 }}>
          <Stage width={s(sheet.width) + 8} height={s(sheet.height) + 8}>
            <Layer x={4} y={4}>
              <Rect width={s(sheet.width)} height={s(sheet.height)} fill={theme.sheetFill} stroke="#333" strokeWidth={2} />

              {/* Ayrılan bantlar */}
              {strips.map((b) => (
                <Rect key={b.number} x={s(b.x)} y={s(b.y)} width={s(b.w)} height={s(b.h)}
                  fill={done(b.cutAtStep) && index > 0 ? '#fde68a' : undefined}
                  stroke={step.stripNumber === b.number ? '#2563eb' : '#8a7a4a'}
                  strokeWidth={step.stripNumber === b.number ? 2 : 1}
                  dash={done(b.cutAtStep) ? undefined : [6, 5]} />
              ))}

              {/* Artanlar */}
              {allDone && offcuts.map((o, i) => (
                <Group key={i}>
                  <Rect x={s(o.x)} y={s(o.y)} width={s(o.w)} height={s(o.h)} fill="#d1d5db" stroke="#9ca3af" strokeWidth={1} />
                  {label('t', o, `artan ${len(Math.min(o.w, o.h))}x${len(Math.max(o.w, o.h))}`, '#4b5563')}
                </Group>
              ))}

              {/* Parçalar */}
              {layout.map((p, i) => {
                const ready = done(p.finishedAtStep);
                return (
                  <Group key={i}>
                    <Rect x={s(p.x)} y={s(p.y)} width={s(p.w)} height={s(p.h)} fill={ready ? '#86efac' : undefined}
                      stroke={ready ? '#166534' : '#8a7a4a'} strokeWidth={1} dash={ready ? undefined : [3, 4]} />
                    {label('t', p, `${len(p.en)}x${len(p.boy)}${p.rotated ? ' ↻' : ''}`, '#1f2937', ready)}
                  </Group>
                );
              })}

              {/* Bıçağın yolu: levhanın bir ucundan öbür ucuna */}
              {step.axis && (
                <>
                  <Line points={[s(step.x1), s(step.y1), s(step.x2), s(step.y2)]} stroke="red" strokeWidth={3} />
                  <Arrow points={[s(step.x1), s(step.y1), s(step.x2), s(step.y2)]} stroke="red" fill="red" strokeWidth={3} pointerLength={9} pointerWidth={10} />
                </>
              )}
            </Layer>
          </Stage>
        </div>

        <div style={{ position: 'relative', width: isMobile ? '100%' : '270px', maxHeight: isMobile ? '320px' : 'none', boxSizing: 'border-box', overflowY: 'auto', flexShrink: 0, border: `1px solid ${theme.panelBorder}`, borderRadius: '4px', backgroundColor: theme.panelBg }}>
          {steps.map((item, i) => {
            const phase = item.phase === 'trim' ? 'cross' : item.phase;
            const before = i > 0 && (steps[i - 1].phase === 'trim' ? 'cross' : steps[i - 1].phase);
            return (
              <React.Fragment key={item.stepNumber}>
                {phase !== before && PHASES[phase] && (
                  <div style={{ padding: '8px 10px', fontSize: '12px', fontWeight: 700, color: theme.textMuted }}>{PHASES[phase]}</div>
                )}
                <button
                  ref={i === index ? activeRef : null}
                  aria-current={i === index ? 'step' : undefined}
                  onClick={() => go(i)}
                  style={{ display: 'block', width: '100%', textAlign: 'left', border: 'none', padding: '7px 10px', fontSize: '13px', cursor: 'pointer', fontFamily: 'inherit', color: i === index ? '#fff' : theme.text, backgroundColor: i === index ? '#007bff' : 'transparent', opacity: i < index ? 0.6 : 1 }}
                >
                  {item.stepNumber}. {item.phase === 'start' ? 'Plakayı koy'
                    : item.phase === 'rip' ? `Boydan boya ${len(item.measure)} ${unit} (${item.stripNumber}. bant)`
                    : item.phase === 'trim' ? `${item.stripNumber}. bant: ${len(item.measure)} ${unit}'ye daralt`
                    : `${item.stripNumber}. bant: ${len(item.measure)} ${unit}`}
                </button>
              </React.Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default CutSheet;
