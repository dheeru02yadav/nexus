import * as THREE from 'three';
import { NOISE_GLSL, FOG_GLSL, shared } from './common';

export const pixelRatio = { value: 1 };

const SOFT_POINT = /* glsl */ `
  float softPoint(){
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c)*2.0;
    return (1.0 - smoothstep(0.0, 1.0, d)) * (1.0 - smoothstep(0.25, 1.0, d)) + (1.0 - smoothstep(0.0, 0.35, d));
  }
`;

/** Ambient particles that drift along curved, spiralling orbits computed on the GPU. */
export function makeAmbientParticleMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uMorph: shared.uMorph, uPR: pixelRatio, uAlpha: { value: 1 }, uFogColor: shared.uFogColor, uFogDensity: shared.uFogDensity },
    vertexShader: /* glsl */ `
      attribute vec4 aOrbit; // radius, height, angle, speed
      attribute vec3 aRand;
      uniform float uTime; uniform float uPR;
      varying vec3 vColor; varying float vTw; varying float vDist;
      uniform float uMorph;
      void main(){
        float r = aOrbit.x; float ang = aOrbit.z + uTime * aOrbit.w / sqrt(r);
        float wob = sin(uTime*0.3 + aRand.x*6.28)*1.6;
        vec3 p = vec3(sin(ang)*(r+wob), aOrbit.y + sin(uTime*0.2*aRand.y + ang*2.0)*2.5, cos(ang)*(r+wob));
        vec4 mv = modelViewMatrix * vec4(p,1.0);
        vDist = -mv.z;
        gl_PointSize = (0.6 + aRand.z*1.8) * uPR * (60.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
        vec3 cA = mix(vec3(0.35,0.9,1.0), vec3(0.62,0.45,1.0), aRand.y);
        vec3 cB = mix(vec3(1.0,0.75,0.4), vec3(1.0,0.4,0.75), aRand.y);
        vColor = mix(cA, cB, uMorph);
        if (aRand.x > 0.93) vColor = vec3(1.0,0.8,0.45);
        vTw = 0.55 + 0.45*sin(uTime*(1.0+aRand.z*3.0) + aRand.x*40.0);
      }`,
    fragmentShader: /* glsl */ `
      ${SOFT_POINT}
      ${FOG_GLSL}
      uniform float uAlpha; varying vec3 vColor; varying float vTw; varying float vDist;
      void main(){
        float a = softPoint() * vTw * uAlpha;
        float fogK = exp(-uFogDensity*uFogDensity*vDist*vDist*0.5);
        gl_FragColor = vec4(vColor * a * 1.4 * fogK, a*fogK);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** City buildings breaking into particles and reforming as new structures. */
export function makeCityParticleMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uProgress: { value: 0 }, uPR: pixelRatio, uMorph: shared.uMorph },
    vertexShader: /* glsl */ `
      attribute vec3 aPosB; attribute vec3 aDir; attribute vec3 aRand;
      uniform float uTime; uniform float uProgress; uniform float uPR; uniform float uMorph;
      varying vec3 vColor; varying float vA;
      void main(){
        float u = clamp(uProgress, 0.0, 1.0);
        float s = smoothstep(0.3, 0.75, u + (aRand.x-0.5)*0.24);
        vec3 p = mix(position, aPosB, s);
        float burst = pow(max(sin(3.14159*u), 0.0), 0.9);
        p += aDir * burst * (5.0 + aRand.y*15.0);
        p.y += burst * (aRand.z*9.0 + sin(uTime*0.8+aRand.x*20.0)*1.5);
        float sw = burst * (aRand.x-0.5) * 2.2;
        p.xz = mat2(cos(sw), -sin(sw), sin(sw), cos(sw)) * p.xz;
        vec4 mv = modelViewMatrix * vec4(p,1.0);
        gl_PointSize = (1.0 + aRand.z*1.4 + burst*0.5) * uPR * (36.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
        vec3 cA = mix(vec3(0.4,0.9,1.0), vec3(1.0,0.78,0.42), step(0.85, aRand.y));
        vec3 cB = mix(vec3(1.0,0.72,0.36), vec3(1.0,0.4,0.78), step(0.7, aRand.y));
        vColor = mix(cA, cB, s) * (0.75 + burst*0.35);
        vA = smoothstep(0.0, 0.04, u) * (1.0 - smoothstep(0.96, 1.0, u));
      }`,
    fragmentShader: /* glsl */ `
      ${SOFT_POINT}
      varying vec3 vColor; varying float vA;
      void main(){ float a = softPoint()*vA*0.8; if (a < 0.01) discard; gl_FragColor = vec4(vColor*a, a); }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** Particle Realm: morphing formations, waves, cursor repulsion and explosions. */
export function makeRealmParticleMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uPR: pixelRatio,
      uMix: { value: 1 },
      uWave: { value: 0 },
      uExplode: { value: 0 },
      uExplodeOrigin: { value: new THREE.Vector3() },
      uRayO: { value: new THREE.Vector3(0, 0, 1000) },
      uRayD: { value: new THREE.Vector3(0, 0, -1) },
      uRepel: { value: 0 },
      uHue: { value: 0 },
      uSize: { value: 1 },
    },
    vertexShader: /* glsl */ `
      ${NOISE_GLSL}
      attribute vec3 aTo; attribute vec3 aRand;
      uniform float uTime; uniform float uPR; uniform float uMix; uniform float uWave; uniform float uExplode;
      uniform vec3 uExplodeOrigin; uniform vec3 uRayO; uniform vec3 uRayD; uniform float uRepel; uniform float uHue; uniform float uSize;
      varying vec3 vColor; varying float vA;
      vec3 hsl(float h, float s, float l){ vec3 rgb = clamp(abs(mod(h*6.0+vec3(0.0,4.0,2.0),6.0)-3.0)-1.0,0.0,1.0); return l + s*(rgb-0.5)*(1.0-abs(2.0*l-1.0)); }
      void main(){
        float m = smoothstep(0.0, 1.0, clamp(uMix*1.35 - aRand.x*0.35, 0.0, 1.0));
        vec3 p = mix(position, aTo, m);
        // in-flight swirl
        float fly = sin(3.14159*m);
        p += vec3(snoise(position*0.05 + aRand), snoise(aTo*0.05 + aRand.yzx), snoise(aRand*7.0)) * fly * 6.0;
        // living flow
        float t = uTime*0.25;
        p += vec3(snoise(p*0.08 + vec3(t,0,0)), snoise(p*0.08 + vec3(0,t,5.0)), snoise(p*0.08 + vec3(9.0,0,t))) * 0.45;
        // waves
        p.y += uWave * (sin(p.x*0.22 + uTime*1.4)*2.2 + cos(p.z*0.18 + uTime*1.1)*2.2 + sin(length(p.xz)*0.35 - uTime*2.0)*1.6);
        // explosion from origin
        vec3 e = p - uExplodeOrigin;
        float ed = length(e);
        p += normalize(e + 0.001) * uExplode * (22.0 + aRand.y*30.0) * exp(-ed*0.035);
        // cursor repulsion: push away from the pointer ray
        vec3 w = p - uRayO;
        float along = dot(w, uRayD);
        vec3 closest = uRayO + uRayD*along;
        vec3 away = p - closest;
        float d = length(away);
        p += normalize(away + 0.0001) * uRepel * 7.0 * exp(-d*d*0.03);
        vec4 mv = modelViewMatrix * vec4(p,1.0);
        gl_PointSize = (0.7 + aRand.z*1.3) * uSize * uPR * (55.0 / -mv.z) * (1.0 + uExplode*0.6);
        gl_Position = projectionMatrix * mv;
        float h = fract(uHue + aRand.y*0.12 + length(p)*0.008);
        vColor = hsl(h, 0.85, 0.62) * (1.0 + uExplode*2.0*exp(-ed*0.05));
        if (aRand.z > 0.97) vColor = vec3(1.2);
        vA = 0.55 + 0.45*sin(uTime*2.0 + aRand.x*50.0);
      }`,
    fragmentShader: /* glsl */ `
      ${SOFT_POINT}
      varying vec3 vColor; varying float vA;
      void main(){ float a = softPoint()*vA; gl_FragColor = vec4(vColor*a, a); }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** Twinkling star field on a distant shell. */
export function makeStarMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uPR: pixelRatio, uAlpha: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec3 aRand; uniform float uTime; uniform float uPR; varying float vTw; varying vec3 vC;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position,1.0);
        gl_PointSize = (0.8 + pow(aRand.x, 6.0)*3.5) * uPR;
        gl_Position = projectionMatrix * mv;
        vTw = 0.5 + 0.5*sin(uTime*(0.4+aRand.y*2.0) + aRand.z*60.0);
        vC = mix(vec3(0.75,0.85,1.0), vec3(1.0,0.85,0.7), step(0.8, aRand.z));
      }`,
    fragmentShader: /* glsl */ `
      ${SOFT_POINT}
      uniform float uAlpha; varying float vTw; varying vec3 vC;
      void main(){ float a = softPoint()*(0.35+0.65*vTw)*uAlpha; gl_FragColor = vec4(vC*a, a); }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}
