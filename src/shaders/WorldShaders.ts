import * as THREE from 'three';
import { NOISE_GLSL, FOG_GLSL, shared } from './common';

/** Procedural nebula sky that blends between the two world palettes. */
export function makeNebulaMaterial(palette: { a: [string, string, string]; b: [string, string, string] }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uMorph: shared.uMorph,
      uA0: { value: new THREE.Color(palette.a[0]) },
      uA1: { value: new THREE.Color(palette.a[1]) },
      uA2: { value: new THREE.Color(palette.a[2]) },
      uB0: { value: new THREE.Color(palette.b[0]) },
      uB1: { value: new THREE.Color(palette.b[1]) },
      uB2: { value: new THREE.Color(palette.b[2]) },
      uIntensity: { value: 1 },
    },
    vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `
      ${NOISE_GLSL}
      uniform float uTime; uniform float uMorph; uniform float uIntensity;
      uniform vec3 uA0; uniform vec3 uA1; uniform vec3 uA2; uniform vec3 uB0; uniform vec3 uB1; uniform vec3 uB2;
      varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float t = uTime*0.004;
        float n1 = fbm(d*1.6 + vec3(t, 0.0, -t));
        float n2 = fbm(d*3.2 + vec3(-t*2.0, 4.0, n1*1.5));
        float bk = d.y*2.2 - n1*0.8; float band = exp(-bk*bk);
        vec3 c0 = mix(uA0, uB0, uMorph); vec3 c1 = mix(uA1, uB1, uMorph); vec3 c2 = mix(uA2, uB2, uMorph);
        vec3 col = c0;
        col = mix(col, c1, smoothstep(-0.1, 0.6, n1) * (0.35 + band*0.65));
        col = mix(col, c2, smoothstep(0.15, 0.75, n2) * band * 0.75);
        // dark dust lanes
        float dust = smoothstep(0.05, 0.4, fbm(d*5.0 + 11.0));
        col *= 1.0 - dust*band*0.45;
        // horizon haze
        col += c1 * pow(max(1.0 - abs(d.y), 0.0), 8.0) * 0.12;
        gl_FragColor = vec4(col * uIntensity, 1.0);
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
}

/** Banded gas planet with lighting from a fixed sun direction. */
export function makePlanetMaterial(colA: string, colB: string, seed: number) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uA: { value: new THREE.Color(colA) },
      uB: { value: new THREE.Color(colB) },
      uSeed: { value: seed },
      uSun: { value: new THREE.Vector3(-0.6, 0.35, 0.7).normalize() },
    },
    vertexShader: /* glsl */ `varying vec3 vN; varying vec3 vP; varying vec3 vWN; void main(){ vP=position; vN=normalize(normalMatrix*normal); vWN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
    fragmentShader: /* glsl */ `
      ${NOISE_GLSL}
      uniform float uTime; uniform vec3 uA; uniform vec3 uB; uniform float uSeed; uniform vec3 uSun;
      varying vec3 vN; varying vec3 vP; varying vec3 vWN;
      void main(){
        vec3 p = normalize(vP);
        float bands = sin(p.y*14.0 + fbm3(p*3.0 + uSeed + vec3(uTime*0.01,0,0))*3.0)*0.5+0.5;
        vec3 col = mix(uA, uB, bands);
        float light = smoothstep(-0.15, 0.6, dot(vWN, uSun));
        float rim = pow(max(1.0 - abs(vN.z), 0.0), 3.0);
        col = col * (0.04 + light*0.9) + uB*rim*0.35*light;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

/** Planet ring with dusty bands. */
export function makePlanetRingMaterial(col: string, inner: number, outer: number) {
  return new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new THREE.Color(col) }, uInner: { value: inner }, uOuter: { value: outer } },
    vertexShader: /* glsl */ `varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
    fragmentShader: /* glsl */ `
      uniform vec3 uCol; uniform float uInner; uniform float uOuter; varying vec3 vP;
      float h(float x){ return fract(sin(x*91.3)*43758.5); }
      void main(){
        float r = (length(vP.xy) - uInner) / (uOuter - uInner);
        float b = h(floor(r*40.0)) * 0.6 + 0.4;
        float gap = smoothstep(0.55, 0.57, r) * (1.0 - smoothstep(0.64, 0.66, r));
        float a = b * smoothstep(0.0, 0.08, r) * (1.0 - smoothstep(0.9, 1.0, r)) * (1.0 - gap*0.85) * 0.55;
        gl_FragColor = vec4(uCol*b, a);
      }`,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}

/** Billboarded cloud puffs, instanced, drifting slowly. */
export function makeCloudMaterial(tex: THREE.Texture) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uMap: { value: tex },
      uMorph: shared.uMorph,
      uFogColor: shared.uFogColor,
      uFogDensity: shared.uFogDensity,
      uOpacity: { value: 0.55 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime; varying vec2 vUv; varying float vDist; varying float vSeed;
      void main(){
        vUv = uv;
        vec3 c = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        float s = length(instanceMatrix[0].xyz);
        float seed = fract(sin(dot(c.xz, vec2(12.9898,78.233)))*43758.5453);
        vSeed = seed;
        // slow drift around the world
        float ang = uTime*0.004*(0.5+seed);
        c.xz = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * c.xz;
        c.y += sin(uTime*0.1 + seed*10.0)*0.8;
        vec4 mv = modelViewMatrix * vec4(c, 1.0);
        float rot = seed*6.28 + uTime*0.01*(seed-0.5);
        vec2 q = mat2(cos(rot), -sin(rot), sin(rot), cos(rot)) * position.xy;
        mv.xy += q * s;
        vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      ${FOG_GLSL}
      uniform sampler2D uMap; uniform float uMorph; uniform float uOpacity; varying vec2 vUv; varying float vDist; varying float vSeed;
      void main(){
        vec4 t = texture2D(uMap, vUv);
        vec3 cA = mix(vec3(0.16,0.2,0.42), vec3(0.32,0.26,0.6), vSeed);
        vec3 cB = mix(vec3(0.55,0.25,0.42), vec3(0.85,0.5,0.32), vSeed);
        vec3 col = mix(cA, cB, uMorph);
        col = applyFog(col, vDist*0.6);
        float near = smoothstep(4.0, 22.0, vDist);
        gl_FragColor = vec4(col, t.a * uOpacity * near);
      }`,
    transparent: true,
    depthWrite: false,
  });
}

/**
 * Futuristic buildings: reflective glass facades with floor lines and steady,
 * anti-aliased lit windows; brushed-metal trim; glowing accent rings. Reads
 * the per-vertex `aPart` (0 glass, 1 metal, 2 accent) of the tower models.
 */
export function makeBuildingMaterial(opts: { win: string; win2: string; base?: string; rim?: string; density?: number; crown?: number; seed?: number }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uWin: { value: new THREE.Color(opts.win) },
      uWin2: { value: new THREE.Color(opts.win2) },
      uBase: { value: new THREE.Color(opts.base ?? '#0c1428') },
      uRim: { value: new THREE.Color(opts.rim ?? opts.win) },
      uDensity: { value: opts.density ?? 0.4 },
      uCrown: { value: opts.crown ?? 0 },
      uSeed: { value: opts.seed ?? 0 },
      uFogColor: shared.uFogColor,
      uFogDensity: shared.uFogDensity,
      uFlash: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aPart;
      uniform float uSeed;
      varying vec3 vLocal; varying vec3 vScale; varying vec3 vNW; varying vec3 vNL; varying vec3 vWorld; varying float vSeed; varying float vDist; varying float vPart;
      void main(){
        mat4 m = modelMatrix;
        #ifdef USE_INSTANCING
          m = modelMatrix * instanceMatrix;
        #endif
        vec4 w = m * vec4(position, 1.0);
        vWorld = w.xyz;
        vLocal = position;
        vNL = normal;
        vPart = aPart;
        vScale = vec3(length(m[0].xyz), length(m[1].xyz), length(m[2].xyz));
        vNW = normalize(mat3(m) * (normal / (vScale*vScale)));
        vec2 seedPos = vec2(0.0);
        #ifdef USE_INSTANCING
          seedPos = instanceMatrix[3].xz;
        #endif
        vSeed = fract(sin(dot(seedPos + uSeed, vec2(12.9898, 78.233))) * 43758.5453);
        vec4 mv = viewMatrix * w;
        vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      ${FOG_GLSL}
      uniform float uTime; uniform vec3 uWin; uniform vec3 uWin2; uniform vec3 uBase; uniform vec3 uRim; uniform float uDensity; uniform float uFlash; uniform float uCrown;
      varying vec3 vLocal; varying vec3 vScale; varying vec3 vNW; varying vec3 vNL; varying vec3 vWorld; varying float vSeed; varying float vDist; varying float vPart;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      void main(){
        vec3 n = normalize(vNW);
        vec3 V = normalize(cameraPosition - vWorld);
        vec3 L = normalize(vec3(-0.45, 0.8, 0.35));
        float diff = max(dot(n, L), 0.0);
        float ndv = max(dot(n, V), 0.0);
        float fres = pow(max(1.0 - ndv, 0.0), 4.0);
        vec3 R = reflect(-V, n);
        float sky = clamp(R.y*0.5 + 0.5, 0.0, 1.0);
        vec3 env = mix(uFogColor*1.2, mix(uRim, vec3(0.75,0.82,1.0), 0.45)*0.5, smoothstep(0.35, 1.0, sky));
        float spec = pow(max(dot(R, L), 0.0), 40.0);
        vec3 p = vLocal * vScale;
        vec3 col;
        int part = int(vPart + 0.5);
        if (part == 2) {
          col = uRim * (2.2 + uFlash*2.0);
        } else if (part == 1) {
          col = vec3(0.1, 0.11, 0.15) * (0.25 + diff*0.9) + env*(0.15 + fres*0.9) + vec3(spec*0.6);
        } else {
          // glass facade
          col = uBase * (0.3 + diff*0.55) + env*(0.18 + fres*0.75) + vec3(spec)*0.5;
          if (abs(vNL.y) < 0.55) {
            float u;
            if (abs(vNL.x) > 0.8) u = p.z; else if (abs(vNL.z) > 0.8) u = p.x; else u = atan(vLocal.z, vLocal.x + 1e-5) * vScale.x * 0.5;
            vec2 g = vec2(u*2.2, p.y*2.6);
            vec2 fw = max(fwidth(g), vec2(1e-3));
            float lod = smoothstep(0.22, 0.55, max(fw.x, fw.y));
            vec2 id = floor(g); vec2 f = fract(g);
            // floor lines (mullions) – faded out when they get too small to resolve
            float floorLine = (1.0 - smoothstep(0.0, fw.y*1.5 + 0.02, f.y)) * (1.0 - lod);
            col *= 1.0 - floorLine*0.45;
            float win = smoothstep(0.16, 0.16 + fw.x*1.5, f.x) * (1.0 - smoothstep(0.84 - fw.x*1.5, 0.84, f.x)) * smoothstep(0.3, 0.3 + fw.y*1.5, f.y) * (1.0 - smoothstep(0.78 - fw.y*1.5, 0.78, f.y));
            float r = h21(id + vSeed*91.0);
            float on = step(1.0 - uDensity, r);
            // filtered: far away the window grid becomes its average brightness, so it cannot shimmer
            float lit = mix(win * on, uDensity * 0.36, lod);
            float breathe = 0.85 + 0.15*sin(uTime*0.25 + r*40.0);
            vec3 wc = mix(uWin, uWin2, step(0.78, h21(id*1.7 + vSeed)));
            col += wc * lit * breathe * 1.25;
          }
          col += uRim * uCrown * smoothstep(vScale.y - 0.3, vScale.y, p.y) * 1.2;
        }
        col += uRim * uFlash * 0.25;
        col = applyFog(col, vDist);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

/** Glowing ground grid with travelling pulses and a click ripple (Neon / Gravity realms). */
export function makeGridMaterial(opts: { colA: string; colB: string; scale?: number; fade?: number; well?: number }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uColA: { value: new THREE.Color(opts.colA) },
      uColB: { value: new THREE.Color(opts.colB) },
      uScale: { value: opts.scale ?? 0.25 },
      uFade: { value: opts.fade ?? 0.012 },
      uWell: { value: opts.well ?? 0 },
      uRipple: { value: new THREE.Vector4(0, 0, -100, 0) }, // x, z, startTime, strength
      uRipple2: { value: new THREE.Vector4(0, 0, -100, 0) },
      uWellPulse: { value: 0 },
    },
    vertexShader: /* glsl */ `
      uniform float uWell; uniform float uTime; uniform vec4 uRipple; uniform float uWellPulse;
      varying vec3 vW; varying float vDepth;
      void main(){
        vec3 p = position;
        float r = length(p.xz);
        float depth = 0.0;
        if (uWell > 0.0) {
          depth = -uWell / (r*0.25 + 1.0);
          float rt = uTime - uRipple.z;
          depth += sin(r*0.5 - rt*6.0) * exp(-rt*1.2) * (1.0 - smoothstep(rt*14.0-8.0, rt*14.0+4.0, r)) * 2.5 * step(0.0, rt);
          depth *= 1.0 + uWellPulse*0.4;
        }
        p.y += depth;
        vDepth = depth;
        vec4 w = modelMatrix * vec4(p, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uColA; uniform vec3 uColB; uniform float uScale; uniform float uFade; uniform vec4 uRipple; uniform vec4 uRipple2;
      varying vec3 vW; varying float vDepth;
      float gridLine(vec2 p, float w){ vec2 g = abs(fract(p - 0.5) - 0.5) / fwidth(p); return 1.0 - min(min(g.x, g.y)/w, 1.0); }
      void main(){
        vec2 p = vW.xz * uScale;
        float g1 = gridLine(p, 1.2);
        float g2 = gridLine(p*0.2, 1.6);
        // pulses travelling along the lines
        float px = smoothstep(0.96, 1.0, sin(vW.x*0.12 - uTime*2.2 + floor(p.y)*1.7)*0.5+0.5);
        float pz = smoothstep(0.96, 1.0, sin(vW.z*0.12 + uTime*1.8 + floor(p.x)*2.3)*0.5+0.5);
        float onX = 1.0 - min(abs(fract(p.y-0.5)-0.5)/fwidth(p.y)/1.2, 1.0);
        float onZ = 1.0 - min(abs(fract(p.x-0.5)-0.5)/fwidth(p.x)/1.2, 1.0);
        float pulses = px*onX + pz*onZ;
        float dist = length(vW.xz);
        float fade = exp(-dist*uFade);
        vec3 col = uColA * g1 * 0.35 + uColB * g2 * 0.7 + mix(uColA, vec3(1.0), 0.3) * pulses * 2.0;
        // click ripples
        for (int i = 0; i < 2; i++) {
          vec4 R = i == 0 ? uRipple : uRipple2;
          float rt = uTime - R.z;
          if (rt > 0.0 && rt < 4.0) {
            float d = length(vW.xz - R.xy);
            float rk = (d - rt*18.0)/2.0; float ring = exp(-rk*rk) * (1.0 - rt/4.0) * R.w;
            col += mix(uColB, vec3(1.0), 0.4) * ring * (0.5 + g1*3.0);
          }
        }
        col += uColA * clamp(-vDepth*0.04, 0.0, 1.0) * 0.6;
        gl_FragColor = vec4(col * fade, 1.0);
      }`,
  });
}

/** Hologram surface: scan lines, flicker, fresnel. */
export function makeHologramMaterial(col: string) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uCol: { value: new THREE.Color(col) }, uGlitch: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform float uTime; uniform float uGlitch;
      varying vec3 vN; varying vec3 vView; varying vec3 vW;
      void main(){
        vec3 p = position;
        float g = step(0.97, fract(sin(floor(uTime*8.0)*12.9898)*43758.5)) + uGlitch;
        p.x += sin(p.y*30.0 + uTime*50.0) * 0.04 * g;
        vec4 w = modelMatrix * vec4(p,1.0);
        vW = w.xyz;
        vec4 mv = viewMatrix * w;
        vView = -mv.xyz;
        vN = normalize(normalMatrix*normal);
        gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uCol; varying vec3 vN; varying vec3 vView; varying vec3 vW;
      void main(){
        float fres = pow(max(1.0 - abs(dot(normalize(vN), normalize(vView))), 0.0), 2.0);
        float scan = sin(vW.y*40.0 - uTime*6.0)*0.5+0.5;
        float band = smoothstep(0.9, 1.0, sin(vW.y*1.5 - uTime*2.0)*0.5+0.5);
        float flick = 0.85 + 0.15*sin(uTime*30.0);
        float a = (fres*0.9 + scan*0.25 + band*0.6) * flick;
        gl_FragColor = vec4(uCol*a*1.8, a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}
