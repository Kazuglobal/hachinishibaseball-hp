/** Sky and school-only materials. The panorama has a real perspective
 * horizon; replace its sky with the same continuous light as the dome. */
export const daylight=`
vec3 noon(vec3 ray) {
  float high=smoothstep(-.039,.436,ray.y);
  vec3 air=mix(vec3(.679,.853,.997),vec3(.129,.488,.875),sqrt(high));
  air=mix(air,vec3(.071,.338,.734),smoothstep(.29,.86,ray.y));
  // Wisps from the sky above the school's actual skyline, continuous
  // across the sky dome and the ring of scenery below it.
  if(ray.y>.011 && ray.y<.61 && textureSize(skyline,0).x>1){
    // Use yaw instead of a projected X coordinate, so a sweep past the
    // gym does not stretch and mirror the same cloud on either side.
    float az=atan(ray.x,ray.z);
    vec2 coord=vec2(fract(.219+.47746483*az),.683-ray.y*(1.56+.29*ray.z));
    float cloud=smoothstep(.724,.964,textureLod(skyline,coord,.68).r);
    cloud*=smoothstep(.011,.079,ray.y)*smoothstep(.0,.073,coord.y);
    cloud*=smoothstep(.0,.086,min(coord.x,1.-coord.x));
    air=mix(air,vec3(.976,.992,1.),.71*cloud);
  }
  float glow=max(0.,dot(ray,lightDir));
  return air+vec3(.205,.16,.118)*pow(glow,8.)+vec3(.82)*pow(glow,452.);
}

vec4 campus(float ppm) {
  if(viewMode==1 && world.z<-.6 && (stadium?kind==16:kind!=15))discard;
  if(viewMode==2 && world.z>43. && kind!=15)discard;
  if(kind==15) {
    vec3 ray=normalize(world-eye);
    vec3 sky=noon(ray);
    // Map the central 34 degrees at their original aspect. The second
    // panorama continues both wings past the high net and the backstop.
    float center=.54+degrees(atan(world.x,world.z))/34.;
    float weight=smoothstep(.0,.079,min(center,1.-center));
    bool localReady=textureSize(skyline,0).x>1;
    bool townReady=textureSize(town,0).x>1;
    vec3 scene=sky;
    if(townReady && (!localReady || weight<1.)) {
      float row=paint.r;
      float offset=abs(center-.54)*34.;
      float span=mix(mix(22.,39.,smoothstep(16.,34.,offset)),
        mix(10.,31.8,smoothstep(14.,33.,offset)),row);
      float v=mix(.95,.973,row)-world.y/span;
      vec3 village=textureLod(town,vec2(uv.x,(row+clamp(v,.04,.979))*.5),log2(11./ppm)).rgb;
      float blue=smoothstep(.09,.204,village.b-village.r)*smoothstep(.739,.937,village.b);
      float trees=smoothstep(.28,.394,v)*(1.-blue);
      scene=mix(sky,village*vec3(.963,.974,.962)+vec3(.022,.027,.042),trees);
    }
    if(localReady && (weight>0. || !townReady)) {
      float u=townReady?center:1.-abs(mod(center,2.)-1.);
      float v=.947-world.y/36.55;
      // Keep the lettering on the free-standing signs only.
      v-=.027*smoothstep(.695,.738,u)*smoothstep(.83,.947,v);
      vec3 field=textureLod(skyline,vec2(u,v),log2(11.4/ppm)).rgb;
      float blue=smoothstep(.065,.205,field.b-field.r)*smoothstep(.615,.867,field.b);
      // Lift the blue key around the fine branches, above the rooftops.
      blue=max(blue,(1.-smoothstep(.754,.859,v))*smoothstep(.79,.965,field.b)*smoothstep(.025,.14,field.b-field.r));
      float horizon=smoothstep(.642,.752,v)*(1.-blue);
      vec3 centerView=mix(sky,field*vec3(1.056,1.024,.985)+vec3(.011,.019,.02),horizon);
      scene=mix(scene,centerView,townReady?weight:1.);
    }
    return vec4(scene,1.);
  }
  if(kind==16) {
    // Integrate subpixel threads, leaving the cables and posts separate.
    vec2 width=max(fwidth(uv),vec2(.001));
    vec2 cell=abs(fract(uv)-.5);
    vec2 line=1.-smoothstep(max(vec2(0.),vec2(.024)-width*.5),vec2(.024)+width*.5,cell);
    line*=min(vec2(1.),.048/width);
    float weave=1.-(1.-line.x)*(1.-line.y);
    float fade=smoothstep(.21,.92,max(width.x,width.y));
    float density=mix(weave,.078,fade);
    return vec4(paint,density*(world.y<1.47?.9:.67));
  }
  if(kind==17)return vec4(textureLod(fascia,uv,clamp(log2(104./ppm),0.,4.)).rgb,1.);
  if(kind==22){
    vec3 weather=textureLod(backstop,uv,log2(72./ppm)).rgb;
    float seam=smoothstep(.02,.12,abs(fract(world.x/2.88+.5)-.5));
    float atFoot=smoothstep(.0,.36,world.y);
    vec3 rubber=mix(paint,weather,.46*step(2.,float(textureSize(backstop,0).x)));
    return vec4(rubber*(.73+.21*atFoot+.06*seam),1.);
  }
  if(kind==19)return vec4(.083,.074,.067,paint.r);
  vec3 tint=paint;
  if(kind==20) {
    vec2 f=fract(uv);
    float frame=step(.461,max(abs(f.x-.5),abs(f.y-.5)));
    float window=mix(.05,.31,fract(sin(dot(floor(uv),vec2(12.47,9.13)))*1984.327));
    vec3 pane=mix(vec3(.091,.145,.196),vec3(.419,.587,.673),window+f.y*.19);
    tint=mix(pane,vec3(.832,.836,.805),frame);
  }
  if(kind==21){
    float corrugation=sin(uv.x*6.283185);
    tint*=.945+.055*corrugation*(1.-smoothstep(.24,.65,fwidth(uv.x)));
  }
  float base=smoothstep(.0,1.52,world.y);
  tint*=.87+.13*base;
  float haze=smoothstep(24.,177.,length(world-eye));
  return vec4(mix(tint,vec3(.718,.836,.947),haze*.23),1.);
}

vec3 schoolSoil(vec2 p,float home,float a,float b,float small,float noise) {
  vec2 mid=vec2(p.x*.738+p.y*.675,p.y*.738-p.x*.675);
  float dune=texture(grain,mid*vec2(.019,.036)).g;
  float drag=texture(grain,mid*vec2(.131,.204),-.52).r;
  // A second, longer ground sample keeps the irregularity of the
  // topsoil at the low grazing angles of both plate cameras.
  float clod=texture(grain,vec2(.058*p.x+.021*p.y,.146*p.y-.051*p.x),-.48).g;
  float foot=length(vec2(abs(p.x)-.92,p.y+.22)*vec2(1.94,1.01));
  float rubber=length(vec2(p.x,p.y-17.79)*vec2(1.69,.74));
  float marks=1.-smoothstep(.018,.64,min(foot,rubber)+.236*noise);
  float rake=.54*(a-.54)+.37*(b-.61)+.69*(small-.49)+.38*(dune-.54)+.43*(drag-.625);
  float grit=1.+1.43*rake+.59*(clod-.534)+(.118+.14*marks)*noise-.196*marks;
  float sweep=1.-smoothstep(3.98,4.42,home+.122*noise);
  vec3 clay=mix(vec3(.564,.487,.419),vec3(.606,.517,.425),sweep);
  clay*=grit+.075*smoothstep(3.7,5.1,home)*(1.-smoothstep(5.1,6.47,home));
  if(kind==1)clay*=1.+.072*world.y+.109*(18.09-p.y)*(.57-world.y*3.);
  // The lightly sun-bleached apron beyond the dark practice infield.
  float edge=4.12*(dune-.496)+2.56*(drag-.556)+.131*noise;
  float rough=length(vec2(p.x,p.y-17.5))+edge;
  float outer=smoothstep(35.81,36.79,rough)*smoothstep(-.13,.46,p.y+1.47-abs(p.x)+edge);
  // Thin grass margins run along the safety net. The neighbouring
  // football court on the third-base side is unpaved.
  float margin=max(abs(p.x)*1.15-27.6,-17.2)-p.y;
  float verge=smoothstep(.06,1.28,margin+edge)*(1.-smoothstep(2.9,5.6,margin));
  outer=max(outer,max(verge,smoothstep(3.,9.,margin+edge)*smoothstep(-25.,-15.,p.x)));
  float tufts=.39*(a-.55)+.38*(drag-.61)+.44*(clod-.54)+.126*noise;
  float variation=.45+.13*sin(.39*mid.x)+.08*sin(.877*p.x)+1.52*(dune-.48);
  vec3 straw=mix(vec3(.585,.623,.303),vec3(.901,.754,.476),clamp(variation,0.,1.));
  straw*=1.-.217*verge-.139*smoothstep(.4,5.1,margin);
  return mix(clay,straw+tufts,outer);
}
`;
