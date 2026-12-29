import fs from 'node:fs';
import {here, read} from './model.mjs';
import {sha, finishPoints} from '../red-bull-ring/reference.mjs';
import {catmull} from '../red-bull-ring/geometry.mjs';
import {parseTrackCsv, transform2, unit} from '../red-bull-ring/track-geometry.mjs';
import {smoothDrivingPoints} from '../red-bull-ring/smooth-surface.mjs';
import {densifyDriving} from '../red-bull-ring/layout.mjs';
import {fitSourceRamps} from '../suzuka/source-ramps.mjs';
import {applyWidths} from './road-width.mjs';

// Every eighth vertex is an original CSV station. Retain the original widths
// while fitting elevation and camber. Transfer the GLB spans after grading.
function fromCsv(reference) {
  // The original snapshot used CRLF. Git may check it out with LF.
  const data = fs.readFileSync(new URL('source/Spa.csv', here),'utf8').replace(/\r?\n/g,'\r\n');
  if (sha(data) !== reference.centerlineSha256) throw Error('Spa.csv differs from the GLB alignment');
  const rows = parseTrackCsv(data), n = rows.length;
  const {alignment, raster, studsPerMetre, points} = reference;
  if (points.length !== 4*n+1) throw Error('Unexpected Spa sampling density');
  const path = rows.map(row => transform2(row,alignment)), result = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) {
    const t = j/4, next = (i+1)%n, sample = points[i*4+j];
    const [x,z] = catmull(path[(i+n-1)%n],path[i],path[next],path[(i+2)%n],t).map(a => a*raster.factor);
    if (Math.hypot(x-sample.pos[0],z-sample.pos[2]) > 1e-6) throw Error('Road and GLB samples differ');
    const width = k => (rows[i][k]*(1-t)+rows[next][k]*t)*studsPerMetre;
    const [wr,wl] = alignment.reflection === 1 ? [width(2),width(3)] : [width(3),width(2)];
    result.push({pos:[x,sample.pos[1],z],bank:sample.bank,wr,wl});
  }
  return densifyDriving(smoothDrivingPoints(finishPoints(result),{heightSigma:38,bankSigma:50}));
}

// Put the solver seam on Kemmel, keeping the entire pit branch on one plane.
// Longer facets on the gentler sections reserve the short ones for crests.
export function roadProfile(reference) {
  const road = fromCsv(reference), n = road.length-1, seam = 300*8;
  const rotated = road.slice(seam,n).concat(road.slice(0,seam+1));
  const straight = [[308,439],[467,474],[545,577],[693,739],[892,899],[1028,1044],
    [1073,1134],[1192,1225],[1305,1340],[137,196]];
  const at = row => (row*8+n-seam)%n;
  const settings = {length:24,bankWeight:.12,gradientWeight:152,maxGradientChange:.0125,
    maxJoinStep:.010,hingeRadius:4,hingeTurn:.08,sharedBranchRanges:[[at(1331),at(103)],[at(486),at(523)]]};
  for (const [a,b] of straight) for (let j = a; j < b; j += 6) {
    settings.sharedBranchRanges.push([at(j),at(Math.min(b,j+5.6))]);
  }
  const input = sha(JSON.stringify({settings,road,seam})), file = new URL('source/road-planes.json',here);
  let fit = !process.argv.includes('--refit') && fs.existsSync(file) && read('source/road-planes.json');
  if (fit?.input !== input) {
    console.log('Fitting Spa elevations to the GLB');
    const {knots,...metrics} = fitSourceRamps(rotated,settings);
    fit = {input,metrics,planes:knots.map(k => ({start:k,...rotated[k].surfacePlane}))};
    fs.writeFileSync(file,JSON.stringify(fit));
  }
  const {planes,metrics} = fit;
  for (let j = 0; j < planes.length; j++) {
    const plane = planes[j], {gx,gz} = plane;
    for (let i = plane.start; i < (planes[j+1]?.start ?? n); i++) {
      const p = rotated[i], [rx,,rz] = p.right;
      p.surfacePlane = plane;
      p.pos[1] = plane.height + gx*(p.pos[0]-plane.x) + gz*(p.pos[2]-plane.z);
      p.bank = (gx*rx+gz*rz)/Math.hypot(rx,rz);
      p.right = unit([rx/Math.hypot(rx,rz),p.bank,rz/Math.hypot(rx,rz)]);
      p.normal = unit([-gx,1,-gz]);
    }
  }
  const end = road[n];
  Object.assign(end,structuredClone(road[0]));
  for (let i = 1; i <= n; i++) road[i].s = road[i-1].s + Math.hypot(...road[i].pos.map((v,k) => v-road[i-1].pos[k]));
  const errors = reference.points.slice(0,-1).map((sample,i) => Math.abs(road[2*i].pos[1]-sample.pos[1]));
  const gradedSurface = {...metrics, knots:planes.map(p => (p.start+seam)%n).sort((a,b) => a-b),
    glbSamples:errors.length, glbRmsStuds:Math.sqrt(errors.reduce((s,v) => s+v*v,0)/errors.length),
    glbMaxStuds:Math.max(...errors), maxBank:Math.max(...road.map(p => Math.abs(p.bank)))};
  // Keep the established vertical alignment. The slab fitter and full-width
  // overlap audit below the profile stage check the new edges on those planes.
  const roadWidth=applyWidths(road,reference,read('source/road-edges.json'));
  return {road,gradedSurface,roadWidth};
}
