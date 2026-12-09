import { useFrame, useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import * as THREE from 'three';
import { fx, getState } from '../hooks/useWorldState';
import { clamp, damp } from '../utils/animationHelpers';

export interface OrbitHome {
  target: [number, number, number];
  theta: number;
  phi: number;
  radius: number;
  minR: number;
  maxR: number;
  minPhi: number;
  maxPhi: number;
  autoRotate: number;
  fov?: number;
}

/**
 * The single camera controller for every scene. Desired values are set by the
 * user (orbit) or by GSAP (cinematic paths) and the real camera always follows
 * them through frame-rate independent damping, so it can never jump.
 */
export const rig = {
  mode: 'orbit' as 'orbit' | 'path',
  target: new THREE.Vector3(),
  theta: 0,
  phi: 1.1,
  radius: 60,
  minR: 10,
  maxR: 120,
  minPhi: 0.2,
  maxPhi: 1.52,
  autoRotate: 0.03,
  pathPos: new THREE.Vector3(0, 0, 60),
  pathTarget: new THREE.Vector3(),
  base: new THREE.Vector3(0, 0, 60), // smoothed camera position without parallax
  look: new THREE.Vector3(), // smoothed look-at point
  smooth: 2.4,
  fov: 50,
  home: {
    target: [0, 0, 0],
    theta: 0,
    phi: 1.1,
    radius: 60,
    minR: 10,
    maxR: 120,
    minPhi: 0.2,
    maxPhi: 1.52,
    autoRotate: 0.03,
  } as OrbitHome,
  userInput: true,
  lastInput: 0,
  dragDist: 0,
  snap: false,
  parallax: 1,
  /** realms can listen for clicks on empty space */
  pointerRay: new THREE.Ray(),
  pointerType: 'mouse',
  onUserInterrupt: null as null | (() => void),
};

/** True when the last press moved far enough to count as a drag, not a click/tap. */
export function isDrag() {
  return rig.dragDist > (rig.pointerType === 'touch' ? 22 : 8);
}

const tmp = new THREE.Vector3();
const right = new THREE.Vector3();
const up = new THREE.Vector3();

export function sphericalToVec(target: THREE.Vector3, r: number, phi: number, theta: number, out: THREE.Vector3) {
  out.set(Math.sin(phi) * Math.sin(theta) * r, Math.cos(phi) * r, Math.sin(phi) * Math.cos(theta) * r).add(target);
  return out;
}

/** Converts the current camera into orbit parameters, so switching modes never jumps. */
export function syncOrbitFromCamera() {
  rig.target.copy(rig.look);
  tmp.copy(rig.base).sub(rig.look);
  const r = Math.max(0.001, tmp.length());
  rig.radius = r;
  rig.phi = Math.acos(clamp(tmp.y / r, -1, 1));
  rig.theta = Math.atan2(tmp.x, tmp.z);
  rig.mode = 'orbit';
}

export function applyHome(home: OrbitHome) {
  rig.home = home;
  rig.minR = home.minR;
  rig.maxR = home.maxR;
  rig.minPhi = home.minPhi;
  rig.maxPhi = home.maxPhi;
  rig.autoRotate = home.autoRotate;
  if (home.fov) rig.fov = home.fov;
}

/** Puts the camera somewhere instantly (used when a new scene mounts). */
export function placeCamera(pos: THREE.Vector3, look: THREE.Vector3) {
  rig.base.copy(pos);
  rig.look.copy(look);
  rig.pathPos.copy(pos);
  rig.pathTarget.copy(look);
  rig.snap = true;
}

export function CameraRig() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const gl = useThree((s) => s.gl);

  useEffect(() => {
    const el = gl.domElement;
    const pointers = new Map<number, { x: number; y: number }>();
    let pinch = 0;

    const onMove = (e: PointerEvent) => {
      fx.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      fx.pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
      const p = pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      rig.dragDist += Math.abs(dx) + Math.abs(dy);
      if (!rig.userInput || rig.mode !== 'orbit') return;
      rig.lastInput = performance.now();
      if (rig.dragDist > 4) rig.onUserInterrupt?.();
      if (pointers.size === 1) {
        const speed = e.pointerType === 'touch' ? 0.0065 : 0.0045;
        rig.theta -= dx * speed;
        rig.phi = clamp(rig.phi - dy * speed * 0.8, rig.minPhi, rig.maxPhi);
      } else if (pointers.size === 2) {
        const pts = [...pointers.values()];
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (pinch > 0) rig.radius = clamp(rig.radius * (pinch / d), rig.minR, rig.maxR);
        pinch = d;
      }
    };
    const onDown = (e: PointerEvent) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      rig.pointerType = e.pointerType;
      if (pointers.size === 1) rig.dragDist = 0;
      pinch = 0;
      fx.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      fx.pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
    };
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      pinch = 0;
    };
    const onWheel = (e: WheelEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest?.('.panel, .popover, .seg')) return; // let panels scroll
      e.preventDefault();
      if (!rig.userInput || rig.mode !== 'orbit') return;
      rig.lastInput = performance.now();
      rig.onUserInterrupt?.();
      rig.radius = clamp(rig.radius * Math.exp(e.deltaY * 0.0011), rig.minR, rig.maxR);
    };
    const onLeave = () => {
      fx.pointer.x = 0;
      fx.pointer.y = 0;
    };
    el.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('wheel', onWheel, { passive: false });
    document.addEventListener('pointerleave', onLeave);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('wheel', onWheel);
      document.removeEventListener('pointerleave', onLeave);
    };
  }, [gl]);

  const desired = new THREE.Vector3();
  const desiredLook = new THREE.Vector3();

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const reduce = getState().reduceMotion;
    if (rig.mode === 'orbit') {
      if (!reduce && performance.now() - rig.lastInput > 6000) rig.theta += rig.autoRotate * dt;
      const aspect = camera.aspect || 1;
      const fit = aspect < 1.2 ? Math.pow(1.2 / aspect, 0.75) : 1;
      sphericalToVec(rig.target, rig.radius * fit, rig.phi, rig.theta, desired);
      desiredLook.copy(rig.target);
    } else {
      desired.copy(rig.pathPos);
      desiredLook.copy(rig.pathTarget);
    }
    if (rig.snap) {
      rig.base.copy(desired);
      rig.look.copy(desiredLook);
      rig.snap = false;
    } else {
      const k = 1 - Math.exp(-rig.smooth * dt);
      rig.base.lerp(desired, k);
      rig.look.lerp(desiredLook, k);
    }

    // mouse parallax: a gentle drift of the camera, scaled with distance
    const par = reduce ? 0 : rig.parallax;
    fx.pointerSmooth.x = damp(fx.pointerSmooth.x, fx.pointer.x, 2, dt);
    fx.pointerSmooth.y = damp(fx.pointerSmooth.y, fx.pointer.y, 2, dt);
    const dist = rig.base.distanceTo(rig.look);
    camera.position.copy(rig.base);
    camera.lookAt(rig.look);
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    up.setFromMatrixColumn(camera.matrixWorld, 1);
    const amt = dist * 0.03 * par;
    camera.position.addScaledVector(right, fx.pointerSmooth.x * amt).addScaledVector(up, fx.pointerSmooth.y * amt * 0.6);
    camera.lookAt(rig.look);

    const fov = rig.fov + fx.warp * 22;
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = damp(camera.fov, fov, 3, dt);
      camera.updateProjectionMatrix();
    }
  });

  return null;
}
