import { rivalNumber } from '../uniform-preference';

// Material IDs mirror Surface.Material. Garment ink uses premultiplied
// alpha so that the thread colour survives trilinear filtering.
export const kitShader=`
vec3 applique(vec3 clothColor,vec4 thread) {
  return clothColor*(1.-thread.a)+thread.rgb;
}
vec4 badge(vec2 local,vec2 tile,float level) {
  if(any(greaterThan(abs(local-.5),vec2(.49))))return vec4(0.);
  vec2 st=(tile+local)*256./vec2(textureSize(insignia,0));
  return textureLod(insignia,st,clamp(level,0.,4.));
}
float stroke(float offset,float halfWidth,float px) {
  return (1.-smoothstep(max(0.,halfWidth-px*.5),halfWidth+px*.5,abs(offset)))
    *min(1.,2.*halfWidth/max(.0001,px));
}
float band(float t,float a,float b,float px){
  return smoothstep(a-px,a+px,t)-smoothstep(b-px,b+px,t);
}
vec3 pinstripe(vec3 shirt,float repeats,float dx) {
  float edge=abs(fract(uv.x*repeats)-.5);
  float px=clamp(dx*repeats,.001,1.);
  float fade=1.-smoothstep(.45,.97,px);
  float coverage=mix(.061,stroke(edge,.031,px),fade);
  return mix(shirt,vec3(.127,.194,.31),coverage*.69);
}
float knit(vec2 thread,float ppm) {
  float gain=smoothstep(580.,1950.,ppm);
  vec2 grid=thread*6.283185;
  return 1.+gain*(.036*sin(grid.x+sin(grid.y))+.025*cos(grid.y*2.-grid.x));
}

void headwear(inout vec3 base,inout float gloss,float ppm) {
  bool helmet=kind==13;
  float px=1./ppm;
  float a=6.283185*(uv.x-2.);
  float y=uv.y;
  float span=helmet?.108:.098;
  float x=a*span;
  if(!helmet) {
    // Six sewn meridians and a row of covered eyelets.
    float panel=fract(a*.95492966+.5)-.5;
    float seam=abs(panel)*span;
    base*=1.-.37*stroke(seam,.0011,px)+.24*stroke(seam-.0021,.0007,px);
    base*=1.-.29*stroke(y-.034,.001,px);
    float r=length(vec2((.5-abs(panel))*.081,(y-.12)*1.28));
    base*=1.-.78*stroke(r,.0026,px)+.51*stroke(r-.0034,.00097,px);
    float knitFade=smoothstep(680.,1900.,ppm)*(1.-smoothstep(.114,.151,y));
    vec2 grid=vec2(x*321.,y*301.);
    vec2 hole=fract(grid+vec2( .5*mod(floor(grid.y),2.),0.))-.5;
    float mesh=1.-smoothstep(.12,.305,length(hole*vec2(1.5,.81)));
    base*=1.+knitFade*(.11*sin(grid.x*6.283185)-.31*mesh);
  } else {
    // Paired recessed mesh vents on the crown of the helmet.
    float bearing=abs(mod(a+3.14159,6.283185)-3.14159);
    float d=length(vec2((bearing-.51)*.062,(y-.134)*2.05));
    float rear=length(vec2((bearing-2.46)*.075,(y-.121)*1.52));
    d=min(d,rear);
    float hole=stroke(d,.009,px);
    float rim=stroke(d-.0098,.001,px);
    float grid=.018*(1.+sin(4012.*x)*cos(7631.*y))*smoothstep(1190.,3200.,ppm);
    base=mix(base,vec3(.027,.035,.041)+grid,hole);
    base+=vec3(.15,.17,.21)*rim*max(.08,clamp((.134-y)*273.,0.,1.));
    gloss*=1.-.94*hole;
  }
  bool school=helmet||stripe;
  float tile=school?(helmet?1.:0.):(redKit?2.:3.);
  vec2 local=vec2(.5-x/(helmet?.096:.086),.5+((helmet?.081:.08)-y)/(helmet?.084:.078));
  vec2 patchId=rival>0?vec2(float(rival-1),2.):vec2(tile,0.);
  vec4 threadColor=badge(local,patchId,log2(2750./ppm));
  base=applique(base,threadColor);
  gloss=mix(gloss,.068,threadColor.a);
}

void dress(inout vec3 base,inout float gloss,float ppm,vec2 w) {
  float px=1./ppm;
  if(kind==0) {
    if(stripe)base=pinstripe(base,34.,w.x);
    float level=log2(float(textureSize(ink,0).x)*.85/ppm);
    base=applique(base,textureLod(ink,uv,level));
    base*=knit(uv*vec2(486.,217.),ppm);
    // Bind the V insert to the same wrinkled surface as the placket.
    float neck=1.-smoothstep(.004,.089,abs(uv.x-.25));
    float edge=.034+.092*neck;
    vec3 rib=redKit?vec3(.516,.081,.172):vec3(.112,.153,.265);
    float aa=min(.018,w.y*.55);
    rib=mix(rib,redKit?vec3(.723,.094,.18):rib*.82,band(uv.y,edge-.019,edge,aa+.0001));
    base*=1.-.13*stroke(uv.y-edge-.003,.002,aa+.0001);
    base=mix(base,rib,1.-smoothstep(edge-aa-.0001,edge+aa+.0001,uv.y));
  }
  if(kind==1 && stripe)base=pinstripe(base,17.,w.x);
  bool ichiko=rival==${rivalNumber('ichiko')};
  if(kind==32) {
    if(stripe)base=pinstripe(base,15.,w.x);
    float y=uv.y;
    if(ichiko) {
      base=mix(base,vec3(.09,.12,.22),band(y,.128,.135,px*.55));
      base=mix(base,vec3(.68,.118,.13),band(y,.135,.1375,px*.55));
    } else if(!stripe && rival==0) {
      float hem=band(y,.117,.13,px*.62);
      base=mix(base,redKit?vec3(.705,.087,.17):vec3(.067,.145,.264),hem);
      if(!redKit)base=mix(base,vec3(.91,.72,.29),band(y,.14,.144,px*.62));
    }
    base*=1.-.093*stroke(y-.14,.0012,px)+.052*stroke(y-.143,.0009,px);
    if(sleeve.z>.034 && rival>0) {
      vec2 local=vec2(.5+sleeve.y/.116,.5+(.22-y)/.123);
      vec2 patchId=vec2(float(rival-1),sleeve.x<0.?3.:4.);
      base=applique(base,badge(local,patchId,log2(2120./ppm)));
    }
    if(sleeve.z>.034 && (stripe || (redKit && sleeve.x<0.))) {
      vec2 local=vec2(.5+sleeve.y/.115,.5+(.208-y)/.132);
      float tile=sleeve.x<0.?(redKit?1.:0.):2.;
      base=applique(base,badge(local,vec2(tile,1.),log2(1990./ppm)));
    }
    base*=knit(uv*vec2(214.,408.),ppm);
  }
  if(kind==18 && !stripe && !redKit) {
    if(rival==${rivalNumber('maruta')}) {
      // Three fine bands with a gold edge, above a white ankle.
      float y=uv.y;
      base=mix(base,vec3(.93,.94,.96),1.-smoothstep(.076-px*.5,.076+px*.5,y));
      base=mix(base,vec3(.94,.71,.29),band(y,.1,.108,px*.5));
      for(int i=0;i<3;i++){
        float t=y-float(i)*.019;
        base=mix(base,vec3(.79,.121,.208),band(t,.108,.121,px*.53));
        if(i<2)base=mix(base,vec3(.94,.87,.8),band(t,.121,.127,px*.53));
      }
    } else if(rival==${rivalNumber('komaru')}) {
      base=mix(base,vec3(.52,.073,.161),1.-smoothstep(.098-px*.5,.098+px*.5,uv.y));
    } else if(ichiko) {
      // Pale band, exposed navy, vermilion and green above a white ankle.
      float y=uv.y;
      base=mix(base,vec3(.94,.95,.98),1.-smoothstep(.073-px*.5,.073+px*.5,y));
      base=mix(base,vec3(.045,.58,.41),band(y,.073,.094,px*.5));
      base=mix(base,vec3(.93,.18,.14),band(y,.094,.115,px*.5));
      base=mix(base,vec3(.88,.9,.93),band(y,.134,.156,px*.5));
    } else if(rival==0) {
      base=mix(base,vec3(.96),band(uv.y,.259,.269,px*.5));
      base=mix(base,vec3(.91,.72,.29),band(uv.y,.277,.287,px*.5));
    }
  }
  if((kind==13||kind==30) && uv.x>1.2)headwear(base,gloss,ppm);
  if(kind==2 && uv.y>=2.) {
    if(ichiko)base=mix(base,vec3(.91,.216,.145),band(uv.y,2.994,3.031,px*3.));
    float thread=abs(fract(uv.y*29.)-.5);
    base*=1.+.13*stroke(thread,.087,px*193.)*smoothstep(390.,1150.,ppm);
  }
}
`;
