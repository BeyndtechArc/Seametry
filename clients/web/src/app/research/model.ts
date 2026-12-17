export const sessions = ["Pre-market", "Regular", "Post-market", "Overnight"];
export const header = "symbol,pre,regular,post,overnight,off_hours_excluded,weight";
export const sample = header + `
AAPLon,600000,3000000,600000,600000,,50
AAOIon,160000,460000,110000,80000,,20
ABNBon,100000,200000,100000,50000,,15
AALon,10000,200000,20000,20000,,10
ABTon,100000,200000,100000,17500,,5
AAONon,10000,150000,0,0,,0
ABBVon,20000,200000,10000,20000,,0
ACHRon,10000,200000,10000,0,,0
ACLSon,10000,150000,0,0,,0
ACMRon,10000,90000,0,0,,0`;

const scale = 10000n;
export function hundredths(s: string) {
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(s)) throw Error("Use positive amounts or zero, with up to two decimal places.");
  const [a,b=""] = s.split(".");
  return BigInt(a + b.padEnd(2,"0"));
}
export function decimal(x: bigint) {
  return String(x/100n) + (x%100n ? "."+String(x%100n).padStart(2,"0").replace(/0$/,"") : "");
}
export const money = (x: bigint) => "$"+(x/100n).toLocaleString("en-US")+(x%100n ? "."+String(x%100n).padStart(2,"0") : "");
export function percent(a: bigint,b: bigint) {
  if (!b) return "Blocked";
  const p=(a*scale+b/2n)/b;
  if (a && !p) return "<0.01%";
  if (p===scale && a!==b) return a<b ? ">99.99%" : "<100.01%";
  return decimal(p)+"%";
}
export function parse(csv:string) {
  const seen=new Set<string>();
  const rows=csv.trim().split(/\r?\n/).filter(line=>line.trim()&&!/^(symbol|ticker|asset)[,\t]/i.test(line)).map(line=>{
    const cells=line.split(line.includes("\t") ? "\t" : /,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(s=>s.trim().replace(/^"|"$/g,""));
    const key=cells[0];
    if (!/^[a-zA-Z][\w.-]{0,15}$/.test(key)||seen.has(key.toUpperCase())||cells.length<5||cells.length>7) throw Error("Check symbols, duplicate rows and the four session columns.");
    seen.add(key.toUpperCase());
    const caps=cells.slice(1,5).map(s=>{
      if(!/^\$?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(s)) throw Error("Check the USD limit for "+key+".");
      return hundredths(s.replace(/^\$/,"").replace(/,/g,""));
    });
    return {key,caps,w:hundredths((cells[6]||"0").replace(/%$/,""))};
  });
  if (!rows.length || rows.length>40) throw Error("Enter 1 to 40 rows.");
  return rows;
}
export type Rows = ReturnType<typeof parse>;
export function validate(rows:Rows) {
  if(rows.reduce((sum,r)=>sum+r.w,0n)!==scale) throw Error("Weights must total 100%.");
  if(rows.filter(r=>r.w).length>12) throw Error("Use up to 12 holdings.");
  return rows;
}
export function calculate(rows:Rows,target:bigint,block:string) {
  const legs=validate(rows).filter(r=>r.w).map(r=>({...r,need:target*r.w,caps:r.caps.map(c=>r.key===block?0n:c)}));
  return sessions.map((name,i)=>{
    const min=legs.reduce((a,b)=>a.caps[i]*b.w<=b.caps[i]*a.w?a:b);
    const num=min.caps[i]*scale, den=min.w*target;
    const binding=legs.filter(r=>r.caps[i]*min.w===min.caps[i]*r.w).map(r=>r.key);
    return {name,i,legs,binding,ceiling:num/min.w,coverage:percent(num<den?num:den,den),fraction:Number(num<den?num*1000000n/den:1000000n)/1000000};
  });
}
export type Scenario = ReturnType<typeof calculate>[number];
