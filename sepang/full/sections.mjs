// All stations refer to the new eight-samples-per-CSV lap. Positive
// offsets point toward the grandstand on the grid. A ray can hit a service
// road, the pit, or the opposite leg of a hairpin before the useful wall.
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
function interpolate(knots,i){
  const j=knots.findIndex(([k])=>k>=i);
  if(j<0||i<knots[0][0])return;
  if(j===0)return knots[0][1];
  const [a,u]=knots[j-1],[b,v]=knots[j];
  return u+(v-u)*(i-a)/(b-a);
}
// Interpolate across service exits and converging normals on the inside
// of tight turns. The two pit walls have independent maps in barriers.mjs.
const guides={
  '-1':[
    [[0,38],[1000,41],[1130,44],[1180,44],[1230,51],[1270,86],[1320,105],[1430,130]],
    [[2360,44],[2450,67],[2490,68],[2540,45],[2600,49],[2640,58],[2710,42]],
    [[2820,41],[2960,46]],[[3180,184],[3240,196],[3290,168],[3370,99],[3490,58],[3620,53],[3750,61],[3870,107]],
    [[3960,126],[4050,113],[4100,78],[4150,51],[4210,57],[4320,78]],
    [[4470,72],[4560,82],[4790,76],[5050,66],[5080,155],[5110,151],[5220,113]],
    [[5220,113],[5290,76],[5410,64],[5600,52],[5660,48],[5740,83],[5830,99]],
    [[6370,179],[6430,145],[6550,138],[6670,115],[6710,75],[6750,57],[6790,60],[6860,83],[6960,65],[7060,45],[7350,43],[7580,49]],
    [[7680,54],[8040,80],[8160,95],[8200,117],[8225,175],[8245,232],[8280,195],[8320,168],[8340,163],[8400,196],[8500,110],[8610,47],[8864,38]],
  ],
  '1':[
    [[0,41],[870,41],[955,45],[998,57],[1020,148],[1036,196],[1060,178],[1100,138],[1140,95],[1180,76],[1240,54],[1300,42],[1400,77]],
    [[1850,191],[1910,207],[2010,186],[2110,129]],
    [[2490,45],[2530,58],[2575,197],[2610,184],[2650,156],[2700,110],[2740,88]],
    [[3490,140],[3550,181],[3600,203],[3730,162]],[[4060,46],[4100,68],[4150,202],[4210,205],[4350,159]],
    [[4900,42],[5010,43],[5060,40],[5110,40],[5160,45],[5190,51]],
    [[6640,199],[6730,207],[6770,182],[6810,124],[6890,77],[7000,49],[7110,42],[7500,41],[8080,41],[8150,43],[8220,51],[8280,50],[8350,43],[8440,40],[8864,41]],
  ]
};
const beds=[[-1,2950,3340],[-1,6150,6420],[1,1440,2138],[1,3415,3820],
  [1,4105,4545],[1,5235,5820],[1,6380,7000]];
// Folded colour bands on the four large escape areas, with a separate
// reversed tricolour wedge between T15 and the diagonal pit approach.
const motifs=[
  [1,1005,1245,[[1005,3],[1020,67],[1035,143],[1065,132],[1100,100],[1130,66],[1170,35],[1220,23],[1245,3]],[[1005,30],[1040,25],[1100,17],[1170,6],[1245,6]]],
  [1,2540,2694,[[2540,3],[2560,74],[2575,140],[2610,117],[2660,82],[2694,5]],[[2540,25],[2560,15],[2580,39],[2694,33]]],
  [-1,5040,5123,[[5040,3],[5060,51],[5085,110],[5103,99],[5123,4]],[[5040,11],[5123,10]]],
  [-1,8188,8327,[[8188,3],[8220,52],[8245,151],[8270,137],[8300,86],[8327,4]],[[8188,8],[8265,10],[8280,24],[8327,78]]],
  [-1,8330,8495,[[8330,4],[8344,69],[8385,68],[8420,51],[8460,28],[8495,3]],[[8330,3],[8495,3]],true]
];

export function sections({road},site){
  const sides={},n=road.length-1;
  for(const side of [-1,1]){
    const stations=road.slice(0,n).map((p,i)=>{
      const q=site.sections[Math.floor(i/2)][side===1?1:0];
      const edge=side===1?p.wr:p.wl,shift=clamp(edge-(q.edge??edge),-32,40);
      const guide=guides[side].map(g=>interpolate(g,i)).find(v=>v!==undefined);
      const hit=q.walls.find(([d])=>d+shift>edge+3&&d+shift<=233);
      let radius=guide??(hit?hit[0]+shift:edge+21);
      radius=clamp(radius,edge+13,234);
      const gravel=beds.some(([s,a,b])=>s===side&&i>=a&&i<=b)&&q.gravel.filter(([a,b])=>b-a>=7&&a+shift<=73)
        .sort((a,b)=>b[1]-b[0]-(a[1]-a[0]))[0];
      const inner=gravel?clamp(gravel[0]+shift,edge+4,edge+29):0;
      const outer=gravel?clamp(gravel[1]+shift,inner+6,side<0&&i>=6150&&i<=6420?179:222):0;
      const motif=motifs.find(([s,a,b])=>side===s&&i>=a&&i<=b);
      const bands=[];
      let paved=0;
      if(motif){
        const start=interpolate(motif[4],i),w=interpolate(motif[3],i),fan=motif[5];
        const widths=fan?[17,18,18,21]:[31,34,35,60],colors=fan?[13,14,4,9]:[9,4,14,13];
        let d=0;
        for(let j=0;j<4&&w-d>1;j++){
          const a=edge+start+d;d+=widths[j];
          bands.push({a,b:edge+start+Math.min(d,w),color:colors[j]});
        }
        paved=edge+start+w+3;
      }
      const role=hit?.[1]==='impact'||motif&&!motif[5]?'impact':'rail';
      return {edge,radius,inner,outer,paved,bands,role};
    });
    function filter(key,radius){
      const around=(i,j)=>stations[(i+j+n)%n][key];
      const med=stations.map((_,i)=>Array.from({length:radius*2+1},(_,j)=>around(i,j-radius)).sort((a,b)=>a-b)[radius]);
      const out=med.map((v,i)=>{
        if(!v)return 0;
        let total=0,count=0;
        for(let j=-radius;j<=radius;j++){
          const value=med[(i+j+n)%n];if(!value)continue;
          const weight=radius+1-Math.abs(j);total+=value*weight;count+=weight;
        }
        return total/count;
      });
      stations.forEach((q,i)=>q[key]=out[i]);
    }
    filter('radius',9);filter('inner',5);filter('outer',5);
    for(const [i,q] of stations.entries()){
      if(q.outer)q.radius=Math.max(q.radius,q.outer+6);
      if(q.paved&&!(side<0&&i>8280))q.radius=Math.max(q.radius,q.paved+6);
      if(q.outer&&q.outer<q.inner+4)q.inner=q.outer=0;
    }
    // Limit changes in wall offset where rays leave one section of rail
    // and pick up the next. Maintain a continuous recovery strip below it.
    for(let k=0;k<2;k++)for(const seq of [stations,[...stations].reverse()])
      for(let i=1;i<n;i++)seq[i].radius=Math.max(seq[i].radius,seq[i-1].radius-1.42);
    stations.push(stations[0]);sides[side]=stations;
  }
  return sides;
}
