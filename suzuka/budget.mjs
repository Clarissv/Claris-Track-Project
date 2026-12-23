export function checkBudget({meta,parts}){
  const limit=meta.heightProfile?8999:20000;
  if(parts.length+1>limit)throw Error(`Suzuka exceeds ${limit} objects including the existing grass plate`);
}
