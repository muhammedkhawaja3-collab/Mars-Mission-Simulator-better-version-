/** Pebbles thrown outwards by the landing engines, falling back in Mars gravity (3.71 m/s²). */
import * as THREE from 'three';

export function debris(count, material) {
  const g = new THREE.InstancedBufferGeometry();
  const base = new THREE.TetrahedronGeometry(1, 1);
  g.setAttribute('position', base.attributes.position);
  g.setAttribute('normal', base.attributes.normal);
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < seed.length; i++)
    seed[i] = Math.abs(Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1;
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
  g.instanceCount = count;
  const uniforms = {
    uTime: { value: 0 },
    uPower: { value: 0 },
    uFloor: { value: 0 },
    uSunD: { value: new THREE.Vector3(0, 0, 1) },
    uLit: { value: new THREE.Vector3(1, 1, 1) },
  };
  const m =
    material ??
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `attribute vec4 seed; uniform float uTime, uPower, uFloor; varying vec3 vN;
      void main(){
        float life = 1.1 + seed.x * 1.3, t = mod(uTime + seed.y * life, life), a = seed.z * 6.2832, v = (9. + 22. * seed.w) * uPower, up = (1.2 + 4.2 * seed.x * seed.y) * uPower;
        float r = 2.5 + v * t, z = up * t - 1.855 * t * t; float s = (.012 + .045 * seed.w * seed.w) * step(.02, uPower) * step(0., z);
        float k = uTime * (6. + 14. * seed.x) + seed.y * 40.; mat2 R = mat2(cos(k), sin(k), -sin(k), cos(k)); vec3 p = position; p.xz = R * p.xz; p.xy = R * p.xy; vN = normal; vN.xz = R * vN.xz; vN.xy = R * vN.xy;
        gl_Position = projectionMatrix * viewMatrix * vec4(p * s + vec3(cos(a) * r, sin(a) * r, uFloor + .1 + z), 1.);
      }`,
      fragmentShader:
        'varying vec3 vN; uniform vec3 uSunD, uLit; void main(){ float d = max(0., dot(normalize(vN), uSunD)); gl_FragColor = vec4(vec3(.19, .125, .085) * uLit * (.10 + .32 * d), 1.); }',
    });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.userData.uniforms = uniforms;
  return mesh;
}
