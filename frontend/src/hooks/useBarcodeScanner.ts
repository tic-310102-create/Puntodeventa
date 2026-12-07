import { useEffect, useRef } from 'react';

/**
 * Detecta lecturas rápidas de un escáner lector de códigos de barras HID (USB/Bluetooth)
 * incluso cuando el cursor no está posicionado en el buscador.
 */
export function useBarcodeScanner(onScan: (code: string) => void, enabled = true) {
  const bufferRef = useRef('');
  const lastKeyTimeRef = useRef(0);

  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInputFocused =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      // Si el usuario está escribiendo dentro de un input normal, dejamos que el propio input lo maneje
      if (isInputFocused) {
        return;
      }

      const now = Date.now();
      const elapsed = now - lastKeyTimeRef.current;

      if (e.key === 'Enter') {
        if (bufferRef.current.length >= 3 && elapsed < 120) {
          e.preventDefault();
          const scanned = bufferRef.current.trim();
          bufferRef.current = '';
          onScan(scanned);
        } else {
          bufferRef.current = '';
        }
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        if (elapsed > 80) {
          bufferRef.current = e.key;
        } else {
          bufferRef.current += e.key;
        }
        lastKeyTimeRef.current = now;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onScan, enabled]);
}
