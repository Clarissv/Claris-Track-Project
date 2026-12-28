import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {readGlb, accessor, nodeMatrix, transform} from '../red-bull-ring/mesh-geometry.mjs';

export const here = new URL('./', import.meta.url);
export const read = name => JSON.parse(fs.readFileSync(new URL(name, here)));
export const modelPath = fileURLToPath(new URL('../../Spa-Francorchamps/GLB/source/spa.glb', here));

// The reference raster is centred on its rounded pixel bounds. Keep that same
// origin and fit factor for the separate barrier, runoff and building meshes.
export function openModel(path = modelPath) {
  const model = readGlb(path), ref = read('source/spa-reference.json');
  if (model.sha256 !== ref.sourceSha256) throw Error('Re-extract Spa road for this GLB first');
  const {scale, bounds, nx, nz, factor} = ref.raster;
  const node = model.json.nodes[0], matrix = nodeMatrix(node);
  function mesh(id) {
    const primitive = model.json.meshes[node.mesh].primitives.find(p => p.material === id);
    if (!primitive) throw Error('Missing Spa material ' + id);
    const positions = accessor(model, primitive.attributes.POSITION);
    const vertices = [];
    for (let i = 0; i < positions.length; i += 3) {
      const [x, y, z] = transform(matrix, positions[i], positions[i + 1], positions[i + 2]);
      vertices.push([((x - bounds.min[0]) * scale - nx/2) * factor, y * scale * factor,
        ((z - bounds.min[2]) * scale - nz/2) * factor]);
    }
    return {id, name: model.json.materials[id].name, vertices, indices: accessor(model, primitive.indices)};
  }
  return {ref, mesh, name: node.name};
}
