import { motion } from 'framer-motion';
import { setState, useWorld, type Quality } from '../hooks/useWorldState';
import { setVolume, toggleSound } from '../hooks/useSound';
import { Icon } from './Icons';

const panelAnim = {
  initial: { opacity: 0, y: 14, scale: 0.98, filter: 'blur(6px)' },
  animate: { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' },
  exit: { opacity: 0, y: 10, scale: 0.98, filter: 'blur(6px)' },
  transition: { duration: 0.45, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] },
};
export { panelAnim };

function Toggle({ label, on, onChange, hint }: { label: string; on: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="row">
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <button className={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={on} onClick={() => onChange(!on)}>
        <i />
      </button>
    </label>
  );
}

export function SoundControls() {
  const on = useWorld((s) => s.soundOn);
  const vol = useWorld((s) => s.volume);
  return (
    <div className="sound-controls">
      <Toggle label="Ambient sound" hint="Generated live in your browser" on={on} onChange={(v) => toggleSound(v)} />
      <label className={`row slider-row ${on ? '' : 'is-dim'}`}>
        <span>Volume</span>
        <input type="range" min={0} max={1} step={0.01} value={vol} onChange={(e) => setVolume(+e.target.value)} aria-label="Volume" />
      </label>
    </div>
  );
}

export function SettingsPanel() {
  const quality = useWorld((s) => s.quality);
  const auto = useWorld((s) => s.autoQuality);
  const bloom = useWorld((s) => s.bloom);
  const reduce = useWorld((s) => s.reduceMotion);
  const setQuality = (q: Quality) => {
    localStorage.setItem('nexus-quality', q);
    setState({ quality: q, autoQuality: false });
  };
  return (
    <motion.div className="panel settings" {...panelAnim}>
      <header>
        <h3>Settings</h3>
        <button className="icon-btn sm" onClick={() => setState({ panel: 'none' })} aria-label="Close">
          {Icon.close}
        </button>
      </header>
      <div className="group">
        <div className="group-label">Graphics quality</div>
        <div className="seg">
          {(['low', 'medium', 'high'] as Quality[]).map((q) => (
            <button key={q} className={quality === q ? 'active' : ''} onClick={() => setQuality(q)}>
              {q}
            </button>
          ))}
        </div>
        <Toggle
          label="Automatic adjustment"
          hint="Lowers quality if frame rate drops"
          on={auto}
          onChange={(v) => {
            if (v) localStorage.removeItem('nexus-quality');
            setState({ autoQuality: v });
          }}
        />
        <Toggle label="Bloom glow" on={bloom} onChange={(v) => setState({ bloom: v })} />
        <Toggle label="Reduce motion" hint="No parallax, auto-orbit or lens fringing" on={reduce} onChange={(v) => setState({ reduceMotion: v })} />
      </div>
      <div className="group">
        <div className="group-label">Sound</div>
        <SoundControls />
      </div>
    </motion.div>
  );
}
