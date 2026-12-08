import * as THREE from 'three';

/** A short angular exposure behind each solid blade, not an opaque spinning disk. */
export function addRotorExposure(rotor: THREE.Object3D) {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const segments = 8;
  for (let blade = 0; blade < 4; blade++) {
    const base = positions.length / 3;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments, a = blade * Math.PI / 2 + t * 0.54;
      for (const [r, edge] of [[0.56, 0], [1.05, 1], [3.50, 1], [3.74, 0]] as const) {
        positions.push(r * Math.cos(a), 0, r * Math.sin(a));
        colors.push(1, 1, 1, 0.19 * edge * (1 - t) ** 2);
      }
      if (i < segments) for (let j = 0; j < 3; j++) {
        const k = base + 4 * i + j;
        indices.push(k, k + 1, k + 4, k + 1, k + 5, k + 4);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  const material = new THREE.MeshBasicMaterial({ color: 0x64747a, transparent: true, vertexColors: true,
    depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  const streak = new THREE.Mesh(geometry, material);
  rotor.add(streak);
  return streak;
}
