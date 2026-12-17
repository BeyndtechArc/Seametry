import { money, decimal, sessions, type Scenario } from "./model";
import { film } from "./flow.tokens";

export function shortAmount(n:bigint){
  if(n<100000n)return money(n);
  const unit=n>=100000000n?1000000n:1000n;
  return "$"+decimal((n+unit/2n)/unit)+(unit===1000n?"k":"M");
}

export function flow(c:HTMLCanvasElement, all:Scenario[], j:number, target:bigint, stamp:string, t:number, logo:HTMLImageElement, exporting:boolean, transition:number) {
  const {legs,binding:K,ceiling:M,coverage,fraction:r}=all[j];
  const {paper,ink,muted,red,olive}=film;
  const mobile=!exporting&&c.clientWidth<680;
  const W=mobile?360:1120,H=mobile?443:480,end=W-4;
  const scale=exporting?1920/1180:Math.min(3,devicePixelRatio)*c.clientWidth/W;
  if(!scale)return;
  const width=exporting?1920:Math.round(W*scale),height=exporting?1080:Math.round(H*scale);
  if(c.width!==width)c.width=width;
  if(c.height!==height)c.height=height;
  const g=c.getContext("2d")!;
  g.setTransform(scale,0,0,scale,0,0);
  g.fillStyle=paper;g.fillRect(0,0,width/scale,height/scale);
  const css=getComputedStyle(document.body);
  const display=css.getPropertyValue("--sm-font-family-display").trim();
  const ui=css.getPropertyValue("--sm-font-family-ui").trim();
  const mono=css.getPropertyValue("--sm-font-family-digest").trim();
  function text(s:string,x:number,y:number,size:number,col=ink,font=display,align:CanvasTextAlign="left",width=W){
    g.fillStyle=col;g.font=size+"px "+font;g.textAlign=align;g.fillText(s,x,y,width);
  }
  function label(s:string,x:number,y:number,align:CanvasTextAlign="left",width=W){
    text(s,x,y,mobile?10:12,muted,mono,align,width);
  }
  function line(x:number,y:number,x2:number,y2:number,col:string){
    g.strokeStyle=col;g.lineWidth=1;g.beginPath();g.moveTo(x,y);g.lineTo(x2,y2);g.stroke();
  }
  if(exporting){
    g.translate(30,19.375);
    if(logo.naturalWidth)g.drawImage(logo,5,3,56,56);
    text("Seametry",72,31,23);text("Open-AP ETF",72,49,11,muted,ui);
    label(stamp.toUpperCase(),end,40,"right",780);g.translate(0,64);
  }
  const alert=M<target;
  label("BASKET CEILING",4,32);label("TARGET COVERED",end,32,"right");
  text(money(M),2,mobile?77:101,mobile?36:68,ink,display,"left",W*.66);
  text(coverage,end,mobile?77:101,mobile?31:60,alert?red:olive,display,"right",W*.32);
  text(sessions[j]+(stamp.includes("Simulated")?" / Simulated block":""),5,mobile?102:132,mobile?14:18,ink,ui,"left",W*.46);
  text(money(alert?M:target)+" / "+money(target),end,mobile?102:132,mobile?11:18,muted,ui,"right",W*.51);
  const mid=mobile?252:292,span=mobile?236:247,L=mobile?92:135,R=mobile?339:1071,h=mobile?128:151;
  const first=legs.find(l=>l.key===K[0])!;
  const ks=legs.length<=6?legs:[first,...legs.filter(l=>l!==first).slice(0,4)];
  const bands=ks.map(l=>({key:l.key,w:l.w,other:false}));
  if(legs.length>6)bands.push({key:"Other",w:10000n-ks.reduce((n,l)=>n+l.w,0n),other:true});
  const gate=.69,gateX=L+(R-L)*gate;
  line(gateX,mid-span*.56,gateX,mid+span*.56,film.guide);
  let acc=0;
  for(let i=0;i<bands.length;i++){
    const leg=bands[i],w=Number(leg.w)/10000,active=!leg.other&&K.includes(leg.key);
    const sy=mid+(acc+w/2-.5)*h+(i-(bands.length-1)/2)*(span-h)/Math.max(1,bands.length-1);
    const ey=(acc+w/2-.5)*h,th=h*w,ly=mid+((i+.5)/bands.length-.5)*span;
    acc+=w;
    const col=active?(alert?film.active:film.fits):[film.acid,film.violet,film.teal,film.ochre,film.indigo,film.other][i];
    line(L-(mobile?26:48),ly,L-4,sy,col);
    text(leg.key,3,ly-2,mobile?12:17,active?col:ink,ui,"left",mobile?62:83);
    label(decimal(leg.w)+"%",4,ly+(mobile?12:17));
    const count=Math.max(4,Math.ceil(w*(mobile?95:165)));
    function point(u:number,v:number,q:number){
    const b=Math.min(1,u/gate),eased=b*b*(3-2*b);let pinch=Math.min(1,Math.max(0,(u-.2)/.49));pinch=pinch*pinch*(3-2*pinch);
    const factor=1-(1-q)*pinch,fan=Math.sin(Math.PI*b)**2;
    let y=mid+(sy-mid)*(1-eased)+(ey*eased)+v*th;
    y=mid+(y-mid+fan*((mobile?19:32)+20*(transition-r))*Math.sin(u*5+t*.7))*factor;
    return y}
    function path(v:number,q:number){g.beginPath();for(let m=0;m<=64;m++){const u=m/64;if(!q&&u>gate)break;g.lineTo(L+u*(R-L),point(u,v,q))}g.stroke()}
    g.lineWidth=mobile?.75:1;
    if(r<.999){g.strokeStyle=film.wash;for(let m=0;m<count;m+=2)path((m+.5)/count-.5,1)}
    g.fillStyle=col;g.beginPath();
    for(let n=0;n<=64;n++){const u=n/64;if(!r&&u>gate)break;g.lineTo(L+u*(R-L),point(u,-.5,r))}
    for(let n=64;n>=0;n--){const u=n/64;if(!r&&u>gate)continue;g.lineTo(L+u*(R-L),point(u,.5,r))}g.fill();
    g.strokeStyle=paper;g.globalAlpha=.16;g.lineWidth=.55;
    for(let m=0;m<count;m++){const v=(m+.5)/count-.5;path(v,r)}
    g.globalAlpha=1;g.lineWidth=1;g.strokeStyle=paper;if(r>0&&i>0)path(-.5,r);g.fillStyle=col;
    if(r>0)g.fillRect(R+3,mid+(ey-th/2)*r,5,Math.max(.4,th*r-1));
    for(let m=0;m<Math.max(2,count/6);m++){const u=(t*.16+i*.231+m*.618)%1,v=.41*Math.sin(17*m+i);if(!r&&u>gate)continue;g.beginPath();g.arc(L+u*(R-L),point(u,v,r),mobile?1.25:1.85,0,Math.PI*2);g.fillStyle=m%2?film.light:film.white;g.fill()}
    }
    for(const side of [-1,1]){const y=mid+side*(r*h/2+4);line(gateX-5,y,gateX+5,y,ink);line(gateX,y,gateX,mid+side*span*.56,ink)}
    
  const y=mobile?418:453;
  text("Limited by "+K.slice(0,2).join(" + ")+(K.length>2?" + "+(K.length-2):""),4,y,mobile?14:18,alert?red:olive,ui,"left",W*.56);
  text(money((first.need+5000n)/10000n)+" order / "+money(first.caps[j])+" cap",end,y,mobile?11:16,ink,ui,"right",W*.43);
  if(exporting){
    g.fillStyle=film.underline;g.fillRect(j*280,478,265,4);
    line(0,478,W,478,film.rule);
    sessions.forEach((s,i)=>text(s+"   "+shortAmount(all[i].ceiling),5+i*280,512,21,i===j?olive:ink,display,"left",270));
    label("THEORETICAL  /  ONE ORDER PER ASSET  /  USD",5,548);label("@BEYNDTECH",end,548,"right");
  }
}
