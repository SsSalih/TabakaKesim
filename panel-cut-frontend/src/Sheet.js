import React, { useEffect, useRef } from 'react';
import Icon from './Icon';

// Açık pencereler; geri tuşu en üsttekini kapatır
const open = [];

export const closeTopSheet = () => {
  const top = open[open.length - 1];
  if (!top) return false;
  top.current();
  return true;
};

// Telefonda alttan açılan, geniş ekranda ortada duran pencere
const Sheet = ({ title, wide, onClose, children }) => {
  const close = useRef(onClose);
  const box = useRef(null);
  close.current = onClose;

  useEffect(() => {
    const before = document.activeElement;
    open.push(close);
    if (!box.current.contains(before)) box.current.focus();
    const onKey = (e) => {
      if (open[open.length - 1] !== close) return;
      if (e.key === 'Escape') {
        close.current();
      } else if (e.key === 'Tab') {
        // Klavye odağı pencerenin dışına çıkmasın
        const all = [...box.current.querySelectorAll('button, input, select, summary')].filter((x) => !x.disabled && x.offsetParent);
        const edge = e.shiftKey ? all[0] : all[all.length - 1];
        if (document.activeElement === edge || (e.shiftKey && document.activeElement === box.current)) {
          e.preventDefault();
          (e.shiftKey ? all[all.length - 1] : all[0]).focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      open.splice(open.indexOf(close), 1);
      if (before && before.isConnected) before.focus();
    };
  }, []);

  return (
    <div className="sheet-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className={`sheet${wide ? ' wide' : ''}`}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" aria-label="Kapat" onClick={onClose}><Icon name="close" /></button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
};

export default Sheet;
