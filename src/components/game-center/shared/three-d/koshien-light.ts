/** Koshien-specific materials. Keep all variations in world or local
 * coordinates so the turf, aisle edges and lamps stay still in replays. */
export const koshienLight=`
vec3 stadiumField(vec2 p,float a,float b,float small,float noise) {
  vec2 r=vec2(p.x+p.y,p.y-p.x);
  float longGrain=texture(grain,r*vec2(.021,.041),-.51).r;
  float grit=texture(grain,p*vec2(.174,.267),-.57).g;
  float rake=texture(grain,r*vec2(.1,.28),-.55).g;
  float boot=length(vec2(abs(p.x)-.91,p.y+.21)*vec2(2.12,1.09));
  float plant=length(vec2(p.x,p.y-17.67)*vec2(2.04,.84));
  float wear=1.-smoothstep(.045,.74,min(boot,plant)+noise*.21);
  float rough=.57*(a-.54)+.59*(b-.61)+.78*(small-.49)+.37*(longGrain-.62)+.42*(rake-.54);
  vec3 dirt=vec3(.238,.192,.175)*(1.+1.42*rough+.77*(grit-.53)-wear*.196+noise*.14);
  if(kind==1)dirt*=1.07+.13*(18.09-p.y)*(.57-world.y*3.);
  // Continuous black infield. Grass wraps round the outside of the
  // diamond, with a narrow apron on each side of the foul lines.
  float dist=length(p-vec2(0.,17.75));
  float edge=dist-30.95;
  edge=max(edge,(abs(p.x)-p.y-6.2)*.707);
  edge=min(edge,length(p)-5.03);
  float wide=max(.028,.61*fwidth(edge));
  float outfield=smoothstep(-wide,wide,edge+.045*(rake-.54));
  float fan=sin(.504*p.x/(.907+.0037*p.y)+1.571);
  float cut=smoothstep(-.17,.17,fan);
  float grainy=.093*(longGrain-.62)+.21*(grit-.53)+.174*(rake-.54);
  vec3 turf=mix(vec3(.324,.508,.221),vec3(.409,.591,.253),cut);
  turf+=grainy+.047*noise+.044*sin(p.y*.2)*smoothstep(60.,110.,p.y);
  if(kind==7){
    float line=1.-smoothstep(.022,.036+fwidth(uv.y)*.63,uv.y);
    turf=mix(vec3(.428,.539,.267)+grainy+.06*noise,vec3(.995,.98,.911),line);
    turf*=.75+.25*smoothstep(.0,.28,1.-uv.y);
  }
  vec3 ground=mix(dirt,turf,outfield);
  // Afternoon sun. The cast shade of the third-base grandstand stays
  // mostly in foul territory, leaving the plate and mound lit.
  float shade=max(-p.x-p.y-9.8,-p.y-10.3);
  ground*=mix(vec3(1.),vec3(.58,.64,.72),smoothstep(-.26,.33,shade));
  return mix(ground,vec3(.65,.74,.77),.082*smoothstep(16.,142.,length(world-eye)));
}

vec3 bleachers() {
  vec2 seat=vec2(uv.x*36.,uv.y*16.);
  float stepY=fract(seat.y);
  float fade=1.-smoothstep(.21,.66,fwidth(seat.y));
  float seatRow=1.-.32*fade*(1.-smoothstep(.0,.24,stepY));
  vec3 crowd=vec3(.096,.281,.237)*seatRow;
  if(textureSize(backstop,0).x>1) {
    crowd=texture(backstop,uv,-.23).rgb;
    crowd*=.94+.16*seatRow;
  }
  // Keep wide radial stairways, terrace fronts and concrete service
  // tunnels legible even when the upper bowl is just a few pixels tall.
  float at=abs(fract(uv.x*1.23+.5)-.5);
  float aa=clamp(fwidth(uv.x)*.66,.002,.056);
  float stairs=1.-smoothstep(.041-aa,.041+aa,at);
  float edge=1.-smoothstep(.005,.009+aa,abs(at-.042));
  float stepLight=.85+.15*fade*step(.25,stepY);
  vec3 tread=vec3(.706,.735,.702)*stepLight*(1.-.71*edge);
  vec3 seats=mix(crowd*paint,tread,stairs);
  seats*=.82+.18*smoothstep(.0,.08,uv.y);
  return seats;
}

vec3 structure(){
  vec3 c=paint;
  if(kind==2)c=bleachers();
  if(kind==3)c=texture(scoreboard,uv).rgb;
  if(kind==5 || kind==12){
    c=texture(fascia,uv).rgb;
    if(kind==5)c*=.71+.29*smoothstep(0.,1.52,world.y);
  }
  if(kind==8){
    float seam=abs(fract(world.x/1.68+.5)-.5);
    c=vec3(.044,.194,.165)*(.64+.36*smoothstep(.008,.035,seam));
    c*=.78+.26*smoothstep(.12,1.59,world.y)+.125*texture(grain,world.xy*.58).g;
  }
  if(kind==9) {
    vec2 f=fract(uv);
    float edge=step(.465,max(abs(f.x-.5),abs(f.y-.5)));
    c=mix(paint*vec3(.75,.86,1.)*(.77+.38*f.y),vec3(.754,.78,.75),edge);
  }
  if(kind==13){
    float rib=cos(uv.x*6.283185*13.);
    c*=.944+.056*rib*(1.-smoothstep(.18,.66,fwidth(uv.x)*13.));
    c*=.81+.19*smoothstep(.0,.034,min(uv.x,1.-uv.x));
  }
  if(kind==14){
    vec2 f=fract(uv)-.5;
    float lamp=1.-smoothstep(.324,.447,length(f));
    c=mix(vec3(.24,.32,.364),vec3(.92,.937,.914)-.244*f.y,lamp);
    c=mix(c,vec3(.65,.69,.72),smoothstep(.27,1.,fwidth(uv.x)));
  }
  if(kind==23)c*=.56+.36*smoothstep(0.,.36,fract(uv.x*4.));
  if(kind==24 && world.y>1.) {
    vec2 p=world.xz;
    float lane=1.-smoothstep(.07,.1+fwidth(p.y),abs(uv.y-.5)*8.);
    float dash=step(.39,fract(p.x*.142))*lane*step(9.,world.y);
    c=vec3(.33,.36,.37)+vec3(.49*min(dash,1.));
  }
  if(kind==24 && world.y<=1.){
    // Roads and paved blocks continue out past the physical city model.
    vec2 p=world.xz;
    vec2 f=abs(fract(p/vec2(20.,21.)+.5)-.5);
    vec2 block=abs(fract((p+vec2(9.5,10.))/vec2(60.,63.)+.5)-.5);
    float occupied=1.-smoothstep(.378,.41,max(f.x,f.y));
    float road=smoothstep(.422,.442,max(block.x,block.y));
    float tone=texture(grain,p*.037).r;
    float cell=fract(sin(dot(floor((p+vec2(10.,10.5))/vec2(20.,21.)),vec2(1.48,33.13)))*6142.);
    vec3 paving=mix(vec3(.395,.419,.426),vec3(.298,.311,.33),road);
    vec3 lot=cell>.81?vec3(.234,.379,.17):vec3(.415,.407,.39)+.27*cell;
    c=mix(paving,lot,occupied);
    c*=.66+tone*.58;
    c*=.69+.31*smoothstep(1.5,5.,abs(p.y+74.)-6.);
    float edge=length((p-vec2(0.,50.))*vec2(1.,.9));
    c=mix(vec3(.36,.399,.368),c,smoothstep(96.,109.,edge));
  }
  if(kind==25){
    vec2 f=abs(fract(uv)-.5);
    float window=(1.-step(.334,f.x))*(1.-step(.226,f.y));
    c=mix(paint,vec3(.184,.25,.286),window)*(.89+.11*step(.15,f.y));
  }
  if(kind==26)c=vec3(.126,.29,.165)*(.71+texture(grain,world.xz*.17+world.y*.116).r*.5);
  if(kind==27){
    vec2 lines=abs(fract(uv*vec2(5.,9.))-.5);
    float seam=step(.473,max(lines.x,lines.y));
    c=mix(vec3(.171,.229,.295),vec3(.486,.543,.598),seam);
  }
  float haze=smoothstep(30.,227.,length(world-eye))*(kind==25?.41:.178);
  return mix(c,vec3(.701,.82,.952),haze);
}
`;
