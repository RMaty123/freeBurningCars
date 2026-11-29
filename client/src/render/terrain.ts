/**
 * The terrain mesh. The heights are computed by the shared `TerrainField` (game/terrain.ts) – the very one
 * the physics drives on. Here they are only assembled into triangles and the vertices coloured.
 *
 * Thanks to the shared source the picture and the physics match to the centimetre: the car never floats or
 * wades through a hill. The shading is smooth, the island should read as hills, not as a heap
 * of triangles.
 */
import * as THREE from 'three';
import type { TerrainField } from '../game/terrain';

export function buildTerrainMesh(field: TerrainField): THREE.Mesh {
  const def = field.def;
  const seg = field.seg, size = def.size, step = field.step;
  // PlaneGeometry generates vertices row by row; after being rotated into the horizontal plane
  // the order matches the grid in field.grid exactly (x first, then z).
  const geo = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const w = seg + 1;
  for (let iz = 0; iz <= seg; iz++) {
    for (let ix = 0; ix <= seg; ix++) {
      const k = iz * w + ix;
      pos.setXYZ(k, field.x0 + ix * step, field.grid[k], field.z0 + iz * step);
    }
  }
  const col = new Float32Array(pos.count * 3);
  const rgb: [number, number, number] = [0, 0, 0];
  for (let iz = 0; iz <= seg; iz++) {
    for (let ix = 0; ix <= seg; ix++) {
      const k = iz * w + ix;
      const y = field.grid[k];
      const dx = field.grid[iz * w + Math.min(seg, ix + 1)] - y;
      const dz = field.grid[Math.min(seg, iz + 1) * w + ix] - y;
      const slope = Math.min(1, (Math.abs(dx) + Math.abs(dz)) / (step * 1.1));
      def.color(field.x0 + ix * step, y, field.z0 + iz * step, slope, rgb);
      col[k * 3] = rgb[0]; col[k * 3 + 1] = rgb[1]; col[k * 3 + 2] = rgb[2];
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (def.hole) {
    const old = geo.getIndex()!;
    const keep: number[] = [];
    for (let f = 0; f < old.count; f += 3) {
      const a = old.getX(f), b = old.getX(f + 1), c = old.getX(f + 2);
      const mx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
      const mz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
      if (def.hole(mx, mz)) continue;
      keep.push(a, b, c);
    }
    geo.setIndex(keep);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.95, metalness: 0,
  }));
  mesh.receiveShadow = true;
  return mesh;
}
