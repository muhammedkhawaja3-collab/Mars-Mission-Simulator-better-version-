/**
 * The Moon, at its real place for the date, with the same face towards Earth.
 * Its dust throws light straight back, so a full Moon is evenly bright to the edge
 * (Lommel and Seeliger's law) and the night side shows a trace of Earth's light.
 */
import * as THREE from 'three';

const RADIUS = 1737.4; // km

export class Moon {
  constructor() {
    this.uniforms = {
      tMap: { value: null },
      uSun: { value: new THREE.Vector3(1, 0, 0) },
      uLight: { value: 1 },
    };
    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(RADIUS, 64, 32),
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms: this.uniforms,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        vertexShader:
          'out vec3 vN, vP; out vec2 vUv; void main(){ vUv = uv; vN = mat3(modelMatrix) * normal; vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `precision highp float; in vec3 vN, vP; in vec2 vUv; out vec4 o; uniform sampler2D tMap; uniform vec3 uSun; uniform float uLight;
          void main(){ vec3 n = normalize(vN), v = normalize(cameraPosition - vP); float mu0 = max(0., dot(n, uSun)), mu = max(.02, dot(n, v));
            vec3 a = texture(tMap, vUv).rgb; a = a * .21 / .24; o = vec4(a * (2. * mu0 / (mu0 + mu) * uLight * .32 + vec3(.0012, .0016, .0022)), 1.); }`,
      }),
    );
    this.mesh.visible = false;
    this.mesh.renderOrder = 5; // behind the planets, in front of the stars
  }

  async load(textures) {
    this.uniforms.tMap.value = await textures.load('moon.webp', { srgb: true });
  }

  /**
   * @param {THREE.Vector3} center From the camera [km] @param {THREE.Vector3} toEarth Direction to Earth
   * @param {THREE.Vector3} sun Direction to the Sun @param {number} light 1 at 1 AU
   */
  setPose(center, toEarth, sun, light) {
    this.mesh.visible = Boolean(this.uniforms.tMap.value);
    this.mesh.position.copy(center);
    const x = toEarth.clone().normalize(); // longitude 0 faces Earth
    const y = new THREE.Vector3(0, 0, 1).addScaledVector(x, -x.z).normalize();
    this.mesh.quaternion.setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)),
    );
    this.uniforms.uSun.value.copy(sun);
    this.uniforms.uLight.value = light * 3.6;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
