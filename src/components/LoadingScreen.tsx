import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { setState, useWorld } from '../hooks/useWorldState';
import { toggleSound } from '../hooks/useSound';
import { runInitTasks } from '../utils/initTasks';
import { skipIntro } from '../scenes/IntroScene';

/** Particle canvas behind the loader: dust drifting into the centre. */
function LoaderParticles({ progress }: { progress: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const prog = useRef(progress);
  prog.current = progress;
  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    let raf = 0;
    const dpr = Math.min(2, window.devicePixelRatio);
    const resize = () => {
      cv.width = window.innerWidth * dpr;
      cv.height = window.innerHeight * dpr;
    };
    resize();
    window.addEventListener('resize', resize);
    const ps = Array.from({ length: 220 }, () => ({ a: Math.random() * Math.PI * 2, r: 80 + Math.random() * 600, s: 0.2 + Math.random() * 0.8, z: Math.random() }));
    const draw = () => {
      ctx.clearRect(0, 0, cv.width, cv.height);
      const cx = cv.width / 2;
      const cy = cv.height / 2;
      for (const p of ps) {
        p.r -= p.s * (0.6 + prog.current * 2.5) * dpr;
        p.a += 0.002 / p.s;
        if (p.r < 20) p.r = 500 + Math.random() * 300;
        const x = cx + Math.cos(p.a) * p.r * dpr * 0.8;
        const y = cy + Math.sin(p.a) * p.r * dpr * 0.45;
        const alpha = Math.min(1, p.r / 120) * (0.3 + p.z * 0.6);
        ctx.fillStyle = p.z > 0.85 ? `rgba(255,196,107,${alpha})` : p.z > 0.5 ? `rgba(138,92,255,${alpha})` : `rgba(56,225,255,${alpha})`;
        ctx.beginPath();
        ctx.arc(x, y, (0.6 + p.z * 1.4) * dpr, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);
  return <canvas ref={ref} className="loader-particles" />;
}

export function Logo({ size = 'lg' }: { size?: 'lg' | 'sm' }) {
  return (
    <div className={`logo logo-${size}`}>
      <svg viewBox="0 0 64 64" className="logo-mark" aria-hidden>
        <circle cx="32" cy="32" r="9" className="lm-core" />
        <circle cx="32" cy="32" r="18" className="lm-ring a" />
        <ellipse cx="32" cy="32" rx="28" ry="10" className="lm-ring b" />
        <ellipse cx="32" cy="32" rx="10" ry="28" className="lm-ring c" />
      </svg>
      <span className="logo-word">NEXUS</span>
    </div>
  );
}

export function LoadingScreen() {
  const phase = useWorld((s) => s.phase);
  const progress = useWorld((s) => s.loadProgress);
  const label = useWorld((s) => s.loadLabel);
  const [shown, setShown] = useState(0);

  useEffect(() => {
    runInitTasks();
  }, []);

  // the number eases toward the real progress but never runs ahead of it
  useEffect(() => {
    const o = { v: shown };
    const tw = gsap.to(o, { v: progress, duration: 0.6, ease: 'power2.out', onUpdate: () => setShown(o.v) });
    return () => {
      tw.kill();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress]);

  return (
    <AnimatePresence>
      {phase === 'loading' && (
        <motion.div className="loader" key="loader" exit={{ opacity: 0, filter: 'blur(8px)' }} transition={{ duration: 1.1, ease: [0.65, 0, 0.35, 1] }}>
          <LoaderParticles progress={progress} />
          <motion.div initial={{ opacity: 0, y: 12, letterSpacing: '0.6em' }} animate={{ opacity: 1, y: 0, letterSpacing: '0.38em' }} transition={{ duration: 1.8, ease: [0.16, 1, 0.3, 1] }}>
            <Logo />
          </motion.div>
          <div className="loader-sub">The Living Digital World</div>
          <div className="loader-bar">
            <div className="loader-fill" style={{ transform: `scaleX(${shown})` }} />
            <div className="loader-spark" style={{ left: `${shown * 100}%` }} />
          </div>
          <div className="loader-meta">
            <span>{label}</span>
            <span className="loader-pct">{Math.round(shown * 100)}%</span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function TitleScreen() {
  const phase = useWorld((s) => s.phase);
  const soundOn = useWorld((s) => s.soundOn);
  const quality = useWorld((s) => s.quality);
  const reason = useWorld((s) => s.qualityReason);
  const enter = () => {
    gsap.to('#fade', {
      opacity: 1,
      duration: 0.9,
      ease: 'power2.in',
      onComplete: () => {
        setState({ phase: 'intro' });
        gsap.to('#fade', { opacity: 0, duration: 0.6, delay: 0.2 });
      },
    });
  };
  return (
    <>
      <AnimatePresence>
        {phase === 'title' && (
          <motion.div className="title" key="title" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.8 } }} transition={{ duration: 1.6 }}>
            <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1.6, delay: 0.3, ease: [0.16, 1, 0.3, 1] }} className="title-block">
              <div className="eyebrow">An interactive 3D experience</div>
              <Logo />
              <p className="title-copy">A universe of floating islands, living energy and four hidden realms. Step through.</p>
              <div className="title-actions">
                <button className="btn btn-primary" onClick={enter}>
                  <span>Enter World</span>
                  <i className="btn-arrow" />
                </button>
                <button className={`btn btn-ghost ${soundOn ? 'is-on' : ''}`} onClick={() => toggleSound()} aria-pressed={soundOn}>
                  {soundOn ? 'Sound on' : 'Enable sound'}
                </button>
              </div>
              <div className="title-note">
                Quality: <b>{quality}</b>
                {reason && <> — chosen for {reason}</>} · change it anytime in Settings
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {phase === 'intro' && (
          <motion.button className="skip" key="skip" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 1.5 } }} exit={{ opacity: 0 }} onClick={skipIntro}>
            Skip intro <span>»</span>
          </motion.button>
        )}
      </AnimatePresence>
    </>
  );
}
