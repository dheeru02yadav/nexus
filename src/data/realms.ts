import * as THREE from 'three';
import type { RealmId } from '../hooks/useWorldState';

export interface RealmInfo {
  id: RealmId;
  name: string;
  code: string;
  tagline: string;
  description: string;
  colorA: string;
  colorB: string;
  style: number; // portal shader style
  angle: number; // placement around the hub
  radius: number;
  height: number;
  controls: string[];
}

export const REALMS: RealmInfo[] = [
  {
    id: 'gravity',
    name: 'Gravity Realm',
    code: 'A',
    tagline: 'Where mass bends the rules',
    description: 'A collapsed star holds a storm of rock in orbit. Pulse its gravity, fling stones, or switch the laws of motion.',
    colorA: '#8a5cff',
    colorB: '#ffb347',
    style: 0,
    angle: Math.PI * 0.25,
    radius: 44,
    height: 3,
    controls: ['Click a rock to fling it', 'Click empty space to send a gravity pulse', 'Switch gravity mode below'],
  },
  {
    id: 'neon',
    name: 'Neon Realm',
    code: 'B',
    tagline: 'A city that never powers down',
    description: 'An endless cyber metropolis of light. Holograms, traffic streams and energy lanes pulse through the grid.',
    colorA: '#ff3fb4',
    colorB: '#38e1ff',
    style: 1,
    angle: Math.PI * 0.75,
    radius: 46,
    height: -1,
    controls: ['Click the streets to send a light pulse', 'Click a hologram to reshape it', 'Drag to look around, scroll to zoom'],
  },
  {
    id: 'particle',
    name: 'Particle Realm',
    code: 'C',
    tagline: 'Matter as pure light',
    description: 'Hundreds of thousands of particles that flow, form shapes and explode at your touch.',
    colorA: '#38e1ff',
    colorB: '#f4f7ff',
    style: 2,
    angle: Math.PI * 1.25,
    radius: 44,
    height: 5,
    controls: ['Move the cursor to push particles', 'Click to trigger an energy explosion', 'Pick a formation below'],
  },
  {
    id: 'void',
    name: 'Void Realm',
    code: 'D',
    tagline: 'Something sleeps in the dark',
    description: 'Giant monoliths drift above cracked ground, circling a dormant energy source. Wake it up.',
    colorA: '#b06bff',
    colorB: '#2b0a4a',
    style: 3,
    angle: Math.PI * 1.75,
    radius: 46,
    height: 0,
    controls: ['Your cursor carries a light', 'Click the energy source to awaken it', 'Drag to orbit, scroll to zoom'],
  },
];

export const realmById = (id: RealmId) => REALMS.find((r) => r.id === id)!;

/** Where a portal stands in the main world. */
export function portalPosition(r: RealmInfo): THREE.Vector3 {
  return new THREE.Vector3(Math.sin(r.angle) * r.radius, r.height + 4.2, Math.cos(r.angle) * r.radius);
}
export function portalIslandPosition(r: RealmInfo): THREE.Vector3 {
  return new THREE.Vector3(Math.sin(r.angle) * r.radius, r.height, Math.cos(r.angle) * r.radius);
}

export const CORE_POS = new THREE.Vector3(0, 13, 0);
