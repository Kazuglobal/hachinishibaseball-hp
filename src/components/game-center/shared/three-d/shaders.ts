import { daylight } from './daylight';
import { kitShader } from './kit-shader';

const projection=`
uniform mat4 lens;
uniform vec3 lightDir;
uniform vec3 eye;
uniform vec2 homeShadow;
vec3 shadeCoord(vec3 world, float group) {
  vec2 center=mix(homeShadow,vec2(.54,17.11),group);
  vec2 plane=world.xz-lightDir.xz*(world.y/lightDir.y);
  return vec3((plane-center)/4.72+.5,.88-world.y*.31);
}`;

const lighting=`
uniform highp sampler2DShadow shades;
uniform bool lit;
uniform bool night;
uniform vec2 size;
uniform float focal;
float visibility(vec3 world,float bias) {
  if(!lit) return 1.;
  float group=homeShadow.y>40.?0.:step(10.,world.z);
  vec3 p=shadeCoord(world,group);
  if(any(lessThan(p,vec3(.003))) || any(greaterThan(p,vec3(.997)))) return 1.;
  p.x=(p.x+group)*.5;
  p.z-=bias;
  vec2 d=vec2(.001,.002);
  return .25*(texture(shades,p+vec3(.83*d.x,.13*d.y,0.))+
    texture(shades,p+vec3(-.93*d.x,-.32*d.y,0.))+
    texture(shades,p+vec3(.06*d.x,-.91*d.y,0.))+
    texture(shades,p+vec3(-.25*d.x,.78*d.y,0.)));
}
vec3 finish(vec3 albedo) {
  vec2 uv=gl_FragCoord.xy/size-.5;
  float vignette=1.-.37*dot(uv,uv);
  return clamp(albedo*vignette,vec3(0.),vec3(1.));
}`;

export const skinVS=`#version 300 es
precision highp float;
layout(location=0) in vec4 positions;
layout(location=1) in vec4 normalWeight;
layout(location=2) in vec4 bones;
layout(location=3) in vec2 tex;
uniform mat4 pose[21];
uniform vec4 dye[34];
uniform bool stripe;
uniform float shadow;
out vec3 world;
out vec3 normal;
out vec2 uv;
out vec4 cloth;
out vec3 sleeve;
flat out int kind;
${projection}
void main() {
  mat4 a=pose[int(bones.x)];
  mat4 b=pose[int(bones.y)];
  kind=int(bones.z);
  sleeve=vec3(0.);
  if(kind==32) {
    // Parallel-transport the shoulder seam down the upper arm. Bending the
    // elbow must not spin the sleeve print or mirror it on a southpaw.
    mat4 chest=pose[1];
    vec3 up=normalize(a[1].xyz);
    vec3 arc=up+chest[1].xyz;
    vec3 x=normalize(chest[0].xyz-arc*dot(chest[0].xyz,up)/max(.001,1.+dot(up,chest[1].xyz)));
    a[0].xyz=x;
    a[2].xyz=cross(x,up);
    b=a;
    float side=sign(dot(chest[0].xyz,a[3].xyz+a[1].xyz-chest[3].xyz));
    sleeve=vec3(side,positions.z*side,positions.x*side);
  }
  float weight=normalWeight.w;
  vec3 p=positions.xyz;
  // Low navy crew neck, taller burgundy base layer.
  if(kind==33 && stripe) p.y=.032+(p.y-.032)*.68;
  vec3 q=vec3(p.x,positions.w,p.z);
  world=mix((a*vec4(p,1.)).xyz,(b*vec4(q,1.)).xyz,weight);
  if(shadow>=0.) {
    gl_Position=vec4(shadeCoord(world,shadow)*2.-1.,1.);
  } else {
    vec3 n=normalWeight.xyz;
    vec3 na=a[0].xyz*n.x+normalize(a[1].xyz)*n.y+a[2].xyz*n.z;
    vec3 nb=b[0].xyz*n.x+normalize(b[1].xyz)*n.y+b[2].xyz*n.z;
    // Only the limbs have their length encoded in Y. The baseball's
    // transform scales all three axes by the same radius.
    normal=kind==19 ? mat3(a)*n : mix(na,nb,weight);
    cloth=dye[kind];
    cloth.rgb*=bones.w;
    uv=tex;
    gl_Position=lens*vec4(world,1.);
  }
}`;

// Sub-frame exposure in 3D. Depth testing keeps the soft trailing edge
// behind the current bat, body and ball. A still point contributes nothing.
export const shutterVS=`#version 300 es
precision highp float;
layout(location=0) in vec4 positions;
layout(location=1) in vec4 normalWeight;
layout(location=2) in vec4 bones;
uniform mat4 lens;
uniform mat4 pose[21];
uniform mat4 before[21];
uniform vec4 dye[34];
uniform vec3 lightDir;
out vec4 sampleColor;
void main() {
  int index=int(bones.x);
  mat4 m=pose[index];
  vec4 p=vec4(positions.xyz,1.);
  vec4 now=lens*m*p;
  vec4 past=lens*before[index]*p;
  float t=(float(gl_InstanceID)+.5)/12.;
  gl_Position=mix(now,past,t);
  vec3 normal=normalize(mat3(m)*normalWeight.xyz);
  float light=.625+.421*max(0.,dot(lightDir,normal));
  float delta=length(now.xy/now.w-past.xy/past.w);
  float alpha=.041*(1.-t*t)*smoothstep(.009,.081,delta);
  sampleColor=vec4(light*dye[int(bones.z)].rgb,alpha);
}`;

export const shutterFS=`#version 300 es
precision highp float;
in vec4 sampleColor;
out vec4 color;
void main() {color=sampleColor;}`;

export const solidFS=`#version 300 es
precision highp float;
void main() {}
`;

export const skinFS=`#version 300 es
precision highp float;
in vec3 world;
in vec3 normal;
in vec2 uv;
in vec4 cloth;
in vec3 sleeve;
flat in int kind;
uniform sampler2D ink;
uniform sampler2D complexion;
uniform vec3 eyes;
uniform bool stripe;
uniform bool redKit;
uniform sampler2D insignia;
out vec4 color;
${projection}
${lighting}
${kitShader}
void main() {
  vec3 n=normalize(normal);
  vec3 v=normalize(eye-world);
  vec3 base=cloth.rgb;
  float gloss=cloth.a;
  float ppm=max(.01,focal*gl_FragCoord.w);
  vec2 pixelWidth=fwidth(uv);
  dress(base,gloss,ppm,pixelWidth);
  bool face=kind==5 && uv.x>1.5;
  if(face) {
    float level=log2(2695./(focal*gl_FragCoord.w));
    vec2 st=uv-vec2(2.,0.);
    vec2 local=vec2(abs(st.x-.5)-.179,st.y-.491);
    float socket=(1.-smoothstep(.039,.093,abs(local.x)))*(1.-smoothstep(.021,.046,abs(local.y)));
    st-=clamp(eyes.xy,vec2(-.021,-.008),vec2(.021,.008))*socket;
    st.y+=eyes.z*socket*clamp((local.y+.004)*6.,-.041,.044);
    vec4 feature=textureLod(complexion,st,level);
    base=mix(base,feature.rgb,feature.a);
  }
  if(kind==15) {
    float grain=sin(uv.x*89.+sin(17.*uv.y+uv.x*7.));
    base*=1.+(.043*grain+.021*sin(uv.x*156.+grain*2.))*smoothstep(178.,660.,focal*gl_FragCoord.w);
  }
  if(kind==19) {
    float x=uv.x*6.283185;
    float seam=abs(uv.y-.5-.265*sin(2.*x));
    float detail=1.-smoothstep(.003,.017,fwidth(uv.x));
    float thread=smoothstep(.15,.57,sin(48.*x+.69));
    float radius=mix(.027,.017+.022*thread,detail);
    float feather=max(.005,.53*fwidth(seam));
    float coverage=1.-smoothstep(radius-feather,radius+feather,seam);
    base=mix(base,vec3(.82,.07,.085),coverage*min(1.,.044/feather));
  }
  float facing=dot(n,lightDir);
  float key=max(0.,facing);
  float exposure=visibility(world,.0016+.0036*(1.-key));
  vec3 sky=mix(vec3(.47,.444,.43),vec3(.706,.761,.848),n.y*.5+.5);
  vec3 ambient=night?sky*vec3(.915,.959,1.01):sky;
  vec3 mainLight=night?vec3(.491,.476,.439):vec3(.489,.423,.321);
  vec3 other=normalize(vec3(.56,.68,.62));
  float secondary=max(0.,dot(n,other));
  float fresnel=pow(clamp(1.-dot(n,v),0.,1.),3.);
  float edge=secondary*fresnel;
  vec3 surface=base*(ambient+mainLight*key*exposure+secondary*vec3(.145,.148,.169));
  float hardness=kind==13||kind==12?82.:26.;
  float hot=pow(max(0.,dot(n,normalize(lightDir+v))),hardness);
  float fill=pow(max(0.,dot(n,normalize(other+v))),hardness*.61);
  float spec=gloss*(hot*exposure+.64*fill+.24*fresnel);
  surface+=vec3(1.,.977,.94)*spec*1.17+vec3(.282,.353,.462)*edge;
  if(kind==0||kind==1||kind==22||kind==31||kind==32) {
    if(!night && kind!=31)surface+=base*vec3(.065,.074,.094)*(1.-key*.45);
    // Keep the white fabric from clipping to a flat panel under the lights.
    vec3 excess=max(vec3(0.),surface-.823);
    surface=surface-excess+.201*(1.-exp(-excess*4.98));
  }
  if(kind==5) {
    surface+=vec3(.077,.033,.012)*max(0.,.66-abs(facing));
    if(face)surface+=base*vec3(.137,.099,.077)*(1.-.79*key);
  }
  if(kind==13||kind==12) {
    vec3 ray=reflect(-v,n);
    float strip=smoothstep(.0,.73,ray.y)*.082;
    float lights=pow(max(0.,1.-abs(ray.y-.437)),43.)*smoothstep(.33,.43,abs(ray.x));
    if(!night && kind==13) {
      float gradient=smoothstep(-.035,.48,ray.y);
      float rim=.54+.78*fresnel;
      vec3 reflection=mix(vec3(.053,.046,.035),vec3(.196,.251,.327),gradient);
      float shine=pow(max(0.,dot(ray,lightDir)),180.);
      float skyLine=.046+.018*sin(23.*ray.x)+.009*sin(61.*ray.z);
      reflection+=vec3(.158,.17,.189)*exp(-abs(ray.y-skyLine)*17.)*smoothstep(-.01,.035,ray.y-skyLine);
      float paleSky=smoothstep(.32,.73,ray.y);
      reflection+=vec3(.146,.15,.153)*paleSky;
      // Long strips of cool daylight reflect off the crown and visor.
      float haze=exp(-abs(ray.y-.47-.09*ray.x)*24.);
      reflection+=vec3(.185,.193,.21)*haze*(.33+.67*abs(ray.z));
      surface+=gloss*(rim*reflection+vec3(.89,.90,.93)*shine);
    } else surface+=vec3(.77,.87,1.)*(strip+.23*lights)*min(1.,gloss*3.);
  }
  if(kind==19)surface=base*(.79+.27*key+.09*max(0.,n.y));
  color=vec4(finish(surface),1.);
}`;

// Software rasterizers can reuse the park while the plate camera is
// stationary. Composite it and the current stud shadows as small quads.
export const plateVS=`#version 300 es
precision highp float;
uniform vec4 bounds;
out vec2 pos;
void main() {
  pos=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.-1.;
  gl_Position=vec4(bounds.xy+pos*bounds.zw,0.,1.);
}`;

export const plateFS=`#version 300 es
precision highp float;
uniform sampler2D park;
uniform float shade;
in vec2 pos;
out vec4 color;
void main() {
  float falloff=max(0.,1.-dot(pos,pos));
  color=shade<0.?texture(park,pos*.5+.5):vec4(.026,.036,.081,shade*falloff*falloff);
}`;

export const parkVS=`#version 300 es
precision highp float;
layout(location=0) in vec4 worldType;
layout(location=1) in vec3 tint;
layout(location=2) in vec2 tex;
out vec3 world;
out vec3 paint;
out vec2 uv;
flat out int kind;
${projection}
void main() {
  world=worldType.xyz;kind=int(worldType.w);paint=tint;uv=tex;
  gl_Position=lens*vec4(world,1.);
}`;

export const parkFS=`#version 300 es
precision highp float;
in vec3 world;
in vec3 paint;
in vec2 uv;
flat in int kind;
uniform sampler2D grain;
uniform sampler2D skyline;
uniform sampler2D town;
uniform sampler2D backstop;
uniform sampler2D scoreboard;
uniform sampler2D fascia;
uniform int viewMode;
uniform vec4 studs[8];
uniform int footCount;
out vec4 color;
${projection}
${lighting}
${daylight}

float contactShadow(vec2 p) {
  float k=0.;
  for(int i=0;i<8;i++){
    if(i>=footCount) break;
    vec2 delta=p-studs[i].xy;
    float d=dot(delta,delta);
    float f=studs[i].w;
    k+=studs[i].z*max(0.,1.-d*mix(9.,1.65,f))/(1.+d*mix(48.,6.,f));
  }
  return 1.-.59*min(1.,k);
}

void main() {
  vec3 outColor=paint;
  vec2 px=fract(gl_FragCoord.xy*vec2(.06711056,.00583715));
  float textureGrain=fract(52.982*fract(px.x+px.y))-.5;
  float ppm=max(.001,gl_FragCoord.w*focal);
  if(viewMode==2 && kind==4 && world.z>43.) discard;
  if(kind>=15) {
    vec4 item=campus(ppm);
    color=vec4(finish(item.rgb),item.a);
    return;
  }
  if(kind==10) {
    vec3 ray=normalize(world-eye);
    if(!night) {
      color=vec4(finish(noon(ray)),1.);
      return;
    }
    float zenith=smoothstep(.015,.54,ray.y);
    vec3 horizon=night?vec3(.021,.127,.393):vec3(.491,.715,.963);
    vec3 sky=night?vec3(.009,.052,.173):vec3(.203,.459,.836);
    outColor=mix(horizon,sky,zenith);
    float flood=pow(max(0.,dot(ray,normalize(vec3(sign(ray.x)*.17,.082,.98)))),223.);
    outColor+=night?vec3(.072,.102,.141)*flood:vec3(.054,.066,.065)*flood;
    if(night && viewMode!=1) {
      vec3 bank=normalize(vec3(sign(ray.x)*68.15,10.61,49.1)-eye);
      vec3 rear=normalize(vec3(sign(ray.x)*13.82,12.22,-15.12)-eye);
      float alignment=max(0.,max(dot(bank,ray),dot(rear,ray)));
      outColor+=vec3(.144,.223,.337)*pow(alignment,415.);
    }
  } else if(kind==13||kind==14) {
    if(!night || viewMode==1)discard;
    if(kind==14) {
      vec2 grid=uv*vec2(12.,4.);
      vec2 point=fract(grid)-.5;
      float r=length(point);
      float lamp=1.-smoothstep(.17,.401,r);
      float power=.5+.5*sin(dot(floor(grid),vec2(7.27,22.37)));
      float halo=exp(-4.7*r*r)*(.757+.367*power);
      vec3 glow=vec3(.319,.416,.563)+vec3(.756,.884,.992)*lamp+vec3(.39,.529,.637)*halo;
      outColor=mix(vec3(.869,.928,1.06),glow,smoothstep(4.,22.,ppm));
    }
  } else if(kind==2||kind==8||kind==9||kind==11) {
    bool away=kind==2||kind==11;
    // A camera outside the fence can see over its near wall.
    if((kind==9&&!night) || (viewMode==1&&!away) || (viewMode==2&&away))discard;
    vec2 coords=uv;
    if(!away && !night)coords.y*=.53;
    if(away && !night)coords.y*=1.172;
    if(away && night) {
      // Fit the two floodlight banks above the scoreboard in the plate
      // camera, retaining a common world-space horizon for the side views.
      coords.x=(coords.x-.5)*1.84+.5;
      coords.y-=max(0.,.629-coords.y)*.505;
    }
    float wing=abs(coords.x-.5)-.5;
    if(away && wing>0.) {
      float travel=wing;
      float span=night ? .072 : .348;
      float turn=span-abs(mod(travel,span*2.)-span);
      coords.x=coords.x<0.?turn:1.-turn;
    }
    // Derivatives in non-uniform branches leave coloured seams at shared
    // triangle edges on some mobile/ANGLE drivers. Use the optical scale.
    float distant=log2((night?51.:33.)/ppm);
    float close=log2((night?139.:83.)/ppm);
    outColor=away?textureLod(skyline,coords,distant).rgb:textureLod(backstop,coords,close).rgb;
    if(away && night && wing>0.) {
      if(world.y<5.97) {
        vec2 fans=vec2(uv.x*4.28,.075+.211*(5.97-world.y));
        vec3 seats=textureLod(backstop,fans,log2(121./ppm)).rgb*1.39;
        float fade=smoothstep(0.,.069,wing)*(1.-smoothstep(5.26,5.97,world.y));
        outColor=mix(outColor,seats,fade);
      } else {
        outColor=mix(outColor,vec3(.012,.119,.388),smoothstep(.02,.23,wing)*smoothstep(7.5,10.55,world.y));
      }
    }
    vec3 air=night?vec3(.018,.108,.365):vec3(.505,.746,1.);
    if(away)outColor=mix(outColor,air,smoothstep(13.17,13.919,world.y));
    if(!away && !night)outColor=mix(outColor,air,smoothstep(.0,.114,.114-uv.y));
    outColor=outColor*paint*(night ? .954 : .967)+vec3(.011,.018,.029);
  } else if(kind==3||kind==12) {
    if(!night || viewMode==2) discard;
    if(kind==3)outColor=textureLod(scoreboard,uv,log2(31./ppm)).rgb;
    else if(uv.x>=0.)outColor=textureLod(fascia,uv,log2(34./ppm)).rgb;
  } else if(kind==5) {
    if(viewMode==2) discard;
    float shade=.843+.202*uv.y-.18*(1.-smoothstep(0.,.025,uv.x));
    outColor=vec3(.036,.236,.241)*shade;
  } else if(kind==6) {
    float speck=texture(grain,world.xz*vec2(.61,1.02)).g;
    outColor=vec3(.968,.946,.875)*(.83+.25*speck);
  } else if(kind!=4) {
    vec2 p=world.xz;
    float home=length(p);
    float mound=length(p-vec2(0.,18.09));
    bool infield=abs(p.x)+2.08>p.y && abs(p.x)<p.y+2.33 && p.y<22. ||
      abs(p.x)+abs(p.y-19.39)>16.91 && mound<28.6 && p.y>19.;
    bool clay=!night || kind==7 || infield || home<4.11 || mound<2.79;
    float a=texture(grain,vec2(p.x*.23,p.y*.619)).g;
    float b=texture(grain,vec2(p.y*.042,p.x*.218)).r;
    float closeup=texture(grain,p*vec2(.73,1.27)).b;
    if(!night) {
      outColor=schoolSoil(p,home,a,b,closeup,textureGrain);
    } else if(clay) {
      vec3 dirt=vec3(.652,.424,.292);
      float scuff=length(vec2(abs(p.x)-.92,p.y+.41)*vec2(2.46,1.356));
      float slot=length(vec2(p.x+.06,p.y-17.79)*vec2(2.,.91));
      float mark=min(1.,min(scuff,slot));
      float grit=.443+.804*a+.441*b+.412*(closeup-.48);
      float scuffs=1.-smoothstep(.04,.61,min(scuff,slot)+.348*textureGrain);
      grit+=(.116+.145*scuffs)*textureGrain-.125*scuffs;
      outColor=dirt*(grit-.176*(1.-mark));
      if(kind==1) outColor*=1.+.043*(world.y-.04)+.114*(18.09-p.y)*(.57-world.y*3.);
      if(kind==7)outColor*=.917;
    } else {
      float cut1=smoothstep(-.1,.1,sin(.351*p.x+.427*p.y));
      float cut2=smoothstep(-.1,.1,sin(.351*p.x-.427*p.y));
      outColor=vec3(.218,.447,.238)*(.777+.147*cut1+.087*cut2+.54*(a-.42)+.184*b+.162*textureGrain);
    }
    float haze=smoothstep(16.,115.,home);
    outColor=mix(outColor,night?vec3(.25,.489,.253):vec3(.811,.756,.639),(night?.5:.14)*haze);
  }
  if(kind!=2 && kind!=3 && kind!=5 && kind<8 && world.y<.42) {
    float shadow=visibility(world,.0034);
    outColor*=mix(vec3(.574,.632,.704),vec3(1.),shadow);
    if(viewMode!=0 || world.z>16. || (abs(world.x)<2.23 && abs(world.z)<2.47))
      outColor*=contactShadow(world.xz);
  }
  color=vec4(finish(outColor),1.);
}`;
