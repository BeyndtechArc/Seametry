import { decimal, money, percent, type Scenario } from "./model";

export function draw(canvas: HTMLCanvasElement, all:Scenario[], index:number, target:bigint, stamp:string, heat:boolean, phase:number, logo:HTMLImageElement, exported=false) {
  const {legs,coverage,ceiling,binding,fraction}=all[index];
  const width=exported ? 1080 : Math.max(270,canvas.clientWidth);
  const compact=width<600;
  const h=Math.max(compact?260:300,legs.length*(compact?34:42));
  const margin=exported?48:0, top=exported?230:0;
  const height=top+h+(exported?120:0);
  const dpr=exported?1.5:Math.min(3,devicePixelRatio);
  const ctx=canvas.getContext("2d")!;
  if(canvas.width!==Math.round(width*dpr))canvas.width=Math.round(width*dpr);
  if(canvas.height!==Math.round(height*dpr))canvas.height=Math.round(height*dpr);
  ctx.resetTransform();
  ctx.scale(dpr,dpr);
  const css=getComputedStyle(document.body);
  const token=(k:string)=>css.getPropertyValue("--sm-"+k).trim();
  const paper=token("surface-ground"),ink=token("text-primary"),green=token("accent-touch"),black=token("text-onTouch");
  const ui=token("font-family-ui"),mono=token("font-family-digest"),display=token("font-family-display");
  function box(x:number,y:number,w:number,h:number,color:string){
    ctx.fillStyle=color;ctx.fillRect(x,y,w,h);
  }
  function label(s:string,x:number,y:number,size:number,max:number,color=ink,font=ui,align:CanvasTextAlign="left"){
    ctx.fillStyle=color;ctx.font=size+"px "+font;ctx.textAlign=align;ctx.textBaseline="middle";ctx.fillText(s,x,y,max);
  }
  box(0,0,width,height,paper);
  const w=width-2*margin;
  if(exported){
    if(logo.naturalWidth)ctx.drawImage(logo,margin,30,42,42);
    label("Seametry   /   Basket capacity",104,52,28,540);
    label(heat?"Order limit used":all[index].name,width-margin,52,25,350,ink,mono,"right");
    label(heat?"Order size as % of limit":money(ceiling),margin,142,62,650,ink,display);
    label(heat?money(target):coverage+" covered",width-margin,142,42,320,ink,ui,"right");
    label(heat?"Target by holding   /   Session ceilings above columns":"Session ceiling   /   Target "+money(target),margin,200,22,w);
    label(stamp,margin,height-76,21,w,ink,mono);
    label("One order per holding. Net limits excluded. Illustrative only. Fills can vary.",margin,height-35,22,w);
  }
  ctx.translate(margin,top);
  const left=compact?78:exported?210:152;
  const head=heat?52:0,step=(h-head)/legs.length;
  const size=compact?12:exported?21:16;
  if(heat)all.forEach((s,i)=>{
    const cw=(w-left)/4,x=left+(i+.5)*cw;
    label(compact?["Pre","Reg","Post","Night"][i]:s.name,x,12,size,cw-4,ink,ui,"center");
    label(money(s.ceiling),x,35,size,cw-4,ink,ui,"center");
  });
  let start=0;
  const gate=left+(w-left)*.69;
  legs.forEach(({key,w:weight,caps,need},j)=>{
    const y=head+step*(j+.5);
    label(key,0,y-(compact?7:0),size,compact?left-6:left*.55,ink,mono);
    label(decimal(weight)+"%",compact?0:left*.57,y+(compact?7:0),size,compact?left-8:left*.38,ink);
    if(heat){
      caps.forEach((cap,i)=>{
        const cw=(w-left)/4,x=left+i*cw,limit=cap*10000n;
        const over=need>limit;
        box(x,y-step/2+2,cw-3,step-4,over?ink:green);
        if(!over){
          ctx.globalAlpha=.29*(1-Number(need*1000n/limit)/1000);
          box(x,y-step/2+2,cw-3,step-4,token("brand-white"));
          ctx.globalAlpha=1;
        }
        label(percent(need,limit),x+cw/2-1,y,size,cw-7,over?paper:black,mono,"center");
      });
      return;
    }
    const share=Number(weight)/10000;
    const endY=h*(.5+(start+share/2-.5)*fraction*.94);
    const input=h*.47*share,output=input*fraction;
    const from=h*(.03+.94*(start+share/2));
    start+=share;
    const x=left+(w-left)*.23;
    ctx.beginPath();
    ctx.moveTo(left,y-step*.40);
    ctx.bezierCurveTo(x,y-step*.4,x,from-input,(x+gate)/2,from-input);
    ctx.bezierCurveTo(gate,from-input,gate-20,endY-output,gate+10,endY-output);
    ctx.lineTo(w,endY-output);ctx.lineTo(w,endY+output);ctx.lineTo(gate+10,endY+output);
    ctx.bezierCurveTo(gate-20,endY+output,gate,from+input,(x+gate)/2,from+input);
    ctx.bezierCurveTo(x,from+input,x,y+step*.4,left,y+step*.4);
    ctx.closePath();
    ctx.fillStyle=green;ctx.fill();
    ctx.save();ctx.clip();
    ctx.globalAlpha=[0,.18,.08,.26,.04][j%5];box(left,0,w,h,black);
    ctx.globalAlpha=.22;
    for(let a=left-32+phase*32;a<w;a+=32)box(a,0,1,h,black);
    ctx.restore();
    ctx.strokeStyle=paper;ctx.lineWidth=2;ctx.stroke();
    if(binding.includes(key))box(left,y-step*.4,5,step*.8,ink);
  });
  if(!heat){
    box(gate,0,2,h*(1-fraction*.94)/2,ink);
    box(gate,h*(1+fraction*.94)/2,2,h*(1-fraction*.94)/2,ink);
  }
}
