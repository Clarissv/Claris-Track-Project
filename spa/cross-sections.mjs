import {read} from './model.mjs';

// Distances here are from the centreline, in studs. Row numbers refer to
// Spa.csv. One side of the course can have tarmac, a gravel bed AND a wall.
const clamp = (v,lo,hi) => Math.max(lo,Math.min(hi,v));
const lerp = (a,b,t) => a+(b-a)*t;
const median = a => a.sort((x,y) => x-y)[a.length>>1];
function interpolate(profile, row) {
  for (let j = 1; j < profile.length; j++) {
    const [s,v] = profile[j-1], [t,w] = profile[j];
    if (row >= s && row <= t) return lerp(v,w,(row-s)/(t-s));
  }
}

// At the paddock, split barriers, hairpins and service gates a cross-section
// may hit a *different* road or wall beyond the first one. Keep the correct
// branch through these short intervals using stations on the GLB outline.
const branches = {
  '-1': [
    [[68,32],[73,32],[78,39],[82,39],[87,35],[91,65],[96,46],[106,42]],
    [[110,34],[119,36],[132,38],[142,36],[150,38],[188,38],[205,39],[211,40],[215,46]],
    [[519,41],[523,37],[528,37]],
    [[599,35],[603,35],[613,36],[630,35],[640,33]],
    [[652,36],[655,45],[659,61],[663,54]],
    [[912,34],[918,35],[922,43],[927,72],[931,78]],
    [[1338,171],[1347,204],[1354,155],[1360,94],[1366,55]],
  ],
  '1': [
    [[73,64],[75,96],[77,115],[79,131],[81,121],[84,77],[88,69]],
    [[211,54],[217,55],[223,64],[225,70]],
    [[486,39],[489,126],[494,190],[500,214],[504,219],[510,205],[515,181],[518,156],[520,142],[522,98],[525,48],[528,35]],
    [[600,34],[604,46],[607,99],[610,117],[613,109]],
    [[916,88],[924,66],[929,86],[933,89],[939,75],[947,38],[952,34]],
    [[1356,54],[1360,100],[1362,113],[1364,81],[1368,35],[1372,32]],
  ],
};

// The zones delimit connected patches. Widths within a patch are measured
// from the triangle intersections. The range limits reject hairline decals,
// service roads behind the wall and the old pit lane below La Source.
// [side, start, end, appearance, minimum radius, maximum radius]
const paving = [
  [-1,0,74,11,31,42],[-1,74,110,11,33,72],[-1,110,214,11,30,39],
  [1,44,71,11,29,44],[1,71,88,11,34,80],[1,88,121,11,29,45],
  [1,196,222,11,33,54],[1,222,283,12,35,103],
  [-1,210,243,11,32,46],[-1,244,307,12,34,90],
  [-1,460,537,12,29,38],[1,481,527,12,35,144],[1,527,559,12,27,33],
  [1,600,650,12,35,68],[1,650,696,11,32,75],[-1,646,686,11,30,57],
  [-1,759,888,12,34,69],[1,889,923,12,27,35],[-1,923,977,12,27,50],
  [1,975,1032,12,28,33],[1,1064,1154,12,30,50],[-1,1163,1301,12,32,58],
  [-1,1338,1365,11,34,59],[1,1331,1371,11,34,104],[-1,1365,1401,11,31,65],
];
// Gravel is always outside the recovery pavement on mixed shoulders.
// [side, first, last, inner limit, outer limit]
const beds = [
  [1,79,120,31,88],[-1,469,538,29,61],[1,528,562,28,86],
  [1,606,645,36,110],[-1,660,685,30,53],[-1,766,884,36,160],
  [1,895,924,29,110],[-1,925,960,28,94],[1,987,1150,29,77],
  [-1,1166,1297,32,112],
];

function surveySide(sections, col) {
  const side = col ? 1 : -1, n = sections.length;
  const rows = sections.map((s,i) => {
    const {walls,tarmac=[],apron=[],gravel=[]} = s[col], row = i/4;
    const [d,role] = walls[0] ?? [];
    const measured = branches[side].map(profile => interpolate(profile,row)).find(v => v !== undefined);
    const min = row < 71 || row > 1368 ? 32 : 35;
    const radius = clamp(measured ?? d ?? min,min,225);
    const pavement = paving.find(([sign,a,b]) => sign===side && row>=a && row<b);
    const bed = beds.find(([sign,a,b]) => sign===side && row>=a && row<b);
    const pavedEnd = Math.max(0,...[...tarmac,...apron].filter(([a]) => a<35).map(run => run[1]));
    const sand = gravel.filter(([a,b]) => b-a>4 && a<radius-3 && b>28).sort((a,b) => (b[1]-b[0])-(a[1]-a[0]))[0];
    let paved = 0, inner = 0, outer = 0;
    if (pavement) {
      paved = clamp(pavedEnd,pavement[4],pavement[5]);
      // Broad escape roads are divided by joints and carpets in the model.
      if (side===1 && row>=486 && row<=525) {
        paved=interpolate([[486,44],[490,97],[493,109],[498,115],[505,121],
          [509,115],[513,68],[517,34],[525,29]],row);
      }
      if (side===1 && row>=224 && row<=269) paved = radius;
      if (side===-1 && row>=255 && row<296) paved = radius;
      if (side===1 && row>=1331 && row<1368) paved = Math.min(77,radius+1);
      if (side===1 && row>=71 && row<79) paved = Math.min(radius,interpolate([[71,38],[76,85],[78,92],[79,49]],row));
      if (side===-1 && row>=1365) paved = radius;
      paved = Math.min(paved,radius+2);
    }
    if (bed) {
      inner = clamp(sand?.[0] ?? bed[3],bed[3],Math.max(bed[3],radius-10));
      outer = Math.min(radius+1,bed[4],sand?.[1] ?? radius);
      if (outer-inner<5) inner = outer = 0;
      if (inner && paved) paved = inner+.55;
    }
    return {i,row,role,measured:d,radius,paved,paint:pavement?.[3],inner,outer};
  });
  // Eliminate isolated holes from seams in the input mesh. Smooth the measured
  // distances, not the CSV road. The rail remains independent of the kerbs.
  for (const field of ['radius','paved','inner','outer']) {
    const values = rows.map(p => p[field]);
    const k = field==='radius' ? 3 : 5;
    const filtered = rows.map((_,i) => median(Array.from({length:2*k+1},(_,j) => values[(i+j-k+n)%n])));
    rows.forEach((p,i) => {
      if (!filtered[i]) { p[field]=0; return; }
      let sum = 0, weight = 0;
      for (let j=-k; j<=k; j++) {
        const q = filtered[(i+j+n)%n]; if (!q) continue;
        const w = k+1-Math.abs(j); sum += w*q; weight += w;
      }
      p[field] = sum/weight;
    });
  }
  for (const p of rows) {
    if (p.paved && !p.paint) p.paint=rows[(p.i-1+n)%n].paint ?? 11;
    if (p.paved && p.inner) p.paved = p.inner+.65;
    if (p.outer && p.outer-p.inner<4) p.inner=p.outer=0;
    if (!p.role) p.role=rows[(p.i-1+n)%n].role ?? 'rail';
  }
  const result = [];
  for (let i=0; i<n; i++) {
    const a = rows[i], b = rows[(i+1)%n], half = {...a,row:a.row+.125};
    for (const field of ['radius','paved','inner','outer']) if (a[field] && b[field]) half[field]=(a[field]+b[field])/2;
    result.push(a,half);
  }
  result.push({...result[0],row:n/4});
  return result;
}

// Keep the space *outside* each original racing edge when widening the
// asphalt. Move the entire recovery strip, including its gravel bed, as a
// unit. Ease out the wall displacement where wide escape roads lead to
// fixed structures such as the Raidillon stand.
export function crossSections(survey,centerline) {
  const ref=read('source/spa-reference.json'), n=centerline.length-1;
  if (survey.sections.length*2!==n || ref.points.length!==survey.sections.length+1)
    throw Error('Spa road and shoulder sampling differ');
  const result={};
  for (const side of [-1,1]) {
    const rows=result[side]=surveySide(survey.sections,side===1 ? 1 : 0);
    const field=side===1 ? 'wr' : 'wl';
    const change=centerline.map((q,i)=>{
      const a=ref.points[i>>1],b=ref.points[(i+1)>>1];
      return q[side===1 ? 3 : 4]-(a[field]+b[field])/2;
    });
    for (const [i,s] of rows.entries()) {
      let amount=0;
      for (let k=-12;k<=12;k++) amount+=change[(i+n+k)%n]*(13-Math.abs(k))/169;
      const shift=Math.max(0,amount);
      s.radius+=shift*clamp((90-s.radius)/28,0,1);
      for (const key of ['paved','inner','outer']) if (s[key]) s[key]+=shift;
    }
  }
  return result;
}
