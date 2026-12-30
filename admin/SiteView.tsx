import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Monitor, Smartphone, X } from 'lucide-react';
import type { FromSite, Scene } from './words';

/** The screens the site can be shown on. The laptop one is drawn full size, then made smaller to fit. */
const SCREENS = { phone: 390, laptop: 1280 };
/** How long to wait after a key press before drawing again, in milliseconds. */
const PAUSE = 90;

export type Click = Extract<FromSite, { iskolar: 'clicked' }>;

export default function SiteView({ scene, open, onClose, onClick }: { scene: Scene | null; open: boolean; onClose: () => void; onClick: (click: Click) => boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const space = useRef<HTMLDivElement>(null);
  /** Counts how often the site has started: it starts again each time a phone opens it. */
  const [ready, setReady] = useState(0);
  const [found, setFound] = useState(true);
  const [drawn, setDrawn] = useState(false);
  const [missed, setMissed] = useState(false);
  const [screen, setScreen] = useState<keyof typeof SCREENS>('phone');
  const [size, setSize] = useState({ width: 0, height: 0 });
  const heard = useRef(onClick);
  heard.current = onClick;

  useLayoutEffect(() => {
    const watch = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    watch.observe(space.current!);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const hear = (event: MessageEvent<FromSite>) => {
      if (event.origin !== location.origin || event.source !== frame.current?.contentWindow) return;
      if (event.data.iskolar === 'ready') setReady((times) => times + 1);
      if (event.data.iskolar === 'drawn') { setDrawn(true); setFound(event.data.found); }
      if (event.data.iskolar === 'clicked') setMissed(!heard.current(event.data));
    };
    addEventListener('message', hear);
    return () => removeEventListener('message', hear);
  }, []);

  const send = useCallback(() => { if (scene) frame.current?.contentWindow?.postMessage({ iskolar: 'show', scene }, location.origin); }, [scene]);
  useEffect(() => {
    if (!ready || !size.width) return;
    const timer = setTimeout(send, PAUSE);
    return () => clearTimeout(timer);
  }, [ready, send, size.width, screen]);
  useEffect(() => {
    if (!missed) return;
    const timer = setTimeout(() => setMissed(false), 4000);
    return () => clearTimeout(timer);
  }, [missed]);

  const shown = size.width > 0;
  useEffect(() => { if (!shown) { setReady(0); setDrawn(false); } }, [shown]);
  const width = screen === 'phone' ? Math.min(SCREENS.phone, size.width) : SCREENS.laptop;
  const scale = Math.min(1, size.width / width);
  return (
    <section className={open ? 'look over' : 'look'} aria-label="How it looks on the site">
      <div className="lookbar">
        <p role="status">{missed ? 'That text is part of the design, so it can’t be edited here.' : found ? 'Click any text to edit it.' : 'The text you are editing is not on this screen.'}</p>
        <div className="screens" role="group" aria-label="Screen size">
          <button type="button" aria-pressed={screen === 'phone'} aria-label="Phone" onClick={() => setScreen('phone')}><Smartphone size={18} aria-hidden /><span>Phone</span></button>
          <button type="button" aria-pressed={screen === 'laptop'} aria-label="Laptop" onClick={() => setScreen('laptop')}><Monitor size={18} aria-hidden /><span>Laptop</span></button>
        </div>
        <button type="button" className="btn shut" onClick={onClose}><X size={18} aria-hidden /> Back to editing</button>
      </div>
      <div className="space" ref={space}>
        {!drawn && <p className="waiting" role="status">Loading the site…</p>}
        {shown && <div className="screen" style={{ width: width * scale, height: size.height }}>
          <iframe ref={frame} src="/look" title="The site, with your changes" tabIndex={-1} style={{ width, height: size.height / scale, transform: `scale(${scale})` }} />
        </div>}
      </div>
    </section>
  );
}
