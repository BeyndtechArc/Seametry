import { theme } from "@shared/tokens";

// Every picture is one field of engraved lines: phase says where a line runs,
// weight says how thick it is. The colours are tokens, so the drawing and the
// type around it cannot drift apart.
const inks = theme.light.engraving;

const vec3 = (hex: string) =>
  `vec3(${[1, 3, 5].map((at) => (parseInt(hex.slice(at, at + 2), 16) / 255).toFixed(4)).join(",")})`;

const palette = Object.entries({
  PAPER: inks.paper, INK: inks.ink, ACID: inks.acid, LILAC: inks.lilac, STONE: inks.stone, BONE: inks.bone, IRON: inks.iron,
}).map(([name, hex]) => `const vec3 ${name}=${vec3(hex)};`).join("\n");

export const vertexSource = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a,0.,1.); }`;

/** A phone only ever compiles the pictures it is showing: one program per scene, and one per change of scene. */
export const fragmentSource = (from: number, to: number, change: number) => {
  const has = (scene: number) => Number(from === scene || (change > 0 && to === scene));
  const defines = [
    `#define SA S${from}`, `#define SB S${to}`, `#define MODE ${change}`,
    `#define USE_HAND ${has(0)}`, `#define USE_BOBS ${has(1)}`, `#define USE_BAR ${Number(has(3) > 0 || change === 3)}`, `#define USE_PLATE ${has(4) | has(5)}`,
  ].join("\n");
  return source.replace("//DEFINES", () => defines).replace("//PALETTE", () => palette);
};

const source = `#version 300 es
precision highp float; precision highp int;
//DEFINES
out vec4 O;
uniform vec2 uRes; uniform float uDpr; uniform float uTime;
// SA: scene under, SB: scene arriving, MODE: the edge between them. Set when the program is built,
// so a phone only ever compiles and runs the pictures it is showing.
uniform float uT; uniform vec2 uPt;   // progress, and the point (css px) it starts from
uniform float uDark;
uniform vec3 uV[7];                   // per scene: centre x,y (css px), px per unit
uniform sampler2D tHand, tHandB, tCert, tBar, tLiftA, tLiftB;
uniform float uCert;
uniform vec3 uBob[3]; uniform float uBobIn; uniform float uDrop;
uniform float uDraft, uTide, uRoute, uFlat;
uniform float uPull, uCool; uniform float uCut[6];
uniform float uFing;                  // how far the first finger is lifted
uniform vec3 uPod; uniform vec4 uLevel; uniform float uFade; // the level: centre and scale; its tilt, where the bubble is, how fast it goes, how far it has settled
uniform vec2 uChart;                  // top and bottom of the chart (css px)

//PALETTE

float ln(float ph, float w, float d){ float f=abs(fract(ph)-.5)*2.; return w<=.001?0.:clamp((w-f)/(2.*d+1e-5)+.5,0.,1.)*smoothstep(0.,.05,w); }
float gd(float p){ return min(length(vec2(dFdx(p),dFdy(p))),1.); }
vec2 loc(vec2 q,int i){ vec3 v=uV[i]; return vec2(q.x-v.x,v.y-q.y)/v.z; }
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }

#if USE_HAND
// 1. the sheet and the hand on it
const vec2 HX=vec2(-.86,.86), HY=vec2(2.75,-1.45);
vec4 texZ(sampler2D t,vec2 at,vec2 lo,vec2 hi){ // 12-bit depth, filtered by hand after decoding
  vec2 p=at-.5,f=fract(p); ivec2 i=ivec2(floor(p)); vec4 r=vec4(0.); float wt=0.;
  for(int k=0;k<4;k++){ ivec2 o=ivec2(k&1,k>>1); ivec2 c=clamp(i+o,ivec2(lo),ivec2(hi)-1); vec3 a=texelFetch(t,c,0).rgb;
    float w=(o.x==0?1.-f.x:f.x)*(o.y==0?1.-f.y:f.y); float cv=step(.002,a.r+a.g+a.b); w=w*cv+1e-6*cv;
    r+=vec4((a.r*255.*16.+a.g*15.)/4096.-.25,a.b,0.,0.)*w; wt+=w; }
  return wt>0.?r/wt:vec4(0.); }
// Twelve poses are baked, a degree apart, each with the first finger a little higher and the shadow it really throws.
void hand(vec2 q,out vec3 bg,out vec3 ink,out float a){
  bg=mix(PAPER,STONE,uDark); ink=mix(INK,BONE,uDark); a=0.;
  vec2 p=loc(q,0); vec2 uv=vec2((p.x-HX.x)/(HX.y-HX.x),(HY.x-p.y)/(HY.x-HY.y));
  float CA=-.075; vec2 dc=p-vec2(-.01,-.47); vec2 c=vec2(dc.x*cos(CA)+dc.y*sin(CA),-dc.x*sin(CA)+dc.y*cos(CA)); vec2 cu=c/vec2(.735,.93);
  vec2 aa=vec2(1.5/uV[0].z/uDpr);
  vec2 e=(vec2(.735,.93)-abs(c)); float in_=clamp(min(e.x,e.y)/aa.x+.5,0.,1.);
  float hph=0.,hw=0.,cw=0.,m=0.,ed=0.;
  bool inb=all(greaterThan(uv,vec2(0.)))&&all(lessThan(uv,vec2(1.)));
  vec4 g=vec4(0.); vec3 b=vec3(0.);
  vec2 lp=vec2((p.x+.86)/1.032,(1.1-p.y)/1.99824); float up=all(greaterThan(lp,vec2(0.)))&&all(lessThan(lp,vec2(1.)))?floor(uFing*12.+.5):0.;
  if(inb&&up<.5){ vec2 z=vec2(textureSize(tHand,0)); g=texZ(tHand,uv*z,vec2(0.),z); b=textureLod(tHandB,uv,0.).rgb; m=floor(texelFetch(tHandB,ivec2(uv*vec2(textureSize(tHandB,0))),0).r*255./20.+.5); ed=b.g; }
  else if(inb){ vec2 cell=vec2(textureSize(tLiftA,0))/vec2(4.,3.),o=vec2(mod(up-1.,4.),floor((up-1.)/4.))*cell; vec2 at=o+min(lp,vec2(.9995))*cell;
    g=texZ(tLiftA,at,o,o+cell); b=textureLod(tLiftB,at/vec2(textureSize(tLiftB,0)),0.).rgb; m=floor(texelFetch(tLiftB,ivec2(at),0).r*255./20.+.5); ed=b.g; }
  const float seen=1.;
  float t2=clamp(1.08-g.y*1.12,0.,1.);
  float F=66.; float P1=(p.x*.10+p.y+g.x*.62)*F, P2=(p.x*.86+p.y*.5+g.x*.2)*F*.9, P3=(p.x+p.y*.1+g.x*.3)*F*.8, P4=(p.x*.35+p.y-g.x*.75)*F;
  float d1=gd(P1),d2=gd(P2),d3=gd(P3),d4=gd(P4);
  float C1=(c.y)*F*1.0; float dC=F/uV[0].z/uDpr;
  bool sheet=m>9.5||m<.5;
  // the sheet, visible from the start
  if(in_>0.&&(sheet||seen<1.)){
    vec3 acid=ACID; vec4 ct=texture(tCert,vec2(cu.x*.5+.5,.5-cu.y*.5)); float ci=ct.r*uCert;
    float shade=(m>9.5)?clamp((.78-g.y)*1.35,0.,.92):0.; 
    float hatch=ln(C1,shade*seen,dC);
    float own=max(ci,hatch);
    bg=mix(bg,acid,in_); ink=mix(ink,INK,in_); a=max(a,own*in_);
    if(uDark>.5){ }
  }
  if(!sheet&&seen>0.){
    vec3 skinBg=mix(PAPER,STONE,uDark), skinInk=mix(INK,BONE,uDark);
    float tn=uDark>.5?clamp(g.y*1.02+.03,0.,1.):t2; float w=.07+.80*tn; float l;
    if(m<1.5) l=max(ln(P1,w,d1),uDark>.5?0.:ln(P2,clamp((t2-.62)*1.5,0.,.6),d2));
    else if(m<2.5) l=ln(P3,.05+.7*tn,d3);
    else if(m<3.5) l=ln(P4,uDark>.5?.1+.5*tn:.45+.5*t2,d4);
    else if(m<4.5) l=ln(P3*1.1,.05+.7*tn,d3*1.1);
    else l=ln(P1,.2+.6*tn,d1);
    float cv=seen; // lines swell as the rubbing gets heavier
    l=clamp(l*smoothstep(0.,.9,seen+l*.2),0.,1.);
    l=max(l,ed*smoothstep(.25,.8,seen));
    float fillv=smoothstep(.45,.95,seen);
    bg=mix(bg,skinBg,mix(1.,1.,fillv)*fillv); 
    if(fillv<1.&&in_>0.){ ink=mix(INK,skinInk,fillv); } else ink=skinInk;
    a=mix(max(a*(1.-seen),l),l,fillv);
  }
}

#endif
#if USE_BOBS
// 2. three plumb bobs. The height of a point is the price it saw.
float bead(float h,float c,float w){ float t=(h-c)/w; return exp(-t*t*t*t); }
float prof(float h){ // turned brass, h from 0 at the ring to 1 at the point
  float r=.024*step(.03,h); r=max(r,.046*sqrt(max(0.,1.-pow((h-.026)/.026,2.))));
  r=mix(r,.066,smoothstep(.082,.092,h)); 
  float body=.070+.133*sin(clamp((h-.150)/.29,0.,1.)*1.5708); r=mix(r,body,smoothstep(.140,.152,h));
  float cone=.203*pow(max(0.,(1.-h)/.545),.88); r=h>.455?cone:r;
  r+=.018*bead(h,.112,.017)+.017*bead(h,.452,.017)-.006*bead(h,.482,.007);
  return r; }
void bobs(vec2 q,out vec3 bg,out vec3 ink,out float a){
  bg=mix(LILAC,STONE,uDark*.0); ink=INK; a=0.; vec2 p=loc(q,1); float px=1./uV[1].z/uDpr; const float S=1.47;
  float rail=(uV[1].y-uChart.x)/uV[1].z; // everything hangs from a rail under the header, clear of the clock and Skip
  if(p.y>rail){ return; }
  a=max(a,smoothstep(1.5*px,0.,abs(p.y-rail)-.0045));
  // the level two of them agree on
  float lv=smoothstep(.75*px,-.75*px,abs(p.y)-.0022)*step(-9.,p.x); a=max(a,lv*uFlat);
  for(int i=2;i>=0;i--){ int k=i==0?1:i==1?0:2; vec3 b=uBob[k]; // x, tip height, angle
    vec2 an=vec2(b.x,rail); float L=an.y-(b.y+(1.-uBobIn)*4.)+(k==1?uDrop:0.); float sn=sin(b.z),cs=cos(b.z);
    vec2 r=p-an; vec2 u=vec2(r.x*cs+r.y*sn, -(-r.x*sn+r.y*cs)); // u.y runs down the string
    float h=(u.y-(L-S))/S; bool old=k==2;
    if(h<-.02){ float s=smoothstep(.75*px,-.75*px,abs(u.x)-(old?.0032:.0045)); if(old) s*=step(.42,fract(u.y*13.)); a=max(a,s); }
    if(h>=-.034&&h<=1.){ const float K=.27; float y=u.y-(L-S); // the rings are real circles seen from a little below
      float hs=h; for(int k=0;k<7;k++){ float r0=prof(clamp(hs,0.,1.))*S; hs=mix(hs,(y+K*sqrt(max(0.,r0*r0-u.x*u.x)))/S,.8); } hs=clamp(hs,0.,1.);
      float R=prof(hs)*S; float Rs=max(R,prof(clamp(h,0.,1.))*S*step(0.,h)); float d=Rs-abs(u.x); if(d>-1.5*px){
      float nx=clamp(u.x/max(R,1e-4),-1.,1.), nz=sqrt(max(0.,1.-nx*nx)); float sl=(prof(min(hs+.005,1.))-prof(max(hs-.005,0.)))/.010; sl=clamp(sl,-2.4,2.4);
      vec3 n=normalize(vec3(nx,sl,nz)); float dif=clamp(dot(n,normalize(vec3(-.60,.30,.74))),0.,1.);
      float spec=pow(clamp(dot(n,normalize(vec3(-.42,.10,.92))),0.,1.),9.);
      float refl=smoothstep(.72,1.,nx)*.34; // light coming back off the ground, the way brass holds an edge
      float tone=clamp(1.04-dif*1.02-spec*.34-refl,0.02,1.); if(old) tone=tone*.42;
      float ph=hs*S*60.; float dph=max(gd(ph),60.*px*.7);
      float l=ln(ph,.05+.88*tone,min(dph,60.*px*2.4)); if(!old) l=max(l,ln((u.x*.8+u.y)*50.,clamp((tone-.74)*1.5,0.,.55),50.*1.28*px));
      float ed=smoothstep(1.6*px+.004,.004,abs(d)); float cov=clamp(d/px+.5,0.,1.);
      a=mix(a,max(l,ed),cov); bg=mix(bg,old?LILAC:mix(LILAC,PAPER,.90),cov);
    }}
  }
}

#endif
// 3. the river. depth is how much can move in one order, in log10 dollars
void plate(vec2 q,out vec3 bg,out vec3 ink,out float a);
float depth(vec2 p){ float y=p.y; float c=.34*sin(1.55*y+.5)+.13*sin(3.7*y+2.1); float w=.40+.13*sin(2.2*y+1.2);
  float pin=exp(-pow((y-.18)/.36,2.)); float C=6.15+.35*sin(2.9*y)-pin*(1.85+.35*sin(2.9*y)); w*=1.-.34*pin;
  float x=(p.x-c)/w; float D=C-1.55*pow(abs(x),1.55);
  D+=.20*sin(5.1*p.x+2.3*y+1.)*sin(4.3*y-1.7*p.x)*smoothstep(.35,1.2,abs(x)) + .10*sin(11.*p.x-6.*y)*sin(9.*y+3.)*smoothstep(.6,1.4,abs(x));
  D+=.9*exp(-pow(length(vec2((p.x-c-.95)*1.0,(y+1.15)*1.2))/.33,2.))-1.6*exp(-pow(length(vec2((p.x-c+.12)*1.5,(y-1.35)))/.20,2.));
  return D; }
float mid(float yy){ float y=yy; return .34*sin(1.55*y+.5)+.13*sin(3.7*y+2.1); }
void river(vec2 q,int v,out vec3 bg,out vec3 ink,out float a){
  vec2 p=loc(q,v); float px=1./uV[v].z/uDpr; float D=depth(p); float lev=uDraft-uTide; float g=length(vec2(dFdx(D),dFdy(D)))+1e-5;
  float wet=clamp((D-lev)/g+.5,0.,1.);
  bg=mix(INK,ACID,wet); ink=mix(ACID,INK,wet); if(uDark>.5) bg=mix(mix(INK,STONE,.0),ACID,wet);
  float ph=D*7.; float dd=g*7.; float mj=abs(fract(D*1.4-.0)-.5)*2.;
  float w=mix(.15,.16,wet); float l=ln(ph,w+.10*step(.0,.0),dd); a=l*mix(.62,.85,wet);
  // the shore: a run of tightening lines, the way a chart draws a bank
  float s=(D-lev); float sh=ln(s*26.,clamp(.62-s*1.9,0.,.62),g*26.)*step(0.,s); a=max(a,sh);
  // dry ground is hatched
  float hx=(p.x*.72+p.y)*46.; float dry=ln(hx,clamp(.10+(-s)*.10,.0,.34),46.*1.232*px)*(1.-wet); a=max(a*(wet+(1.-wet)*.55),dry*.75);
  // the route
  if(uRoute>0.){ float dx=abs(p.x-mid(p.y)); float sl=(mid(p.y+.01)-mid(p.y-.01))/.02; float dist=dx/sqrt(1.+sl*sl);
    float seg=step(.38,fract(p.y*7.-uTime*.9)); float r=smoothstep(.75*px,-.75*px,dist-.013)*seg*wet*uRoute; bg=mix(bg,PAPER,smoothstep(.75*px,-.75*px,dist-.022)*seg*wet*uRoute); a=max(a*(1.-smoothstep(.75*px,-.75*px,dist-.030)*wet*uRoute),r); }
  if(v==5){ vec3 ground=mix(PAPER,STONE,uDark); if(q.y>uChart.y||q.y<uChart.x){ plate(q,bg,ink,a); } }
  if(v==2&&(q.y>uChart.y||q.y<uChart.x)){ bg=ACID; ink=INK; a=0.; }
}

#if USE_BAR
// 4. one bar, five holdings
const float BH=.36, BT=.27, BZ=.36;
void bar(vec2 q,out vec3 bg,out vec3 ink,out float a){
  bg=mix(INK,vec3(.075,.085,.06),0.); ink=BONE; a=0.; vec2 p=loc(q,3); float px=1./uV[3].z/uDpr;
  float ya=.985, pi_=.60; float cy=cos(ya),sy=sin(ya),cx=cos(pi_),sx=sin(pi_);
  // camera basis in bar space: s along the bar, u up, w across
  vec3 R=vec3(cy,0.,-sy), U=vec3(sy*sx,cx,cy*sx), N=vec3(sy*cx,-sx,cy*cx); // N points away from the eye
  vec3 o=R*p.x+U*p.y-N*6.; float best=1e9; int hi=-1; vec3 hn=vec3(0.); vec3 hp=vec3(0.); float edge=1.;
  for(int i=0;i<5;i++){ float mv=float(2-i); float off=-(mv+(i<2?0.:0.))*uPull; // slab 2 never moves
    if(i==2) off=0.; else off=(i<2?-1.:1.)*(float(abs(2-i))*uPull);
    vec3 ro=o; ro.x-=off; float t0=-1e9,t1=1e9; vec3 n0=vec3(0.); float gap=.004;
    vec4 pl[6]; float k=(BH-BT)/(2.*BZ); float il=1./sqrt(1.+k*k);
    pl[0]=vec4(-1,0,0,-(uCut[i]+gap)); pl[1]=vec4(1,0,0,uCut[i+1]-gap); pl[2]=vec4(0,1,0,BZ); pl[3]=vec4(0,-1,0,BZ);
    pl[4]=vec4(0,k,1,(BH+BT)*.5)*il; pl[5]=vec4(0,k,-1,(BH+BT)*.5)*il;
    for(int j=0;j<6;j++){ float dn=dot(pl[j].xyz,N), ds=pl[j].w-dot(pl[j].xyz,ro); if(dn<0.){ float t=ds/dn; if(t>t0){t0=t;n0=pl[j].xyz;} } else if(dn>0.) t1=min(t1,ds/dn); else if(ds<0.) t1=-1e9; }
    if(t0<t1&&t0<best){ best=t0; hi=i; hn=n0; hp=ro+N*t0; float e=1e9; for(int j=0;j<6;j++){ if(dot(pl[j].xyz,hn)>.999) continue; float ds=pl[j].w-dot(pl[j].xyz,hp); float sn=length(cross(pl[j].xyz,hn)); e=min(e,ds/max(sn,.05)); } edge=e; }
  }
  if(hi>=0){ bool iron=hi==2; float tp=step(.9,hn.y), en=step(.9,abs(hn.x)), sd=1.-tp-en;
    vec3 fc=iron?mix(BONE,IRON,smoothstep(0.,.25,uPull)):BONE; fc=mix(ACID,fc,uCool); bg=fc; ink=INK;
    float ph; float w;
    if(tp>.5){ ph=(hi==0?hp.z:hi==1?hp.x*.7+hp.z*.7:hi==2?hp.x:hi==3?hp.x*.7-hp.z*.7:hp.z)*44.; w=.16; }
    else if(en>.5){ ph=(hi==0?hp.y:hi==1?hp.y*.8+hp.z*.6:hi==2?hp.z:hi==3?hp.y*.8-hp.z*.6:hp.y)*44.; w=.46+.22*(BZ-hp.y); }
    else { ph=(hi==0?hp.x:hi==1?hp.x*.8+hp.y*.6:hi==2?hp.y:hi==3?hp.x*.8-hp.y*.6:hp.x)*44.; w=.72+.16*(BZ-hp.y); }
    float l=ln(ph,w,gd(ph)); l*=mix(.0,1.,uCool);
    if(tp>.5){ float st=texture(tBar,vec2((hp.x+1.6)/3.2,.5-hp.z/(2.*BT))).r; float hal=texture(tBar,vec2((hp.x+1.6)/3.2,.5-hp.z/(2.*BT))).g; l=mix(l,st,max(hal,st)*uCool); }
    float ep=2.2*px; float ed=smoothstep(.006+ep,.006,edge); a=max(l,ed);
    if(en>.5||sd>.5) a=max(a,smoothstep(.004+ep,.004,edge));
  }
}

#endif
// 5. a spirit level in a brass bed, seen from a little above. The bubble finds the middle.
#if USE_PLATE
float cr(float x){ // the turned brass at each end, by distance from the middle
  float t=x-101.; if(t<0.||t>46.) return 0.; float r=41.; r+=3.6*exp(-pow((t-4.5)/4.2,4.)); r-=2.2*exp(-pow((t-12.)/2.2,4.)); r+=2.6*exp(-pow((t-33.5)/3.6,4.));
  if(t>38.) r=8.+34.*sqrt(max(0.,1.-pow((t-38.)/8.6,2.))); return r; }
float bx(vec2 p,vec2 c,vec2 h){ vec2 d=abs(p-c)-h; return max(d.x,d.y); }
#endif
void plate(vec2 q,out vec3 bg,out vec3 ink,out float a){
  bg=mix(PAPER,STONE,uDark); ink=mix(INK,BONE,uDark); a=0.;
#if USE_PLATE
  if(uFade<=0.) return; vec3 page=bg, brass=mix(PAPER,STONE,uDark), dk=ink; float dkm=uDark; float u1=1./uPod.z/uDpr; const vec3 L=normalize(vec3(-.42,.66,.62));
  vec2 w=vec2(q.x-uPod.x,uPod.y-q.y)/uPod.z; float cs=cos(uLevel.x),sn=sin(uLevel.x); vec2 p=vec2(w.x*cs+w.y*sn,-w.x*sn+w.y*cs);
  // the ground it stands on tips with it
  a=max(a,clamp((.62/uPod.z-abs(p.y+84.))/u1+.5,0.,1.));
  // the bed: a top seen from above, and a thick front
  float ys=clamp((p.y+56.)/36.,0.,1.); float dTop=max(abs(p.x)-(170.-9.*ys),max(-56.-p.y,p.y+20.)); float dF=bx(p,vec2(0.,-70.),vec2(170.,14.));
  float c=clamp(-dTop/u1+.5,0.,1.); if(c>0.){ float under=exp(-pow((p.y+44.)/15.,2.))*smoothstep(150.,132.,abs(p.x)); float sh=.13+.78*under; if(dkm>.5) sh=.62-.56*under; // the glass keeps the light off it
    float ph=(p.y*.97)/3.1; float l=ln(ph,sh,gd(ph)); float e=clamp((.55/uPod.z-abs(dTop))/u1+.5,0.,1.); bg=mix(bg,brass,c); a=mix(a,max(l,e),c); }
  c=clamp(-dF/u1+.5,0.,1.); if(c>0.){ float t=(p.y+84.)/28.; float bev=smoothstep(.86,.90,t); float cut=exp(-pow((t-.40)/.075,4.)); float sh=mix(.42+.46*(1.-t)-.22*smoothstep(-170.,40.,-p.x)*.8,.04,bev); sh=mix(sh,.93,cut*.9); float glow=exp(-pow((p.x+96.)/54.,2.)); sh=clamp(sh-.26*glow*(1.-cut),.04,.95); if(dkm>.5) sh=1.02-sh;
    float ph=p.y/2.75; float l=ln(ph,sh,gd(ph)); float ph2=(p.x+p.y*.45)/3.3; l=max(l,ln(ph2,clamp((sh-.62)*1.3,0.,.5)*(1.-dkm),gd(ph2))); float e=clamp((.62/uPod.z-abs(dF))/u1+.5,0.,1.); bg=mix(bg,brass,c); a=mix(a,max(l,e),c); }
  float X=abs(p.x), s1=sign(p.x);
  // the two saddles under the brass ends
  float dS=bx(vec2(X,p.y),vec2(122.,-46.),vec2(20.,14.)); c=clamp(-dS/u1+.5,0.,1.); if(c>0.){ float ph=p.x/2.9; float sh=dkm>.5?.16:.80; sh+=(dkm>.5?.5:-.5)*smoothstep(3.,0.,abs(X-103.5))*step(p.x*-1.,0.)*.0; float l=ln(ph,sh,gd(ph)); bg=mix(bg,brass,c); a=mix(a,max(l,clamp((.6/uPod.z-abs(dS))/u1+.5,0.,1.)),c); }
  // the glass, thick, and the liquid in it
  const float RG=36., RL=30.5, HX=108.; float dG=max(abs(p.y)-RG,X-HX); c=clamp(-dG/u1+.5,0.,1.);
  if(c>0.){ float yg=p.y/RG; float sg=.10+.5*smoothstep(.2,-1.,yg); if(dkm>.5) sg=.72-sg; float ph=p.y/2.05; bg=mix(bg,brass,c); a=mix(a,ln(ph,sg*.8,gd(ph)),c); ink=mix(ink,dk,c);
    float lc=clamp((RL-abs(p.y))/u1+.5,0.,1.); if(lc>0.){ float y=p.y/RL, z=sqrt(max(0.,1.-y*y)); float lit=clamp(dot(vec3(0.,y,z),L),0.,1.);
      float bxp=uLevel.y, v=uLevel.z; float hl=33.+min(abs(v)*.055,13.), hh=14.2-min(abs(v)*.012,2.6); vec2 b=vec2(p.x-bxp,p.y-(RL-3.4-hh)); float fl=b.y<0.?1.:.80; // flatter where it lies against the glass
      b/=vec2(hl*(1.-.10*sign(b.x)*clamp(v*.006,-1.,1.)),hh); float bb=pow(pow(abs(b.x),2.45)+pow(abs(b.y)*mix(1.,1.,fl),2.2),1./2.32);
      float sh=clamp(.99-lit*.95,.05,.95); sh-=.30*smoothstep(-.80,-1.,y); // light coming back up through the bottom
      sh-=.42*exp(-pow((p.x-bxp-7.)/(hl*.82),2.))*exp(-pow((y+.52)/.23,2.)); // the bubble gathers light and drops it on the far side
      sh+=.30*exp(-pow((X-HX+3.)/11.,2.)); sh+=.26*smoothstep(1.32,1.02,bb)*step(1.,bb);
      sh=clamp(sh,.05,.95); float wob=uLevel.z*.006*exp(-pow((p.x-bxp)/70.,2.)); float ph3=(p.y+z*3.2+wob*sin(p.x*.09))/2.55; float l=ln(ph3,sh,gd(ph3)); float ph4=(p.x*.62+p.y)/3.0; l=max(l,ln(ph4,clamp((sh-.72)*1.7,0.,.45),gd(ph4)));
      l*=1.-.96*smoothstep(1.7,1.1,abs(p.y-20.5))*step(X,HX-7.)*step(1.10,bb)*.0; vec3 lb=ACID; vec3 li=INK;
      // the bubble
      float db=(1.-bb)*hh; float bc=clamp(db/u1+.5,0.,1.); if(bc>0.){ float r=clamp(bb,0.,1.); float hz=sqrt(max(0.,1.-r*r)); vec3 n=normalize(vec3(b.x*r,b.y*r,hz+.12)); float low=clamp(-n.y*.9+n.x*.25,0.,1.); float sb=.05+.80*pow(low,1.7)*smoothstep(.30,1.,r)+.34*smoothstep(.84,1.,r); sb-=.5*exp(-pow((b.y+.52)/.13,2.))*exp(-pow((b.x-.18)/.42,2.)); sb=clamp(sb,.0,.92);
        float ph5=(p.y-hz*4.2)/2.35; float bl=ln(ph5,sb,gd(ph5)); float win=max(abs(b.x+.36)-.17,abs(b.y-.30+b.x*.10)-.20); bl*=1.-smoothstep(.02,0.,win); bl=max(bl,smoothstep(1.5*u1+.55,.55,abs(db-.4))); l=mix(l,bl,bc); lb=mix(lb,PAPER,bc); }
      // two lines round the glass, bowed because the glass is round
      float zz=sqrt(max(0.,1.-pow(p.y/RL,2.))); float m=abs(X-(46.+zz*2.6)); l=max(l,clamp(((1.05+.45*uLevel.w)/uPod.z-m)/u1+.5,0.,1.));
      bg=mix(bg,lb,lc*c); ink=mix(ink,li,step(.5,lc)*c); a=mix(a,l,lc*c); }
    a=max(a,c*clamp((.75/uPod.z-abs(abs(p.y)-RL))/u1+.5,0.,1.)); a=max(a,clamp((.62/uPod.z-abs(dG))/u1+.5,0.,1.)*step(X,HX)); 
    float gl=smoothstep(1.35,.75,abs(p.y-17.5))*step(X,96.)*step(1.,lc); if(gl>0.){ float bbx=abs(p.x-uLevel.y)/(36.+abs(uLevel.z)*.05); if(bbx>1.){ a*=1.-gl; bg=mix(bg,PAPER,gl); } } }
  // the turned ends
  { float yy=p.y, xs=X; for(int k=0;k<5;k++){ float r0=cr(clamp(xs,101.2,146.4)); xs=mix(xs,X-.10*sqrt(max(0.,r0*r0-yy*yy)),.8); } float r=cr(clamp(xs,101.2,146.4)), rs=max(r*step(101.,xs)*step(xs,147.),cr(X)); float d=rs-abs(yy); 
    c=clamp(d/u1+.5,0.,1.); if(c>0.&&rs>0.){ float ny=clamp(yy/max(r,1.),-1.,1.), nz=sqrt(max(0.,1.-ny*ny)); float sl=(cr(min(xs+.5,146.5))-cr(max(xs-.5,101.1))); sl=clamp(sl,-2.4,2.4); vec3 n=normalize(vec3(-sl*s1,ny,nz)); float dif=clamp(dot(n,L),0.,1.); float spec=pow(clamp(dot(n,normalize(vec3(-.30,.50,.80))),0.,1.),10.);
      float sh=clamp(1.05-dif*1.03-spec*.34-.30*smoothstep(-.70,-1.,ny),.03,.96); if(dkm>.5) sh=1.-sh; float ph=xs/2.35; float dp=min(max(gd(ph),u1/2.35),u1/2.35*3.); float l=ln(ph,sh,dp); float p2=(yy*.9+p.x*.5)/2.9; l=max(l,ln(p2,clamp((sh-.70)*1.5,0.,.5)*(1.-dkm),gd(p2)));
      float e=clamp((.75/uPod.z-abs(d))/u1+.5,0.,1.); bg=mix(bg,brass,c); ink=mix(ink,dk,step(.5,c)); a=mix(a,max(l,e),c); } }
  a*=uFade; bg=mix(page,bg,uFade);
#endif
}

#if USE_HAND
void S0(vec2 q,out vec3 bg,out vec3 ink,out float a){ hand(q,bg,ink,a); }
#endif
#if USE_BOBS
void S1(vec2 q,out vec3 bg,out vec3 ink,out float a){ bobs(q,bg,ink,a); }
#endif
void S2(vec2 q,out vec3 bg,out vec3 ink,out float a){ river(q,2,bg,ink,a); }
#if USE_BAR
void S3(vec2 q,out vec3 bg,out vec3 ink,out float a){ bar(q,bg,ink,a); }
#endif
void S4(vec2 q,out vec3 bg,out vec3 ink,out float a){ plate(q,bg,ink,a); }
void S5(vec2 q,out vec3 bg,out vec3 ink,out float a){ river(q,5,bg,ink,a); }
void main(){
  vec2 q=vec2(gl_FragCoord.x,uRes.y*uDpr-gl_FragCoord.y)/uDpr; vec3 b0,i0,b1,i1; float a0,a1; float px=1./uDpr;
#if MODE==0
  SA(q,b0,i0,a0); O=vec4(mix(b0,i0,a0),1.);
#else
  float m=0.; // 1 where the arriving scene shows
#if MODE==1
  vec2 z=q+vec2(0.,uT); SA(z,b0,i0,a0); m=smoothstep(-.5*px,.5*px,z.y-uRes.y); // the page is pulled up and off
#else
  SA(q,b0,i0,a0);
#endif
#if MODE==4
  vec2 y=q-vec2(0.,uRes.y-uT); SB(y,b1,i1,a1); m=smoothstep(-.5*px,.5*px,y.y); // a new sheet is pulled up over the picture
#else
  SB(q,b1,i1,a1);
#endif
#if MODE==2
  float r=length(q-uPt), an=atan(q.y-uPt.y,q.x-uPt.x), R=uT*(1.+.03*sin(an*5.+uT*.02)); m=smoothstep(R+.5*px,R-.5*px,r); // the lead touches water
  float w=0.; for(int k=1;k<4;k++){ float rr=R-float(k*k)*13.-6.; if(rr>0.) w=max(w,smoothstep(1.6+px,1.6,abs(r-rr))*(1.-smoothstep(300.,900.,R))); } a1=max(a1,w);
#elif MODE==3
  vec2 p=loc(q,3); vec2 d2=normalize(vec2(cos(.985),sin(.985)*sin(.60))); float t=clamp(dot(p,d2),-1.2,1.2); m=smoothstep(uT-.5*px,uT+.5*px,length(p-d2*t)*uV[3].z); // the river runs into the mould
#endif
  O=vec4(mix(mix(b0,i0,a0),mix(b1,i1,a1),m),1.);
#endif
}`;
