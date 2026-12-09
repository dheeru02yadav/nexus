import gsap from 'gsap';
import * as THREE from 'three';
import { fx, getState, setState, showToast, type RealmId } from '../hooks/useWorldState';
import { sound } from '../hooks/useSound';
import { CORE_POS, REALMS, portalPosition, realmById } from '../data/realms';
import { flyAlong, flyTo, killCameraTweens, orbitTo } from './CameraAnimations';
import { applyHome, rig, sphericalToVec, syncOrbitFromCamera } from './CameraRig';

let tl: gsap.core.Timeline | null = null;

/** Flash overlay element (rendered by the HUD). */
function flash(to: number, duration: number) {
  return gsap.to('#flash', { opacity: to, duration, ease: 'power2.inOut' });
}

/**
 * TRANSFORM THE WORLD — a ~11 s directed sequence: the camera sweeps, the core
 * charges (anticipation), a shock-wave rolls out, the city breaks into
 * particles, islands drift to new positions, the sky changes and particles
 * reform into new structures. Plays in reverse to go back.
 */
export function transformWorld() {
  const s = getState();
  if (s.transforming || s.scene !== 'main' || s.traveling) return;
  const to: 0 | 1 = s.worldState === 0 ? 1 : 0;
  setState({ transforming: true, focused: null, touring: false, panel: 'none' });
  rig.userInput = false;
  sound.riser(2.4);

  tl?.kill();
  tl = gsap.timeline({
    onComplete: () => {
      setState({ transforming: false, worldState: to });
      rig.userInput = true;
      showToast(to === 1 ? 'World state: SOLARIS' : 'World state: AURORA');
    },
  });

  // camera: low dramatic sweep around the hub, then back to a beautiful overview
  const startTheta = rig.theta;
  const look = new THREE.Vector3(0, 6, 0);
  const pts = [0.6, 1.4, 2.3, 3.0].map((k, i) => sphericalToVec(look, [52, 44, 58, 66][i], [1.32, 1.42, 1.2, 1.1][i], startTheta + k, new THREE.Vector3()));
  flyAlong(pts, look, { duration: 8.2, ease: 'sine.inOut', smooth: 2 });
  tl.call(() => void orbitTo({ theta: startTheta + 3.4, phi: 1.12, radius: 82, target: [0, 4, 0] }, 2.8), [], 8.0);

  // anticipation: the core charges up
  tl.to(fx, { coreBoost: 1, duration: 2.3, ease: 'power2.in' }, 0.2);
  // release: shock-wave
  tl.call(() => sound.boom(), [], 2.4);
  tl.fromTo(fx, { wave: 0.5, waveAlpha: 1 }, { wave: 160, duration: 3.6, ease: 'power2.out', immediateRender: false }, 2.4);
  tl.to(fx, { waveAlpha: 0, duration: 1.6, ease: 'power1.in' }, 4.4);
  // buildings break apart into particles and reform
  const d0 = to === 1 ? 0 : 1;
  const d1 = to === 1 ? 1 : 0;
  tl.fromTo(fx, { dissolve: d0 }, { dissolve: 0.5, duration: 2.2, ease: 'power2.out', immediateRender: false }, 2.5);
  tl.to(fx, { dissolve: d1, duration: 2.8, ease: 'power3.inOut' }, 4.9);
  // islands drift and the sky changes
  tl.to(fx, { islandMix: to, duration: 5, ease: 'power2.inOut' }, 2.9);
  tl.to(fx, { morph: to, duration: 4.5, ease: 'sine.inOut' }, 3.0);
  // follow-through: energy settles
  tl.to(fx, { coreBoost: 0.15, duration: 2.5, ease: 'power2.out' }, 6.4);
  tl.to(fx, { coreBoost: 0, duration: 2, ease: 'sine.out' }, 9);
  tl.call(() => sound.chime(), [], 7.6);
  tl.to({}, { duration: 0.1 }, 11);
}

/** Moves the camera to frame a portal and shows its info card. */
export function focusPortal(id: RealmId) {
  const s = getState();
  if (s.transforming || s.traveling || s.scene !== 'main') return;
  const realm = realmById(id);
  const p = portalPosition(realm);
  const dir = p.clone().setY(0).normalize();
  const camPos = p.clone().addScaledVector(dir, -15).add(new THREE.Vector3(0, 3.5, 0));
  setState({ focused: id, panel: 'none' });
  sound.click();
  flyTo(camPos, p, { duration: 2.6, ease: 'power3.inOut' }).then(() => {
    // stay framed on the portal, but let the user orbit around it
    if (getState().focused !== id || getState().touring) return;
    syncOrbitFromCamera();
    rig.minR = 8;
    rig.maxR = 40;
    rig.lastInput = performance.now() + 60000; // no auto-rotate while reading the card
  });
}

export function unfocus() {
  if (!getState().focused) return;
  setState({ focused: null });
  applyHome(rig.home);
  orbitTo(rig.home, 2.6);
}

/** Camera flies into the portal; on the white-out the realm mounts. */
export async function enterRealm(id: RealmId) {
  const s = getState();
  if (s.traveling || s.transforming) return;
  const realm = realmById(id);
  setState({ traveling: true, touring: false, panel: 'none', focused: id });
  rig.userInput = false;
  sound.portal();
  const p = portalPosition(realm);
  const dir = p.clone().setY(0).normalize();
  const front = p.clone().addScaledVector(dir, -11).add(new THREE.Vector3(0, 0.5, 0));
  await flyTo(front, p, { duration: 1.6, ease: 'power2.inOut' });
  sound.whoosh();
  gsap.to(fx, { warp: 1, duration: 1.2, ease: 'power2.in' });
  const through = p.clone().addScaledVector(dir, 6);
  const fly = flyTo(through, p.clone().addScaledVector(dir, 30), { duration: 1.5, ease: 'power3.in', smooth: 5 });
  await new Promise((r) => setTimeout(r, 950));
  await flash(1, 0.5);
  await fly;
  setState({ scene: id, focused: null });
  sound.setScene(id);
  gsap.to(fx, { warp: 0, duration: 1.4, ease: 'power2.out' });
  await new Promise((r) => setTimeout(r, 120));
  await flash(0, 1.1);
  setState({ traveling: false });
  rig.userInput = true;
}

export async function returnToNexus() {
  const s = getState();
  if (s.traveling || s.scene === 'main') return;
  const from = s.scene as RealmId;
  setState({ traveling: true, panel: 'none' });
  rig.userInput = false;
  sound.whoosh();
  killCameraTweens();
  gsap.to(fx, { warp: 1, duration: 0.8, ease: 'power2.in' });
  await flash(1, 0.8);
  returnFrom = from;
  setState({ scene: 'main' });
  sound.setScene('main');
  gsap.to(fx, { warp: 0, duration: 1.2, ease: 'power2.out' });
  await new Promise((r) => setTimeout(r, 150));
  await flash(0, 1.1);
  setState({ traveling: false });
  rig.userInput = true;
}

/** Realm the user is coming back from — the main world starts the camera at that portal. */
export let returnFrom: RealmId | null = null;
export function consumeReturnFrom() {
  const r = returnFrom;
  returnFrom = null;
  return r;
}

/** Guided tour: the camera glides past each portal in turn. */
export async function startTour() {
  const s = getState();
  if (s.transforming || s.traveling || s.scene !== 'main') return;
  setState({ touring: true, panel: 'none', focused: null });
  rig.userInput = false;
  sound.click();
  for (const r of REALMS) {
    if (!getState().touring) break;
    const p = portalPosition(r);
    const dir = p.clone().setY(0).normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    const cam = p.clone().addScaledVector(dir, -17).addScaledVector(side, 6).add(new THREE.Vector3(0, 4, 0));
    setState({ focused: r.id });
    await flyTo(cam, p, { duration: 3.4, ease: 'power2.inOut' });
    if (!getState().touring) break;
    await new Promise((res) => setTimeout(res, 2200));
  }
  if (getState().touring) {
    setState({ touring: false, focused: null });
    await orbitTo(rig.home, 3);
  }
  rig.userInput = true;
}

export function stopTour() {
  if (!getState().touring) return;
  setState({ touring: false, focused: null });
  rig.userInput = true;
  orbitTo(rig.home, 2.4);
}

export { CORE_POS };
