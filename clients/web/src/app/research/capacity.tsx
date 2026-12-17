"use client";

import { useEffect, useRef, useState } from "react";
import { calculate, decimal, header, hundredths, money, parse, sample, validate, type Rows } from "./model";
import { draw } from "./draw";
import styles from "./research.module.css";

function csv(rows:Rows){
  return [header,...rows.map(r=>[r.key,...r.caps.map(decimal),"",decimal(r.w)].join(","))].join("\n");
}
function save(blob:Blob,name:string){
  const link=document.createElement("a");
  link.href=URL.createObjectURL(blob);
  link.download="seametry-"+name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}
export function Capacity(){
  const [rows,setRows]=useState(()=>parse(sample));
  const [date,setDate]=useState("");
  const [target,setTarget]=useState(25000000n);
  const [session,setSession]=useState(3);
  const [heat,setHeat]=useState(false);
  const [block,setBlock]=useState("");
  const [edit,setEdit]=useState("");
  const [error,setError]=useState("");
  const [playing,setPlaying]=useState(false);
  const [present,setPresent]=useState(false);
  const [recording,setRecording]=useState(false);
  const canvas=useRef<HTMLCanvasElement>(null);
  const dialog=useRef<HTMLDialogElement>(null);
  const stamp=(date?"Imported / "+date:"Ondo snapshot / 2026-12-16")+(block?" / Simulated block: "+block:"");
  const all=calculate(rows,target,block);
  const current=all[session];
  const slider=String(target>200000000n?2000000n:target/100n);

  useEffect(()=>{
    const node=canvas.current!;
    const logo=new Image();
    const data=calculate(rows,target,block);
    let frame=0,alive=true;
    const reduced=matchMedia("(prefers-reduced-motion: reduce)");
    function paint(){
      if(!alive)return;
      cancelAnimationFrame(frame);
      draw(node,data,session,target,stamp,heat,reduced.matches?0:(performance.now()%1800)/1800,logo);
      if(!heat&&!reduced.matches&&!document.hidden&&playing)frame=requestAnimationFrame(paint);
    }
    const resize=new ResizeObserver(paint);
    resize.observe(node.parentElement!);
    const theme=new MutationObserver(paint);
    theme.observe(document.documentElement,{attributes:true,attributeFilter:["data-theme","class"]});
    document.fonts.ready.then(paint);
    document.addEventListener("visibilitychange",paint);
    reduced.addEventListener("change",paint);
    paint();
    return ()=>{alive=false;cancelAnimationFrame(frame);resize.disconnect();theme.disconnect();document.removeEventListener("visibilitychange",paint);reduced.removeEventListener("change",paint);};
  },[session,target,rows,stamp,heat,block,playing]);
  useEffect(()=>{
    if(!playing)return;
    const timer=setInterval(()=>setSession(i=>(i+1)%4),3600);
    return ()=>clearInterval(timer);
  },[playing]);
  useEffect(()=>{
    function exit(e:KeyboardEvent){if(e.key==="Escape")setPresent(false);}
    window.addEventListener("keydown",exit);
    return ()=>window.removeEventListener("keydown",exit);
  },[]);
  async function output(mode:"flow"|"heat"|"video"){
    setError("");setPlaying(false);
    try{
      const sheet=document.createElement("canvas");
      const logo=new Image();
      logo.src="/logo.svg";
      await Promise.all([logo.decode(),document.fonts.ready]);
      function paint(i:number,phase=0){draw(sheet,all,i,target,stamp,mode==="heat",phase,logo,true);}
      paint(session);
      if(mode!=="video"){
        sheet.toBlob(blob=>blob?save(blob,mode+".png"):setError("PNG unavailable."));
        return;
      }
      const mimeType=["video/mp4","video/webm"].find(t=>MediaRecorder.isTypeSupported(t));
      if(!mimeType)throw Error();
      const stream=sheet.captureStream(25);
      const recorder=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:6000000});
      const chunks:Blob[]=[];
      recorder.ondataavailable=e=>chunks.push(e.data);
      let start:number|undefined;
      recorder.start();
      setRecording(true);
      const timer=setInterval(()=>{
        start??=performance.now();
        const time=performance.now()-start;
        if(time>=14400){clearInterval(timer);recorder.stop();return;}
        const i=Math.floor(time/3600);
        setSession(i);paint(i,(time%1800)/1800);
      },40);
      recorder.onstop=()=>{
        clearInterval(timer);stream.getTracks().forEach(t=>t.stop());setRecording(false);
        const blob=new Blob(chunks,{type:mimeType});
        if(blob.size)save(blob,"capacity."+mimeType.split("/")[1]);
        else setError("Recording unavailable. Try Chart PNG.");
      };
    }catch{setError("Export unavailable in this browser. Try a PNG or CSV.");setRecording(false);}
  }
  function open(kind:string){
    setPlaying(false);setError("");setEdit(kind);dialog.current?.showModal();
  }
  return <section className={styles.lab}>
    <div className={styles.line}><h1>Basket capacity</h1><small>{stamp}</small></div>
    <div className={present?styles.present:styles.stage}>
      <div className={styles.line}>
        <div><small>Session ceiling</small><strong>{money(current.ceiling)}</strong></div>
        <div><small>Target covered</small><strong data-testid="coverage">{current.coverage}</strong></div>
      </div>
      <button className={styles.graph} aria-label="Next session" disabled={recording} onClick={()=>{setPlaying(false);setSession((session+1)%4);}}>
        <canvas ref={canvas}>Basket weights and session limits</canvas>
      </button>
      <div className={styles.line}><span>Binding · {current.binding.join(", ")}</span><span>{money(target)} target</span></div>
      <div className={styles.sessions}>{all.map(s=><button key={s.name} disabled={recording} aria-pressed={session===s.i} onClick={()=>{setSession(s.i);setPlaying(false);}}>{s.name}<b>{money(s.ceiling)}</b></button>)}</div>
      <div className={styles.tools}>
        <button disabled={recording} onClick={()=>setPlaying(!playing)}>{playing?"Pause":"Play"}</button>
        <button onClick={()=>setPresent(!present)}>{present?"Exit presentation":"Present"}</button>
        {present?<small>Seametry / {stamp}</small>:<button disabled={recording} aria-pressed={heat} onClick={()=>setHeat(!heat)}>{heat?"Flow chart":"Order heatmap"}</button>}
      </div>
      {heat&&<p>Order as % of session limit. Inverted cells exceed the limit. Blocked means zero capacity.</p>}
    </div>
    <fieldset disabled={recording} className={styles.tools}>
      <label>Target USD <input key={String(target)} type="number" min="1" max="1000000000" defaultValue={decimal(target)} onKeyDown={e=>{if(e.key==="Enter")e.currentTarget.blur();}} onBlur={e=>{
        const v=e.currentTarget;
        if(v.value&&v.validity.valid&&/^\d+$/.test(v.value)){setTarget(BigInt(v.value)*100n);setError("");}
        else{v.value=decimal(target);setError("Enter 1 to 1,000,000,000 whole dollars.");}
      }}/></label>
      <input aria-label="Adjust target" type="range" min="1" max="2000000" step="1" value={slider} onChange={e=>setTarget(BigInt(e.target.value)*100n)}/>
      <select aria-label="Simulated block" value={block} onChange={e=>setBlock(e.target.value)}>
        <option value="">No simulated block</option>{current.legs.map(r=><option value={r.key} key={r.key}>Block {r.key}</option>)}
      </select>
      <button onClick={()=>open("Edit basket")}>Edit basket</button>
      <button onClick={()=>open("Load limits")}>Load limits</button>
      <button onClick={()=>{setRows(parse(sample));setSession(3);setTarget(25000000n);setBlock("");setDate("");setHeat(false);setPlaying(false);setError("");}}>Reset</button>
    </fieldset>
    <div className={styles.tools}>
      <button disabled={recording} onClick={()=>output("flow")}>Chart PNG</button>
      <button disabled={recording} onClick={()=>output("heat")}>Heatmap PNG</button>
      <button disabled={recording} onClick={()=>{setHeat(false);output("video");}}>{recording?"Recording…":"Record 14.4s"}</button>
      <button onClick={()=>save(new Blob([csv(rows)],{type:"text/csv"}),"limits.csv")}>Save CSV</button>
    </div>
    {error&&!edit&&<p role="alert">{error}</p>}
    <details><summary>Limits and method</summary>
      <p>{date?"User-supplied USD limits.":<>First ten rows of <a href="https://status.ondo.finance/market">Ondo session limits</a>, 16 December 2026. Sample weights are illustrative.</>} One order per holding. Divide each limit by its weight and take the smallest result. Coverage stops at 100%. Ceilings round down to cents. Off-hours net limits, depth and fills are excluded.</p>
      {current.legs.map(r=><p key={r.key}>{r.key} · {money(r.caps[session])} / {decimal(r.w)}% = {money(r.caps[session]*10000n/r.w)}</p>)}
      <p>Changes last until reload. Save CSV keeps weights and original limits. Simulated blocks only affect the chart and visual exports.</p>
    </details>
    <dialog className={styles.dialog} ref={dialog} onClose={()=>{setEdit("");setError("");}}>
      <form key={edit} onSubmit={e=>{
        e.preventDefault();
        const fields=new FormData(e.currentTarget);
        try{
          const imported=edit==="Load limits";
          let next=imported?parse(String(fields.get("csv"))):rows.map(r=>({...r,w:hundredths(String(fields.get(r.key))||"0")}));
          if(imported&&!next.some(r=>r.w))next=next.map(r=>({...r,w:rows.find(old=>old.key===r.key)?.w||0n}));
          setRows(validate(next));setBlock("");
          if(imported)setDate(String(fields.get("date")));
          dialog.current?.close();
        }catch(err){setError((err as Error).message);}
      }}>
        <h2>{edit}</h2>
        {edit==="Load limits"?<>
          <label>Observation date <input required type="date" name="date" defaultValue={date}/></label>
          <p>Paste CSV or tab-separated USD limits. Column six is ignored. Include weights in column seven or keep matching holdings.</p>
          <textarea aria-label="Session limits" name="csv" rows={10} required defaultValue={csv(rows)}/>
        </>:rows.map(r=><label className={styles.line} key={r.key}>{r.key} % <input aria-label={r.key+" weight"} name={r.key} inputMode="decimal" defaultValue={decimal(r.w)}/></label>)}
        {error&&<p role="alert">{error}</p>}
        <div className={styles.tools}><button type="submit">{edit==="Load limits"?"Apply limits":"Apply weights"}</button><button type="button" onClick={()=>dialog.current?.close()}>Cancel</button></div>
      </form>
    </dialog>
  </section>;
}
