/** A visible beam: light from a lamp scattering off haze or dust in the air. */
import * as THREE from 'three';
import { NOISE } from '../core/glsl.js';

export function lightCone({
  length,
  radius0 = 0.3,
  radius1,
  color = [1, 0.95, 0.88],
  strength = 1,
}) {
  const g = new THREE.CylinderGeometry(radius0, radius1, length, 40, 1, true);
  g.translate(0, -length / 2, 0); // apex at the origin, shining down −Y
  const uniforms = {
    uColor: { value: new THREE.Color(...color) },
    uStrength: { value: strength },
    uLength: { value: length },
    uTime: { value: 0 },
    uR: { value: new THREE.Vector2(radius0, radius1) },
  };
  const m = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader:
      'varying vec3 vP, vW, vN; void main(){ vP = position; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `precision highp float; varying vec3 vP, vW, vN; uniform vec3 uColor; uniform float uStrength, uLength, uTime; uniform vec2 uR; ${NOISE}
      void main(){
        float along = clamp(-vP.y / uLength, 0., 1.);
        float facing = abs(dot(normalize(vN), normalize(cameraPosition - vW)));     // thicker through the middle of the beam
        float soft = pow(facing, 3.2);
        float haze = .55 + .9 * fbm3(vW * .16 + vec3(uTime * .05, -uTime * .03, uTime * .02), 4);
        float fall = exp(-along * 2.6) * smoothstep(1., .45, along);
        gl_FragColor = vec4(uColor * uStrength * soft * haze * fall, 1.);
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = 20;
  mesh.userData.uniforms = uniforms;
  return mesh;
}
