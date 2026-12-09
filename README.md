# NEXUS — The Living Digital World

An interactive, cinematic 3D web experience built with React, Three.js and React Three Fiber.
Everything you see (terrain, buildings, sky, particles, sound) is generated in code at runtime:
there are no downloaded 3D models, textures or audio files.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
npm run preview    # serve the production build
```

Needs Node 20+ and a browser with WebGL 2 (any current Chrome, Edge, Firefox or Safari).

## What's inside

| Area | Where |
| --- | --- |
| Global state (React-free per-frame values in `fx`) | `src/hooks/useWorldState.ts` |
| Camera controller (orbit, touch, pinch, parallax, damping) | `src/animations/CameraRig.tsx` |
| Camera paths / flights | `src/animations/CameraAnimations.ts` |
| Transform the World, portal travel, guided tour | `src/animations/WorldTransitions.ts` |
| Cinematic intro | `src/scenes/IntroScene.tsx` |
| Main world | `src/scenes/MainWorld.tsx` |
| Realms | `src/scenes/GravityRealm.tsx`, `NeonRealm.tsx`, `ParticleRealm.tsx`, `VoidRealm.tsx` |
| Procedural terrain, city layouts, particle shapes | `src/utils/assets.ts` |
| Procedural tower models | `src/components/Buildings.ts` |
| GLSL shaders | `src/shaders/` |
| Procedural Web Audio sound engine | `src/hooks/useSound.ts` |
| Quality presets + device detection | `src/utils/performanceHelpers.ts` |
| Loading tasks (real progress) | `src/utils/initTasks.ts` |

## Controls

- **Drag** (or one finger) to orbit, **scroll** (or pinch) to zoom
- Click a **portal** or open **Portals**, then **Enter realm**
- **Explore** runs a guided camera tour, **Transform the World** switches between Aurora and Solaris
- Keyboard: `R` reset view · `M` sound · `Esc` close or back

## Credits

Fonts: Michroma and Sora (SIL Open Font License, bundled via Fontsource).
Simplex noise GLSL: Ashima Arts / Stefan Gustavson (MIT).
