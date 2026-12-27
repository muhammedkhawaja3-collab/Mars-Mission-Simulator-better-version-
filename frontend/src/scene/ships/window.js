/** A round cabin window that travels with the camera, for the view from inside. */
import * as THREE from 'three';

export function cabinWindow(lib) {
  const g = new THREE.Group();
  const wall = new THREE.Shape();
  wall.absarc(0, 0, 9, 0, Math.PI * 2);
  const hole = new THREE.Path();
  hole.absarc(0, 0, 0.62, 0, Math.PI * 2, true);
  wall.holes.push(hole);
  const plate = new THREE.ShapeGeometry(wall, 72);
  const uv = plate.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.35, uv.getY(i) * 0.35);
  const panel = lib.get('panel', { side: THREE.DoubleSide, tint: 0x8c9096 });
  const frame = lib.get('frame');
  g.add(new THREE.Mesh(plate, panel));
  for (const [r, t, z] of [
    [0.66, 0.05, 0.02],
    [0.8, 0.03, 0.03],
    [0.6, 0.02, -0.12],
  ]) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, t, 16, 96), frame);
    m.position.z = z;
    g.add(m);
  }
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.6, 0.2, 72, 1, true).rotateX(Math.PI / 2),
    lib.get('panel', { side: THREE.BackSide, tint: 0x6d7178 }),
  );
  barrel.position.z = -0.09;
  g.add(barrel);
  const bolts = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.014, 0.014, 0.02, 10).rotateX(Math.PI / 2),
    frame,
    24,
  );
  const q = new THREE.Matrix4();
  for (let i = 0; i < 24; i++)
    bolts.setMatrixAt(
      i,
      q.makeTranslation(
        Math.cos((i / 24) * 6.2832) * 0.735,
        Math.sin((i / 24) * 6.2832) * 0.735,
        0.03,
      ),
    );
  g.add(bolts);
  const lamp = new THREE.PointLight(0xffd9ac, 0.5, 4, 2);
  lamp.position.set(-0.9, 0.9, 0.9);
  g.add(lamp);
  g.position.z = -1.12;
  const holder = new THREE.Group();
  holder.add(g);
  holder.userData.lamp = lamp;
  return holder;
}
