import * as THREE from 'three';
import { NOISE_GLSL, FOG_GLSL, shared } from './common';

/** Turbulent plasma shell for energy cores: noise displacement + fresnel rim + flowing bands. */
export function makeEnergyMaterial(colorA: string, colorB: string) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
      uBoost: { value: 0 },
      uAlpha: { value: 1 },
    },
    vertexShader: /* glsl */ `
      ${NOISE_GLSL}
      uniform float uTime; uniform float uBoost;
      varying vec3 vN; varying vec3 vView; varying float vNoise; varying vec3 vPos;
      void main(){
        vec3 p = position;
        float n = fbm3(normal*1.6 + vec3(0.0, uTime*0.25, uTime*0.12));
        vNoise = n;
        p += normal * n * (0.22 + uBoost*0.25);
        vPos = p;
        vec4 mv = modelViewMatrix * vec4(p,1.0);
        vView = -mv.xyz;
        vN = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uColorA; uniform vec3 uColorB; uniform float uBoost; uniform float uAlpha;
      varying vec3 vN; varying vec3 vView; varying float vNoise; varying vec3 vPos;
      void main(){
        float fres = pow(max(1.0 - abs(dot(normalize(vN), normalize(vView))), 0.0), 2.2);
        float bands = sin(vPos.y*6.0 + vNoise*8.0 - uTime*1.6)*0.5+0.5;
        bands = smoothstep(0.75, 1.0, bands);
        vec3 col = mix(uColorB, uColorA, smoothstep(-0.3, 0.5, vNoise));
        vec3 c = col * (0.25 + fres*2.2 + bands*0.9) * (1.0 + uBoost*1.6);
        float a = clamp(0.35 + fres*0.9 + bands*0.4, 0.0, 1.0) * uAlpha;
        gl_FragColor = vec4(c, a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** Soft radial glow billboard (fake volumetric light). */
export function makeGlowMaterial(color: string, intensity = 1, power = 2.2) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uIntensity: { value: intensity }, uPower: { value: power } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main(){
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(0.0,0.0,0.0,1.0);
        vec2 s = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
        mv.xy += position.xy * s;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uIntensity; uniform float uPower; varying vec2 vUv;
      void main(){
        float d = length(vUv-0.5)*2.0;
        float g = pow(max(0.0, 1.0-d), uPower);
        gl_FragColor = vec4(uColor * g * uIntensity, g*uIntensity);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** Soft light shaft cone (open-ended cylinder) for fake volumetric rays. */
export function makeShaftMaterial(color: string, intensity = 0.4) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uColor: { value: new THREE.Color(color) }, uIntensity: { value: intensity } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vN; varying vec3 vView;
      void main(){ vUv=uv; vec4 mv=modelViewMatrix*vec4(position,1.0); vView=-mv.xyz; vN=normalize(normalMatrix*normal); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uColor; uniform float uIntensity; varying vec2 vUv; varying vec3 vN; varying vec3 vView;
      void main(){
        float facing = clamp(abs(dot(normalize(vN), normalize(vView + 1e-4))), 0.0, 1.0);
        float along = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.6);
        float flicker = 0.85 + 0.15*sin(uTime*1.3 + vUv.x*30.0);
        float a = facing*facing * along * uIntensity * flicker;
        gl_FragColor = vec4(uColor*a, a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

/** Expanding shock-wave: a thin glowing band at radius uR on a ground plane. */
export function makeWaveMaterial(color: string) {
  return new THREE.ShaderMaterial({
    uniforms: { uR: { value: 0 }, uAlpha: { value: 0 }, uColor: { value: new THREE.Color(color) }, uWidth: { value: 3 } },
    vertexShader: /* glsl */ `varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
    fragmentShader: /* glsl */ `
      uniform float uR; uniform float uAlpha; uniform vec3 uColor; uniform float uWidth; varying vec3 vP;
      void main(){
        float d = length(vP.xy);
        float k = (d-uR)/uWidth; float band = exp(-k*k);
        float inner = (1.0 - smoothstep(0.0, max(uR, 0.001), d)) * 0.12;
        float a = (band + inner) * uAlpha;
        gl_FragColor = vec4(uColor*a*2.0, a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

/** Fresnel shell used for shock-wave spheres, atmospheres and lens halos. */
export function makeFresnelMaterial(color: string, power = 2.5, intensity = 1, backside = false) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uPower: { value: power }, uIntensity: { value: intensity } },
    vertexShader: /* glsl */ `varying vec3 vN; varying vec3 vView; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); vView=-mv.xyz; vN=normalize(normalMatrix*normal); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uPower; uniform float uIntensity; varying vec3 vN; varying vec3 vView;
      void main(){
        float f = pow(max(1.0 - abs(dot(normalize(vN), normalize(vView))), 0.0), uPower);
        gl_FragColor = vec4(uColor * f * uIntensity, f*uIntensity);
      }`,
    transparent: true,
    depthWrite: false,
    side: backside ? THREE.BackSide : THREE.FrontSide,
    blending: THREE.AdditiveBlending,
  });
}

/** Flowing energy along a tube (streams between the core and the portals). */
export function makeStreamMaterial(colorA: string, colorB: string) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
      uBoost: { value: 0 },
      uSpeed: { value: 0.35 },
    },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uColorA; uniform vec3 uColorB; uniform float uBoost; uniform float uSpeed; varying vec2 vUv;
      void main(){
        float across = clamp(1.0 - abs(vUv.y - 0.5)*2.0, 0.0, 1.0);
        float core = across*across*across;
        float pulse = fract(vUv.x*5.0 - uTime*uSpeed);
        pulse = smoothstep(0.0, 0.08, pulse) * (1.0 - smoothstep(0.08, 0.35, pulse));
        float base = 0.18 + pulse*1.4 + uBoost*0.8;
        float ends = smoothstep(0.0, 0.08, vUv.x) * (1.0 - smoothstep(0.9, 1.0, vUv.x));
        vec3 col = mix(uColorA, uColorB, vUv.x);
        float a = core * base * ends;
        gl_FragColor = vec4(col*a*1.6, a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

export { FOG_GLSL };
