import gsap from 'gsap';
import * as THREE from 'three';
import { angleDelta } from '../utils/animationHelpers';
import { rig, syncOrbitFromCamera, type OrbitHome } from './CameraRig';

let camTl: gsap.core.Timeline | null = null;
let pending: (() => void)[] = [];

/** Stops any camera move. Awaiting code is released (never left hanging). */
export function killCameraTweens() {
  camTl?.kill();
  camTl = null;
  const p = pending;
  pending = [];
  p.forEach((r) => r());
}

function track(resolve: () => void) {
  const done = () => {
    pending = pending.filter((r) => r !== done);
    resolve();
  };
  pending.push(done);
  return done;
}

// the user grabbing the camera cancels a glide (e.g. Reset view) instead of being ignored
rig.onUserInterrupt = () => {
  if (camTl && rig.mode === 'orbit') killCameraTweens();
};

interface FlyOpts {
  duration?: number;
  ease?: string;
  smooth?: number;
}

/** Moves the camera along an eased path, then hands control back to the user (orbit). */
export function flyTo(pos: THREE.Vector3, look: THREE.Vector3, opts: FlyOpts = {}): Promise<void> {
  killCameraTweens();
  rig.mode = 'path';
  rig.pathPos.copy(rig.base);
  rig.pathTarget.copy(rig.look);
  rig.smooth = opts.smooth ?? 3;
  const duration = opts.duration ?? 2.4;
  const ease = opts.ease ?? 'power2.inOut';
  return new Promise((resolve) => {
    const done = track(resolve);
    camTl = gsap.timeline({ onComplete: done });
    camTl.to(rig.pathPos, { x: pos.x, y: pos.y, z: pos.z, duration, ease }, 0);
    camTl.to(rig.pathTarget, { x: look.x, y: look.y, z: look.z, duration, ease }, 0);
  });
}

/** Flies along a curve through several points (used for tours and cinematic sweeps). */
export function flyAlong(points: THREE.Vector3[], look: THREE.Vector3 | ((t: number) => THREE.Vector3), opts: FlyOpts = {}): Promise<void> {
  killCameraTweens();
  rig.mode = 'path';
  rig.pathPos.copy(rig.base);
  rig.pathTarget.copy(rig.look);
  rig.smooth = opts.smooth ?? 3;
  const curve = new THREE.CatmullRomCurve3([rig.base.clone(), ...points], false, 'centripetal');
  const startLook = rig.look.clone();
  const p = { t: 0 };
  return new Promise((resolve) => {
    const done = track(resolve);
    camTl = gsap.timeline({ onComplete: done });
    camTl.to(p, {
      t: 1,
      duration: opts.duration ?? 6,
      ease: opts.ease ?? 'sine.inOut',
      onUpdate: () => {
        curve.getPoint(p.t, rig.pathPos);
        const l = typeof look === 'function' ? look(p.t) : look;
        rig.pathTarget.copy(startLook).lerp(l, Math.min(1, p.t * 3));
      },
    });
  });
}

/** Returns to orbit mode and eases the orbit values to a resting view. */
export function orbitTo(home: Partial<OrbitHome>, duration = 2.6, ease = 'power3.inOut'): Promise<void> {
  killCameraTweens();
  if (rig.mode !== 'orbit') syncOrbitFromCamera();
  rig.smooth = 2.4;
  const target = home.target ?? rig.home.target;
  const theta = rig.theta + angleDelta(rig.theta, home.theta ?? rig.home.theta);
  return new Promise((resolve) => {
    const done = track(resolve);
    camTl = gsap.timeline({ onComplete: done });
    camTl.to(rig, { theta, phi: home.phi ?? rig.home.phi, radius: home.radius ?? rig.home.radius, duration, ease }, 0);
    camTl.to(rig.target, { x: target[0], y: target[1], z: target[2], duration, ease }, 0);
  });
}

export function resetCamera(): Promise<void> {
  rig.lastInput = performance.now();
  return orbitTo(rig.home, 2.4);
}
