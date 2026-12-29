// The stripe cuts arrive in metres, in the same horizontal frame as Spa.csv.
// A stripe is often cut twice by the diagonal of one quad. Join fragments
// before checking its width, keeping nearby pit lines and kerbs separate.
export function edgeCandidates(cuts) {
  const bands = {asphalt:[], paint:[], kerb:[]};
  for (const {role,lo,hi} of cuts.sort((a,b)=>a.lo-b.lo)) {
    const runs=bands[role], last=runs.at(-1);
    if (last && lo<=last[1]+.03) last[1]=Math.max(last[1],hi);
    else runs.push([lo,hi]);
  }
  // The main longitudinal stripe is about 0.265 m across. Grid boxes,
  // timing bars and most service-lane markings have different thicknesses.
  return bands.paint.filter(([a,b])=>b-a>=.235 && b-a<=.34 && b>1.5 && b<17)
    .map(([a,b])=>({edge:b, stripe:b-a,
      paved:bands.asphalt.some(([l,r])=>l<a-.1 && r>b-.1),
      boundary:bands.asphalt.some(([,r])=>Math.abs(r-b)<.15),
      kerb:bands.kerb.some(([l])=>Math.abs(l-b)<.1)}));
}

// At the two pit mouths and the service crossing above Raidillon, the
// normal intersects a merge line. It also cuts across the opposite leg of
// the La Source hairpin. Bridge these short spans between reliable pairs.
const crossings = [[74.75,83.25],[92.25,96.5],[297.75,304],[1359.5,1361.25]];
export function measureWidths(samples,ref) {
  const edges = samples.map(([left,right],i)=>{
    if (crossings.some(([a,b])=>i/4>=a && i/4<=b)) return null;
    const station=ref.points[i], prior=(station.wl+station.wr)/ref.studsPerMetre;
    // The thinner, parallel lines at the old pit lane run out onto access
    // roads. Prefer paint that ends on a kerb or the asphalt boundary.
    const penalty=q=>Math.abs(q.stripe-.266)*80 + (q.paved ? 0 : 1) - (q.kerb || q.boundary ? .25 : 0);
    let best=Infinity, pair=null;
    for (const l of left) for (const r of right) {
      if ([l,r].some(q=>q.stripe<.255 || q.stripe>.29)) continue;
      const span=l.edge+r.edge;
      if (span<8.25 || span>19 || Math.abs(span-prior)>3) continue;
      const cost=penalty(l)+penalty(r)+.5*Math.abs(span-prior-1);
      if (cost<best) {
        pair=[l.edge,r.edge].map(v=>Math.round(v*1000)/1000);
        best=cost;
      }
    }
    return pair;
  });
  const measured=edges.filter(Boolean).length;
  if (measured < .95*samples.length) throw Error('Insufficient paired Spa edge stripes');
  return {units:'metres',order:['left','right'],measured,edges};
}

export const metresPerWidthStud=.28;
export const edgeInset=.55, stripeWidth=.52;
// Allow for the chord error on *both* stripes, plus rounding of parts.
export const stripeTolerance=.214;
const minimum=Math.ceil((32+2*edgeInset+stripeWidth+2*stripeTolerance)*10)/10;

export function applyWidths(road,ref,survey) {
  const {edges}=survey, n=edges.length;
  if (survey.sourceSha256!==ref.sourceSha256 || survey.centerlineSha256!==ref.centerlineSha256 ||
      survey.units!=='metres' || n!==ref.points.length-1 || road.length!==2*n+1)
    throw Error('Road widths do not match the Spa survey');
  const wrap=i=>(i+n)%n;
  const widths=edges.map((pair,i)=>{
    if (pair===null) return null;
    if (pair.length!==2 || pair.some(v=>!Number.isFinite(v) || v<=0) || pair[0]+pair[1]>19.001)
      throw Error('Invalid measured Spa edges at row '+i/4);
    return pair[0]+pair[1];
  });
  const measured=widths.filter(Boolean).length;
  if (measured!==survey.measured || measured<.95*n) throw Error('Incomplete Spa width survey');
  // Hold the measured approach width through the tightest part of the
  // hairpin. The rounded inside edge already adds space here. Start opening
  // out to the exit width once the centreline rotates past the apex.
  const apex=81.25*4;
  if (widths[apex]===null) widths[apex]=widths[74.5*4];
  for (let i=0;i<n;i++) {
    if (widths[i]!==null) continue;
    let a=i-1,b=i+1;
    while (widths[wrap(a)]===null) a--;
    while (widths[wrap(b)]===null) b++;
    if (b-a>100) throw Error('Long gap in Spa edge markings at '+i/4);
    for (let j=a+1;j<b;j++) {
      const t=(j-a)/(b-a);
      widths[wrap(j)]=widths[wrap(a)]*(1-t)+widths[wrap(b)]*t;
    }
    i=b;
  }
  // The aligned GLB and CSV can be several metres apart laterally. Transfer
  // the measured *span* to the CSV route, preserving its left/right balance.
  // Filter both edges around the closed loop before densifying the profile.
  const profile=widths.map((_,i)=>{
    let span=0,share=0,total=0;
    for (let j=-18;j<=18;j++) {
      const k=wrap(i+j), w=Math.exp(-.5*(j/6)**2),p=ref.points[k];
      span+=w*widths[k]; share+=w*p.wr/(p.wr+p.wl); total+=w;
    }
    const width=Math.max(minimum,Math.min(19,span/total)/metresPerWidthStud);
    const wr=width*share/total;
    return {wr,wl:width-wr};
  });
  for (const [i,p] of road.entries()) {
    const a=profile[wrap(i>>1)],b=profile[wrap((i+1)>>1)];
    p.wr=(a.wr+b.wr)/2; p.wl=(a.wl+b.wl)/2;
  }
  return {source:'source/road-edges.json',metresPerWidthStud,measured,interpolated:n-measured};
}
