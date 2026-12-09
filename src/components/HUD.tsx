import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { REALMS, realmById } from '../data/realms';
import { getState, setState, useWorld, type RealmId } from '../hooks/useWorldState';
import { sound, toggleSound } from '../hooks/useSound';
import { resetCamera } from '../animations/CameraAnimations';
import { enterRealm, focusPortal, returnToNexus, startTour, stopTour, transformWorld, unfocus } from '../animations/WorldTransitions';
import { pickShape } from '../scenes/ParticleRealm';
import { SHAPE_NAMES } from '../utils/assets';
import { Icon } from './Icons';
import { Logo } from './LoadingScreen';
import { panelAnim, SettingsPanel, SoundControls } from './SettingsPanel';

function IconButton({ label, onClick, active, children }: { label: string; onClick: () => void; active?: boolean; children: React.ReactNode }) {
  return (
    <button
      className={`icon-btn ${active ? 'active' : ''}`}
      onClick={() => {
        sound.click();
        onClick();
      }}
      aria-label={label}
      title={label}
    >
      {children}
    </button>
  );
}

function useFullscreen() {
  const [fs, setFs] = useState(!!document.fullscreenElement);
  useEffect(() => {
    const f = () => setFs(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', f);
    return () => document.removeEventListener('fullscreenchange', f);
  }, []);
  const supported = !!document.documentElement.requestFullscreen;
  const toggle = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => undefined);
  };
  return { fs, toggle, supported };
}

function TopBar() {
  const scene = useWorld((s) => s.scene);
  const soundOn = useWorld((s) => s.soundOn);
  const panel = useWorld((s) => s.panel);
  const ws = useWorld((s) => s.worldState);
  const { fs, toggle, supported } = useFullscreen();
  const [soundOpen, setSoundOpen] = useState(false);
  const location = scene === 'main' ? (ws === 0 ? 'Nexus · Aurora' : 'Nexus · Solaris') : realmById(scene as RealmId).name;
  const togglePanel = (p: 'settings' | 'help') => setState({ panel: getState().panel === p ? 'none' : p });
  return (
    <div className="topbar">
      <div className="brand">
        <Logo size="sm" />
        <AnimatePresence mode="wait">
          <motion.span className="location" key={location} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 8 }} transition={{ duration: 0.5 }}>
            {location}
          </motion.span>
        </AnimatePresence>
      </div>
      <div className="top-actions">
        <div className="sound-wrap" onMouseLeave={() => setSoundOpen(false)}>
          <IconButton label={soundOn ? 'Mute sound' : 'Enable sound'} onClick={() => toggleSound()} active={soundOn}>
            {Icon.sound(soundOn)}
          </IconButton>
          <button className="caret" onClick={() => setSoundOpen((v) => !v)} aria-label="Volume">
            ▾
          </button>
          <AnimatePresence>
            {soundOpen && (
              <motion.div className="popover" {...panelAnim}>
                <SoundControls />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <IconButton label="Settings" onClick={() => togglePanel('settings')} active={panel === 'settings'}>
          {Icon.settings}
        </IconButton>
        <IconButton label="Help" onClick={() => togglePanel('help')} active={panel === 'help'}>
          {Icon.help}
        </IconButton>
        {supported && (
          <IconButton label={fs ? 'Exit fullscreen' : 'Fullscreen'} onClick={toggle} active={fs}>
            {Icon.fullscreen(fs)}
          </IconButton>
        )}
      </div>
    </div>
  );
}

function MainDock() {
  const transforming = useWorld((s) => s.transforming);
  const touring = useWorld((s) => s.touring);
  const traveling = useWorld((s) => s.traveling);
  const panel = useWorld((s) => s.panel);
  const busy = transforming || traveling;
  return (
    <motion.div className="dock" {...panelAnim}>
      <button className={`dock-btn ${touring ? 'active' : ''}`} disabled={busy} onClick={() => (touring ? stopTour() : startTour())} aria-label={touring ? 'Stop tour' : 'Explore'}>
        {Icon.explore}
        <span>{touring ? 'Stop tour' : 'Explore'}</span>
      </button>
      <button className={`dock-btn ${panel === 'portals' ? 'active' : ''}`} disabled={busy} onClick={() => {
          if (getState().focused) unfocus();
          setState({ panel: panel === 'portals' ? 'none' : 'portals' });
        }} aria-label="Portals">
        {Icon.portals}
        <span>Portals</span>
      </button>
      <button className={`dock-btn transform ${transforming ? 'is-running' : ''}`} disabled={busy} onClick={transformWorld} aria-label="Transform the World">
        {Icon.transform}
        <span>{transforming ? 'Transforming…' : 'Transform the World'}</span>
      </button>
      <button
        className="dock-btn"
        disabled={busy}
        onClick={() => {
          if (getState().touring) stopTour();
          if (getState().focused) unfocus();
          else resetCamera();
        }}
        aria-label="Reset view"
      >
        {Icon.reset}
        <span>Reset view</span>
      </button>
    </motion.div>
  );
}

function PortalPanel() {
  return (
    <motion.div className="panel portals-panel" {...panelAnim}>
      <header>
        <h3>Portal discovery</h3>
        <button className="icon-btn sm" onClick={() => setState({ panel: 'none' })} aria-label="Close">
          {Icon.close}
        </button>
      </header>
      <div className="portal-list">
        {REALMS.map((r, i) => (
          <motion.button
            key={r.id}
            className="portal-item"
            style={{ ['--accent' as string]: r.colorA }}
            onClick={() => focusPortal(r.id)}
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.06 * i, duration: 0.4 }}
          >
            <span className="pi-code">{r.code}</span>
            <span className="pi-text">
              <b>{r.name}</b>
              <small>{r.tagline}</small>
            </span>
          </motion.button>
        ))}
      </div>
    </motion.div>
  );
}

function FocusCard() {
  const focused = useWorld((s) => s.focused);
  const touring = useWorld((s) => s.touring);
  const traveling = useWorld((s) => s.traveling);
  const scene = useWorld((s) => s.scene);
  if (!focused || scene !== 'main') return null;
  const r = realmById(focused);
  return (
    <AnimatePresence mode="wait">
      <motion.div className="focus-card" key={focused} style={{ ['--accent' as string]: r.colorA }} {...panelAnim}>
        <div className="fc-code">Realm {r.code}</div>
        <h2>{r.name}</h2>
        <p className="fc-tag">{r.tagline}</p>
        <p>{r.description}</p>
        <div className="fc-actions">
          <button className="btn btn-primary" disabled={traveling} onClick={() => enterRealm(r.id)}>
            <span>Enter realm</span>
            <i className="btn-arrow" />
          </button>
          {!touring && (
            <button className="btn btn-ghost" disabled={traveling} onClick={unfocus}>
              Back
            </button>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}

function RealmHUD({ scene }: { scene: RealmId }) {
  const traveling = useWorld((s) => s.traveling);
  const gmode = useWorld((s) => s.gravityMode);
  const shape = useWorld((s) => s.particleShape);
  const awake = useWorld((s) => s.voidAwake);
  const r = realmById(scene);
  return (
    <>
      <motion.div className="realm-card" style={{ ['--accent' as string]: r.colorA }} {...panelAnim}>
        <div className="fc-code">Realm {r.code}</div>
        <h2>{r.name}</h2>
        <ul>
          {r.controls.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </motion.div>
      <motion.div className="dock realm-dock" {...panelAnim}>
        <button className="dock-btn" disabled={traveling} onClick={returnToNexus}>
          {Icon.back}
          <span>Return to Nexus</span>
        </button>
        {scene === 'gravity' && (
          <div className="seg dock-seg" role="group" aria-label="Gravity mode">
            {(['normal', 'zero', 'inverted'] as const).map((m) => (
              <button key={m} className={gmode === m ? 'active' : ''} onClick={() => setState({ gravityMode: m })}>
                {m === 'zero' ? 'Zero-G' : m}
              </button>
            ))}
          </div>
        )}
        {scene === 'particle' && (
          <div className="seg dock-seg" role="group" aria-label="Formation">
            {SHAPE_NAMES.map((n, i) => (
              <button key={n} className={shape === i ? 'active' : ''} onClick={() => pickShape(i)}>
                {n}
              </button>
            ))}
          </div>
        )}
        {scene === 'void' && (
          <button className={`dock-btn transform ${awake ? 'is-running' : ''}`} onClick={() => setState({ voidAwake: !awake })}>
            {Icon.transform}
            <span>{awake ? 'Let it sleep' : 'Awaken the source'}</span>
          </button>
        )}
        <button className="dock-btn" onClick={() => resetCamera()}>
          {Icon.reset}
          <span>Reset view</span>
        </button>
      </motion.div>
    </>
  );
}

function HelpPanel() {
  return (
    <motion.div className="panel help" {...panelAnim}>
      <header>
        <h3>How to explore</h3>
        <button className="icon-btn sm" onClick={() => setState({ panel: 'none' })} aria-label="Close">
          {Icon.close}
        </button>
      </header>
      <div className="help-grid">
        <div>
          <b>Look around</b>
          <span>Drag with the mouse, or one finger on touch screens</span>
        </div>
        <div>
          <b>Zoom</b>
          <span>Scroll wheel, or pinch with two fingers</span>
        </div>
        <div>
          <b>Portals</b>
          <span>Click a glowing ring, or open Portals, then Enter realm</span>
        </div>
        <div>
          <b>Explore</b>
          <span>A guided camera tour past every portal</span>
        </div>
        <div>
          <b>Transform the World</b>
          <span>Breaks the city into light and rebuilds the world in a new state. Click again to return.</span>
        </div>
        <div>
          <b>Reset view</b>
          <span>Glides the camera back to the overview</span>
        </div>
      </div>
      <button
        className="btn btn-ghost"
        onClick={() => {
          setState({ panel: 'none', tutorialOpen: true });
        }}
      >
        Replay the tutorial
      </button>
    </motion.div>
  );
}

const TUTORIAL = [
  { title: 'Welcome to NEXUS', text: 'Everything here is alive and built in real time. Drag to look around and scroll (or pinch) to move closer.' },
  { title: 'Four realms', text: 'Each glowing portal leads to a different world. Click one, or use Portals in the dock below.' },
  { title: 'Change the world', text: 'Press Transform the World to break the city into light and rebuild everything in a new state.' },
];

function Tutorial() {
  const open = useWorld((s) => s.tutorialOpen);
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (open) setStep(0);
  }, [open]);
  const close = () => {
    localStorage.setItem('nexus-tutorial-seen', '1');
    setState({ tutorialOpen: false });
  };
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="tutorial" {...panelAnim}>
          <AnimatePresence mode="wait">
            <motion.div key={step} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.35 }}>
              <div className="fc-code">
                {step + 1} / {TUTORIAL.length}
              </div>
              <h3>{TUTORIAL[step].title}</h3>
              <p>{TUTORIAL[step].text}</p>
            </motion.div>
          </AnimatePresence>
          <div className="tut-actions">
            <button className="btn btn-ghost" onClick={close}>
              Skip
            </button>
            <button className="btn btn-primary" onClick={() => (step < TUTORIAL.length - 1 ? setStep(step + 1) : close())}>
              <span>{step < TUTORIAL.length - 1 ? 'Next' : 'Start exploring'}</span>
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Toast() {
  const toast = useWorld((s) => s.toast);
  return (
    <AnimatePresence>
      {toast && (
        <motion.div className="toast" key={toast.id} initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
          {toast.text}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function HUD() {
  const phase = useWorld((s) => s.phase);
  const scene = useWorld((s) => s.scene);
  const panel = useWorld((s) => s.panel);
  const focused = useWorld((s) => s.focused);
  const touring = useWorld((s) => s.touring);

  // keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = getState();
      if (st.phase !== 'explore' || e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (st.traveling || st.transforming) return;
      if (e.key === 'Escape' && st.tutorialOpen) {
        localStorage.setItem('nexus-tutorial-seen', '1');
        setState({ tutorialOpen: false });
        return;
      }
      if (e.key === 'Escape') {
        if (getState().panel !== 'none') setState({ panel: 'none' });
        else if (getState().touring) stopTour();
        else if (getState().focused) unfocus();
      }
      if (e.key.toLowerCase() === 'r') {
        if (getState().touring) stopTour();
        else if (getState().focused) unfocus();
        else resetCamera();
      }
      if (e.key.toLowerCase() === 'm') toggleSound();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (phase !== 'explore') return <Toast />;
  return (
    <div className="hud">
      <TopBar />
      <AnimatePresence mode="wait">{scene === 'main' ? <MainDock key="main" /> : <RealmHUD key={scene} scene={scene as RealmId} />}</AnimatePresence>
      <AnimatePresence>
        {panel === 'settings' && <SettingsPanel key="settings" />}
        {panel === 'help' && <HelpPanel key="help" />}
        {panel === 'portals' && scene === 'main' && !focused && !touring && <PortalPanel key="portals" />}
      </AnimatePresence>
      <FocusCard />
      <Tutorial />
      <Toast />
    </div>
  );
}
