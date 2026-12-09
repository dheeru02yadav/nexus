import * as THREE from 'three';
import { NOISE_GLSL, shared } from './common';

/**
 * The surface inside a portal ring. Four styles give each realm its identity:
 * 0 gravity vortex · 1 neon grid tunnel · 2 particle sparkle · 3 void cracks.
 */
export function makePortalMaterial(colorA: string, colorB: string, style: number) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
      uStyle: { value: style },
      uHover: { value: 0 },
      uOpen: { value: 1 },
    },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
    fragmentShader: /* glsl */ `
      ${NOISE_GLSL}
      uniform float uTime; uniform vec3 uColorA; uniform vec3 uColorB; uniform int uStyle; uniform float uHover; uniform float uOpen;
      varying vec2 vUv;
      void main(){
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float ang = atan(p.y, p.x);
        float open = uOpen;
        if (r > open) discard;
        float rr = r / max(open, 0.001);
        float speed = 1.0 + uHover*1.5;
        vec3 col; float a;

        if (uStyle == 0) {
          // swirling gravity vortex
          float sw = ang + 3.0/(rr+0.25) - uTime*0.9*speed;
          float n = fbm3(vec3(cos(sw)*1.6, sin(sw)*1.6, rr*3.0 - uTime*0.4));
          float arms = sin(sw*3.0 + n*4.0)*0.5+0.5;
          col = mix(uColorA, uColorB, arms*(1.0 - smoothstep(0.1, 0.9,rr)));
          col *= 0.4 + arms*1.2 + pow(1.0-rr, 4.0)*2.5;
          col = mix(col, vec3(0.0), (1.0 - smoothstep(0.0, 0.22, rr))*0.85);
          a = 1.0;
        } else if (uStyle == 1) {
          // neon tunnel: rings rushing toward the viewer + radial lines
          float z = 1.0/(rr+0.08);
          float rings = smoothstep(0.85, 1.0, sin(z*2.2 - uTime*4.0*speed)*0.5+0.5);
          float lines = smoothstep(0.92, 1.0, sin(ang*12.0)*0.5+0.5);
          float scan = smoothstep(0.98, 1.0, sin(p.y*80.0 + uTime*3.0)*0.5+0.5)*0.15;
          col = uColorA*rings*1.6 + uColorB*lines*(1.0-rr)*1.2 + vec3(scan);
          col += mix(uColorA, uColorB, rr)*0.18;
          a = 1.0;
        } else if (uStyle == 2) {
          // sparkling particle field
          vec2 g = p*14.0;
          vec2 id = floor(g); vec2 f = fract(g)-0.5;
          float h = hash12(id);
          vec2 off = vec2(sin(uTime*(0.5+h)+h*6.28), cos(uTime*(0.7+h)+h*3.1))*0.3;
          float d = length(f-off);
          float star = (1.0 - smoothstep(0.0, 0.12, d)) * (0.4+0.6*sin(uTime*3.0*speed+h*20.0));
          float flow = fbm3(vec3(p*2.0, uTime*0.3));
          col = mix(uColorA, uColorB, h) * star * 2.2;
          col += uColorA * (0.12 + 0.25*smoothstep(0.0,0.8,flow)) ;
          col += vec3(1.0)*pow(1.0-rr, 6.0)*1.5;
          a = 1.0;
        } else {
          // the void: near-black with glowing cracks
          vec3 q = vec3(p*3.0, uTime*0.08);
          float n = abs(snoise(q));
          float n2 = abs(snoise(q*2.3 + 4.0));
          float crack = (1.0 - smoothstep(0.0, 0.06, n)) + (1.0 - smoothstep(0.0, 0.04, n2))*0.6;
          float pulse = 0.6 + 0.4*sin(uTime*1.5*speed - rr*6.0);
          col = uColorA * crack * pulse * 2.0 + uColorB*0.25;
          col += uColorA * pow(1.0-rr, 5.0) * 1.2;
          a = 1.0;
        }
        // soft rim
        float rim = smoothstep(0.82, 1.0, rr);
        col += mix(uColorA, vec3(1.0), 0.3) * rim * 1.5;
        col *= 1.0 + uHover*0.5;
        gl_FragColor = vec4(col, a);
      }`,
    side: THREE.DoubleSide,
  });
}
