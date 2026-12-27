/**
 * Planar reflection: draws the scene again from a mirrored camera and lays the
 * result on a floor. Rougher patches of floor read a blurrier copy, and Fresnel
 * makes the reflection stronger towards the horizon, as on real polished concrete.
 */
import * as THREE from 'three';
import { NOISE } from '../core/glsl.js';

export class ReflectiveFloor {
  /** @param {{size:number, resolution?:number, strength?:number}} opts */
  constructor({ size, resolution = 0.5, strength = 0.9 }) {
    this.resolution = resolution;
    this.target = new THREE.WebGLRenderTarget(2, 2, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.mirrorCamera = new THREE.PerspectiveCamera();
    this.uniforms = {
      tRefl: { value: this.target.texture },
      uReflM: { value: new THREE.Matrix4() },
      uReflStrength: { value: strength },
      /** Half length and half width of the painted lane around the ship [m]. */
      uLane: { value: new THREE.Vector2(1e4, 1e4) },
    };
    this.material = new THREE.MeshStandardMaterial({
      color: 0x303338,
      roughness: 0.6,
      metalness: 0,
      envMapIntensity: 0.25,
    });
    this.material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWorldP;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvWorldP = (modelMatrix * vec4(position, 1.)).xyz;',
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec3 vWorldP; uniform sampler2D tRefl; uniform mat4 uReflM; uniform float uReflStrength; uniform vec2 uLane; ${NOISE}
          float worn(vec2 p){ return fbm(p * .16, 5) * .62 + fbm(p * 1.1 + 7., 4) * .38; }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float wear = worn(vWorldP.xz); vec2 slab = abs(fract(vWorldP.xz / 12.) - .5); float joint = smoothstep(.4975, .4990, max(slab.x, slab.y));
          diffuseColor.rgb *= mix(.72, 1.25, wear) * (1. - .6 * joint);
          vec2 lane = abs(vWorldP.xz) - uLane; float edge = max(lane.x, lane.y), soft = fwidth(edge) + .01; float paint = smoothstep(.13 + soft, .13, abs(edge)) + .8 * smoothstep(.05 + soft, .05, abs(edge - 1.6));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.55, .36, .05), min(1., paint) * smoothstep(.75, .35, wear + .25 * fbm(vWorldP.xz * 6., 3)) * .85);`,
        )
        .replace(
          '#include <opaque_fragment>',
          `{
          vec4 q = uReflM * vec4(vWorldP, 1.); vec2 ruv = q.xy / q.w;
          float e = .25; vec2 bump = vec2(worn(vWorldP.xz + vec2(e, 0.)) - wear, worn(vWorldP.xz + vec2(0., e)) - wear);
          vec3 V = normalize(cameraPosition - vWorldP); float F = .045 + .955 * pow(1. - max(V.y, 0.), 5.);
          float rough = mix(.12, .62, smoothstep(.35, .7, wear));
          vec3 r = textureLod(tRefl, ruv + bump * .05, rough * 5.5).rgb;
          outgoingLight += r * (F * .9 + .09) * uReflStrength * (1. - .7 * joint) * mix(1., .55, rough);
        }
        #include <opaque_fragment>`,
        );
    };
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2),
      this.material,
    );
    this.mesh.receiveShadow = true;
  }

  resize(w, h) {
    this.target.setSize(
      Math.max(2, Math.round(w * this.resolution)),
      Math.max(2, Math.round(h * this.resolution)),
    );
  }

  /** Call once per frame before the main render. Floor plane is y = 0. */
  update(renderer, scene, camera) {
    const m = this.mirrorCamera;
    camera.updateMatrixWorld();
    m.copy(camera, false);
    const p = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    const target = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).add(p);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    m.position.set(p.x, -p.y, p.z);
    m.up.set(up.x, -up.y, up.z);
    m.lookAt(target.x, -target.y, target.z);
    m.projectionMatrix.copy(camera.projectionMatrix);
    m.updateMatrixWorld();
    // Clip everything under the floor (Lengyel's oblique near plane).
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0).applyMatrix4(m.matrixWorldInverse);
    const c = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const P = m.projectionMatrix.elements;
    const q = new THREE.Vector4(
      (Math.sign(c.x) + P[8]) / P[0],
      (Math.sign(c.y) + P[9]) / P[5],
      -1,
      (1 + P[10]) / P[14],
    );
    c.multiplyScalar(2 / c.dot(q));
    P[2] = c.x;
    P[6] = c.y;
    P[10] = c.z + 1;
    P[14] = c.w;
    this.uniforms.uReflM.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(m.projectionMatrix)
      .multiply(m.matrixWorldInverse);
    this.mesh.visible = false;
    const before = renderer.getRenderTarget();
    const shadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.render(scene, m);
    renderer.setRenderTarget(before);
    renderer.shadowMap.autoUpdate = shadows;
    this.mesh.visible = true;
  }

  dispose() {
    this.target.dispose();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
