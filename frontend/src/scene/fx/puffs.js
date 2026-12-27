/**
 * Attitude thrusters. When the ship turns, the jets that push it that way fire in
 * short bursts, and the ones on the other side stop it again. In a vacuum each
 * burst is a pale fan of gas that is gone in a moment.
 */
import * as THREE from 'three';

const LENGTH = 7; // m
const V = () => new THREE.Vector3();

export class Puffs {
  /** @param {Array<{position: THREE.Vector3, out: THREE.Vector3}>} pods Where they sit and which way is outwards, ship frame. */
  constructor(pods) {
    this.jets = pods.flatMap(({ position, out }) => {
      const side = V().crossVectors(new THREE.Vector3(0, 1, 0), out);
      return [
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(0, -1, 0),
        side,
        side.clone().negate(),
      ].map((dir) => ({
        at: position.clone().addScaledVector(out, 0.12).addScaledVector(dir, 0.62),
        dir,
        torque: V().crossVectors(position, dir.clone().negate()),
      }));
    });
    const g = new THREE.ConeGeometry(1, 1, 18, 1, true);
    g.translate(0, -0.5, 0); // tip at the nozzle, opening towards −Y
    this.power = new THREE.InstancedBufferAttribute(new Float32Array(this.jets.length), 1);
    g.setAttribute('power', this.power);
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      vertexShader:
        'attribute float power; varying float vS, vP; varying vec3 vN, vV; void main(){ vS = -position.y; vP = power; mat4 m = modelMatrix * instanceMatrix; vec4 w = m * vec4(position, 1.); vN = normalize(mat3(m) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader:
        'varying float vS, vP; varying vec3 vN, vV; void main(){ float f = pow(abs(dot(normalize(vN), normalize(vV))), 1.6); gl_FragColor = vec4(vec3(.80, .88, 1.) * vP * f * pow(1. - vS, 2.4) * (.55 + .9 * exp(-vS * 14.)), 1.); }',
    });
    this.mesh = new THREE.InstancedMesh(g, this.material, this.jets.length);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 31;
    this.mesh.visible = false;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const down = new THREE.Vector3(0, -1, 0);
    this.jets.forEach((j, i) =>
      this.mesh.setMatrixAt(
        i,
        m.compose(
          j.at,
          q.setFromUnitVectors(down, j.dir),
          new THREE.Vector3(LENGTH * 0.42, LENGTH, LENGTH * 0.42),
        ),
      ),
    );
    this.turn = V();
    this.last = null;
  }

  /**
   * @param {THREE.Quaternion} attitude Of the ship now @param {number} dt Seconds since the last picture
   * @param {number} time @param {boolean} jump Not the next moment in the film: nothing to compare with
   */
  update(attitude, dt, time, jump) {
    if (jump || !this.last || !(dt > 0)) {
      this.last = attitude.clone();
      this.turn.set(0, 0, 0);
      this.mesh.visible = false;
      return;
    }
    // How fast it turns, in the ship's own axes, and how that changes.
    const step = this.last.clone().invert().multiply(attitude);
    if (step.w < 0) step.set(-step.x, -step.y, -step.z, -step.w);
    const now = new THREE.Vector3(step.x, step.y, step.z).multiplyScalar(2 / dt);
    const push = now.clone().sub(this.turn).divideScalar(dt);
    this.turn.lerp(now, 1 - Math.exp(-dt * 9));
    this.last.copy(attitude);
    let any = false;
    this.jets.forEach((j, i) => {
      const want = push.dot(j.torque) / 40;
      const burst = (time * 4.3 + i * 0.37) % 1 < 0.55 ? 1 : 0;
      const p = Math.min(1, Math.max(0, want - 0.12)) * burst;
      const held = Math.max(p, this.power.array[i] * Math.exp(-dt * 11));
      this.power.array[i] = held < 0.01 ? 0 : held;
      any ||= held >= 0.01;
    });
    this.power.needsUpdate = true;
    this.mesh.visible = any;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.dispose();
    this.material.dispose();
  }
}
