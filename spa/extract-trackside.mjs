import fs from 'node:fs';
import {openModel, here, modelPath} from './model.mjs';
import {edgeCandidates, measureWidths} from './road-width.mjs';

const {ref, mesh, name} = openModel(process.argv[2] || modelPath);
const materials = {
  rail: [21], impact: [24], wall: [28, 27, 6, 7],
  tarmac: [60, 75, 84, 66, 61, 46, 59], apron: [3, 63, 41], gravel: [13, 64],
};
const edgeMaterials = {paint:[9], kerb:ref.surfaceMaterials.kerb, asphalt:ref.surfaceMaterials.road};
const cell = 40, cells = new Map(), key = (x,z) => x * 2048 + z;
const distance = (a,b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const layers = {...materials, paint:edgeMaterials.paint, kerb:edgeMaterials.kerb};
for (const [role, ids] of Object.entries(layers)) for (const id of ids) {
  const {vertices, indices} = mesh(id);
  const edge = edgeMaterials.asphalt.includes(id) ? 'asphalt' : role in edgeMaterials ? role : null;
  for (let i = 0; i < indices.length; i += 3) {
    const a = vertices[indices[i]], b = vertices[indices[i+1]], c = vertices[indices[i+2]];
    // Ignore stanchions, fixing bolts and the feet of temporary blocks.
    const trackside = role in materials && Math.max(distance(a,b), distance(b,c), distance(c,a)) >= 1.4;
    if (!trackside && !edge) continue;
    const triangle = {role, edge, trackside, a, b, c, seen: -1};
    for (let x = Math.floor(Math.min(a[0], b[0], c[0])/cell); x <= Math.floor(Math.max(a[0], b[0], c[0])/cell); x++) {
      for (let z = Math.floor(Math.min(a[2], b[2], c[2])/cell); z <= Math.floor(Math.max(a[2], b[2], c[2])/cell); z++) {
        const k = key(x,z);
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push(triangle);
      }
    }
  }
}

// Intersect the GLB triangles with vertical planes through the road. Vertical
// faces survive this operation, including thin rails that disappear in a raster.
const round = n => Math.round(n * 100) / 100;
function crossSection(p, side, id) {
  const [x, y, z] = p.pos, h = Math.hypot(p.right[0], p.right[2]);
  const rx = side*p.right[0]/h, rz = side*p.right[2]/h;
  const along = q => (q[2]-z)*rx - (q[0]-x)*rz;
  const radial = q => (q[0]-x)*rx + (q[2]-z)*rz;
  const hits = [], cuts = [];
  for (let d = 0; d <= 300; d += 30) {
    const ix = Math.floor((x + d*rx)/cell), iz = Math.floor((z + d*rz)/cell);
    for (let i = ix-1; i <= ix+1; i++) for (let j = iz-1; j <= iz+1; j++) {
      for (const face of cells.get(key(i,j)) ?? []) {
        if (face.seen === id) continue;
        face.seen = id;
        const {a,b,c,role} = face, u = along(a), v = along(b), w = along(c);
        if (Math.min(u,v,w) > 0 || Math.max(u,v,w) < 0) continue;
        let lo = Infinity, hi = -Infinity, lift = 0, n = 0;
        function cut(A,B,U,V) {
          if ((U < 0) === (V < 0)) return;
          const t = U/(U-V), r = radial(A)*(1-t) + radial(B)*t;
          lo = Math.min(lo, r); hi = Math.max(hi, r);
          lift += A[1]*(1-t) + B[1]*t - y; n++;
        }
        cut(a,b,u,v); cut(b,c,v,w); cut(c,a,w,u);
        if (!n) continue;
        // The near edge can lie well inside the 12-stud trackside cutoff.
        if (face.edge && hi > 0 && lo < 18*ref.studsPerMetre && Math.abs(lift/n) < 6.5)
          cuts.push({role:face.edge, lo:Math.max(0,lo)/ref.studsPerMetre, hi:hi/ref.studsPerMetre});
        if (!face.trackside || hi < 12 || lo > 280 || Math.abs(lift/n) > 8 + .14 * Math.max(0, lo)) continue;
        hits.push({role, lo, hi});
      }
    }
  }
  hits.sort((a,b) => a.lo-b.lo);
  const walls = [], bands = {};
  for (const {role,lo,hi} of hits) {
    if (['rail','impact','wall'].includes(role)) {
      if (lo >= 13 && (!walls.length || lo - walls.at(-1)[0] > 8)) walls.push([round(lo),role]);
      continue;
    }
    const runs = bands[role] ??= [], last = runs.at(-1);
    if (last && lo <= last[1]+1.3) last[1] = Math.max(last[1],hi);
    else runs.push([Math.max(0,lo),hi]);
  }
  const result = {walls:walls.slice(0,3)};
  for (const [role,runs] of Object.entries(bands)) {
    const clean = runs.filter(([a,b]) => b-a>1).map(([a,b]) => [round(a), round(b)]);
    if (clean.length) result[role] = clean;
  }
  return {section:result, candidates:edgeCandidates(cuts)};
}
const samples = ref.points.slice(0,-1).map((p,i) => [-1,1].map((side,k) => crossSection(p,side,2*i+k)));
const sections = samples.map(pair=>pair.map(p=>p.section));
const widths = measureWidths(samples.map(pair=>pair.map(p=>p.candidates)),ref);
fs.writeFileSync(new URL('source/road-edges.json',here),JSON.stringify({
  sourceSha256:ref.sourceSha256,centerlineSha256:ref.centerlineSha256,materials:edgeMaterials,...widths,
}));
const landmarks = {};
for (const id of [5,12,17,22,35,39,45,57]) {
  const {name, vertices} = mesh(id);
  // A minimum-area horizontal rectangle describes the long axis of each stand.
  let best;
  for (let i = 0; i < 900; i++) {
    const angle = i * Math.PI / 1800, c = Math.cos(angle), s = Math.sin(angle);
    let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
    for (const [x,,z] of vertices) {
      const u = c*x + s*z, v = c*z - s*x;
      l = Math.min(l,u); r = Math.max(r,u); t = Math.min(t,v); b = Math.max(b,v);
    }
    const area = (r-l)*(b-t);
    if (!best || best.area > area) best = {area, angle, center: [c*(l+r)/2-s*(t+b)/2,s*(l+r)/2+c*(t+b)/2].map(round),size:[r-l,b-t].map(round)};
  }
  const heights = vertices.map(p => p[1]);
  const {angle, center, size} = best;
  landmarks[id] = {name, angle, center, size, range: [Math.min(...heights), Math.max(...heights)].map(round)};
}
const output = {name,sourceSha256:ref.sourceSha256,centerlineSha256:ref.centerlineSha256,materials,landmarks,sections};
fs.writeFileSync(new URL('source/trackside.json',here),JSON.stringify(output));
console.log('Measured',sections.length,'road cross-sections and',Object.keys(landmarks).length,'landmark footprints from',name);
