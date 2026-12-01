import { useEffect, useRef, useState } from 'react';

// pdf.js is large, so it is only downloaded when a customer opens a PDF proof.
let pdfjsPromise;
function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const [lib, worker] = await Promise.all([
        import('pdfjs-dist/legacy/build/pdf.mjs'),
        import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
      ]);
      lib.GlobalWorkerOptions.workerSrc = worker.default;
      return lib;
    })();
  }
  return pdfjsPromise;
}

const MAX_PIXELS = 14e6;                 // keeps big zoom levels from exhausting phone memory
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

function Thumb({ doc, n, label, active, onClick }) {
  const ref = useRef(null);
  useEffect(() => {
    let dead = false, task;
    (async () => {
      try {
        const page = await doc.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const scale = 92 / Math.max(base.width, base.height) * 2;
        const vp = page.getViewport({ scale });
        const c = ref.current; if (!c || dead) return;
        c.width = vp.width; c.height = vp.height;
        c.style.width = vp.width / 2 + 'px'; c.style.height = vp.height / 2 + 'px';
        task = page.render({ canvasContext: c.getContext('2d'), viewport: vp });
        await task.promise;
      } catch { /* thumbnail is optional */ }
    })();
    return () => { dead = true; try { task?.cancel(); } catch {} };
  }, [doc, n]);
  return (
    <button type="button" className={'pv-thumb' + (active ? ' on' : '')} onClick={onClick} aria-label={`Show ${label}`} aria-pressed={active}>
      <canvas ref={ref} />
      <span>{label}</span>
    </button>
  );
}

export default function ProofViewer({ url, pdf, alt }) {
  const [status, setStatus] = useState(pdf ? 'loading' : 'ready');   // loading | ready | fallback
  const [doc, setDoc] = useState(null);
  const [numPages, setNumPages] = useState(1);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);                  // 1 = whole page fits the window
  const [full, setFull] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [img, setImg] = useState(null);                 // { w, h } natural size of an image proof
  const areaRef = useRef(null);
  const canvasRef = useRef(null);
  const drag = useRef(null);

  // Load the PDF
  useEffect(() => {
    if (!pdf) return;
    let dead = false, task;
    (async () => {
      try {
        const lib = await loadPdfjs();
        task = lib.getDocument({ url });
        const d = await task.promise;
        if (dead) return;
        setDoc(d); setNumPages(d.numPages); setPage(1); setStatus('ready');
      } catch { if (!dead) setStatus('fallback'); }
    })();
    return () => { dead = true; try { task?.destroy(); } catch {} };
  }, [url, pdf]);

  // Track the size of the viewing window
  useEffect(() => {
    const el = areaRef.current; if (!el) return;
    const read = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read); ro.observe(el);
    return () => ro.disconnect();
  }, [status, full]);

  // Draw the current page
  useEffect(() => {
    if (!pdf || !doc || !box.w) return;
    let dead = false, task;
    (async () => {
      try {
        const p = await doc.getPage(page);
        const base = p.getViewport({ scale: 1 });
        const fit = Math.min((box.w - 24) / base.width, (box.h - 24) / base.height);
        const cssScale = fit * zoom;
        let pixelScale = cssScale * Math.min(window.devicePixelRatio || 1, 2);
        const px = base.width * base.height * pixelScale * pixelScale;
        if (px > MAX_PIXELS) pixelScale *= Math.sqrt(MAX_PIXELS / px);
        const vp = p.getViewport({ scale: pixelScale });
        const c = canvasRef.current; if (!c || dead) return;
        c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
        c.style.width = Math.floor(base.width * cssScale) + 'px';
        c.style.height = Math.floor(base.height * cssScale) + 'px';
        task = p.render({ canvasContext: c.getContext('2d'), viewport: vp });
        await task.promise;
      } catch (e) { if (e?.name !== 'RenderingCancelledException') console.warn('proof render', e?.message); }
    })();
    return () => { dead = true; try { task?.cancel(); } catch {} };
  }, [doc, page, zoom, box.w, box.h, pdf]);

  // Full screen: lock page scroll behind it, Esc closes
  useEffect(() => {
    if (!full) return;
    const onKey = e => { if (e.key === 'Escape') setFull(false); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [full]);

  // Back to the whole page whenever another page is chosen
  useEffect(() => { setZoom(1); areaRef.current?.scrollTo(0, 0); }, [page]);

  if (status === 'fallback') {
    // pdf.js could not load: use the browser's own viewer instead, so the customer can always see the proof
    return <iframe title="Proof" src={url} style={{ width: '100%', height: '72vh', minHeight: 420, border: 0, background: '#fff', display: 'block' }} />;
  }

  const labelFor = n => (numPages === 2 ? (n === 1 ? 'Front' : 'Back') : `Page ${n}`);
  const imgFit = img && box.w ? Math.min((box.w - 24) / img.w, (box.h - 24) / img.h, 1) : 1;
  const pct = Math.round(zoom * 100);
  const zoomBy = d => setZoom(z => clamp(Math.round((z + d) * 100) / 100, 0.5, 4));

  const onDown = e => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const a = areaRef.current; if (!a || (a.scrollWidth <= a.clientWidth && a.scrollHeight <= a.clientHeight)) return;
    drag.current = { x: e.clientX, y: e.clientY, l: a.scrollLeft, t: a.scrollTop };
    a.setPointerCapture?.(e.pointerId);
  };
  const onMove = e => {
    const d = drag.current, a = areaRef.current; if (!d || !a) return;
    a.scrollLeft = d.l - (e.clientX - d.x); a.scrollTop = d.t - (e.clientY - d.y);
  };
  const onUp = () => { drag.current = null; };

  return (
    <div className={'pv' + (full ? ' pv-full' : '')} role="group" aria-label="Proof viewer">
      <div className="pv-bar">
        {numPages > 1 && (
          <div className="pv-tabs" role="tablist" aria-label="Pages">
            {Array.from({ length: numPages }, (_, i) => i + 1).map(n => (
              <button key={n} type="button" role="tab" aria-selected={page === n} className={page === n ? 'on' : ''} onClick={() => setPage(n)}>{labelFor(n)}</button>
            ))}
          </div>
        )}
        <div className="pv-zoom">
          <button type="button" onClick={() => zoomBy(-0.25)} aria-label="Zoom out" disabled={zoom <= 0.5}>−</button>
          <span aria-live="polite">{pct}%</span>
          <button type="button" onClick={() => zoomBy(0.25)} aria-label="Zoom in" disabled={zoom >= 4}>+</button>
          <button type="button" onClick={() => setZoom(1)} disabled={zoom === 1}>Fit</button>
          <button type="button" onClick={() => setFull(f => !f)} aria-label={full ? 'Close full screen' : 'Full screen'}>{full ? '✕ Close' : '⛶ Full screen'}</button>
        </div>
      </div>
      <div className="pv-body">
        {pdf && doc && numPages > 1 && (
          <div className="pv-rail">
            {Array.from({ length: numPages }, (_, i) => i + 1).map(n => (
              <Thumb key={n} doc={doc} n={n} label={labelFor(n)} active={page === n} onClick={() => setPage(n)} />
            ))}
          </div>
        )}
        <div className="pv-area" ref={areaRef} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
             style={{ cursor: zoom > 1 ? 'grab' : 'default' }}>
          {status === 'loading' && <div className="pv-msg">Loading your proof…</div>}
          {status === 'ready' && (pdf
            ? <canvas ref={canvasRef} className="pv-canvas" role="img" aria-label={alt || 'Proof'} />
            : <img src={url} alt={alt || 'Proof'} draggable={false} className="pv-canvas"
                   onLoad={e => setImg({ w: e.target.naturalWidth, h: e.target.naturalHeight })}
                   style={img ? { width: Math.floor(img.w * imgFit * zoom), height: 'auto', maxWidth: 'none' } : { maxWidth: '100%' }} />)}
        </div>
      </div>
    </div>
  );
}
