import type { ParkImages } from '../stadium';
import type { UniformId } from '../uniform-preference';
import type { Venue } from '../game-settings';
import { type V, type Basis, type Bone, at, bone, mul, unit } from './space';
import { Joint as J, type Rig } from './skeleton';
import type { Camera } from './camera';
import { palette, type Role } from './uniform';
import { jerseyInk, insignia } from './uniform-print';
import { WIDTH } from './surface';
import { athlete, baseball, shutterShape } from './equipment';
import { moundHeight } from './windup';
import { faceDetail } from './face';
import { buildCity, buildPark } from './park';
import { koshienSigns } from './koshien-signs';
import { schoolSigns } from './school-signs';
import { parkVS, parkFS, skinVS, skinFS, solidFS, plateVS, plateFS, shutterVS, shutterFS } from './shaders';

type GL=WebGL2RenderingContext;
type Source=HTMLImageElement|HTMLCanvasElement;
interface Program { handle:WebGLProgram; uniforms:Record<string,WebGLUniformLocation> }
interface Object3D { vao:WebGLVertexArrayObject; count:number; buffers:WebGLBuffer[] }
export interface Player {
  rig:Rig; role:Role; uniform:UniformId; number:number;
  detailed?:boolean; shadow?:0|1; before?:Rig; eyes?:V;
}
export interface Stage {
  camera:Camera;
  actors:Player[];
  ball?:{point:V;rotation:Basis;radius:number};
  board?:HTMLCanvasElement;
  aerial?:boolean;
  batterView?:boolean;
  field?:boolean;
  outfield?:boolean;
}

function program(gl:GL,vertex:string,fragment:string):Program {
  const handle=gl.createProgram()!;
  for(const [source,type] of [[vertex,gl.VERTEX_SHADER],[fragment,gl.FRAGMENT_SHADER]] as const) {
    const shader=gl.createShader(type)!;
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    gl.attachShader(handle,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(handle);
  if (!gl.getProgramParameter(handle,gl.LINK_STATUS)) {
    const log=gl.getAttachedShaders(handle)?.map(s=>gl.getShaderInfoLog(s)).join(' ');
    throw new Error('Ballpark shader: '+gl.getProgramInfoLog(handle)+' '+log);
  }
  const uniforms:Program['uniforms']={};
  const n=gl.getProgramParameter(handle,gl.ACTIVE_UNIFORMS);
  for(let i=0;i<n;i++) {
    const name=gl.getActiveUniform(handle,i)!.name;
    uniforms[name.replace('[0]','')]=gl.getUniformLocation(handle,name)!;
  }
  return {handle,uniforms};
}

function upload(gl:GL,data:Float32Array,layout:number[],indices?:Uint16Array):Object3D {
  const vao=gl.createVertexArray()!;
  const buffer=gl.createBuffer()!;
  const buffers=[buffer];
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
  const stride=layout.reduce((sum,count)=>sum+count,0);
  let offset=0;
  layout.forEach((count,index)=>{
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index,count,gl.FLOAT,false,stride*4,offset*4);
    offset+=count;
  });
  if(indices) {
    buffers.push(gl.createBuffer()!);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,buffers[1]);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
  }
  gl.bindVertexArray(null);
  return {vao,buffers,count:indices?.length??data.length/stride};
}

function texture(gl:GL,repeated=false) {
  const t=gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D,t);
  const wrap=repeated?gl.MIRRORED_REPEAT:gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,wrap);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,wrap);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  return t;
}
function stadiumName() {
  const board=document.createElement('canvas');
  board.width=400;
  board.height=60;
  const c=board.getContext('2d')!;
  c.fillStyle='#061822';
  c.fillRect(0,0,400,60);
  c.fillStyle='#7790a0';
  c.fillRect(18,53,364,2);
  c.fillStyle='#f8dca1';
  c.textAlign='center';
  c.font='bold 35px Arial';
  c.fillText('KOSHIEN  STADIUM',200,42,359);
  return board;
}

function depthTarget(gl:GL,res:number) {
  const map=texture(gl);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,2*res,res,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL);
  const target=gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER,target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,map,0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw new Error('Stadium depth buffer');
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  return {map,target,res};
}

export function softwareRenderer(gl:GL) {
  const driver=gl.getExtension('WEBGL_debug_renderer_info');
  return !!driver && /swiftshader|llvmpipe|basic render|software rasterizer/i.test(gl.getParameter(driver.UNMASKED_RENDERER_WEBGL));
}

/** Cache the skeleton buffers, garment prints and park textures across
 * innings. Only a small matrix palette changes on each animation frame. */
export class Device {
  readonly software:boolean;
  private readonly player:Program;
  private readonly shadows:Program;
  private readonly shutter?:Program;
  private shutterReady=false;
  private readonly field:Program;
  private readonly grounds=new Map<Venue,Object3D & {flightCount:number}>();
  private city?:Object3D;
  private stadiumBoard?:HTMLCanvasElement;
  private schoolBoard?:HTMLCanvasElement;
  private readonly meshes=new Map<string,Object3D>();
  private readonly kits=new Map<string,WebGLTexture>();
  private readonly clothes=new Map<string,Float32Array>();
  private readonly images=new Map<number,{texture:WebGLTexture;source?:Source}>();
  private readonly depth:ReturnType<typeof depthTarget>;
  private readonly matrices=new Float32Array((J.PocketL+1)*16);
  private readonly soles=new Float32Array(32);
  private readonly sun=unit([-.61,1,-.466]);
  private readonly sphere:Object3D;
  private readonly sign=stadiumName();
  private readonly complexion=faceDetail();
  private readonly crests=insignia();
  private readonly plate?:{quad:Program;image:WebGLTexture;key?:string};
  private readonly ballDye=palette('classic','batter');

  constructor(private readonly gl:GL, readonly canvas:HTMLCanvasElement) {
    this.software=softwareRenderer(gl);
    if(this.software)this.plate={quad:program(gl,plateVS,plateFS),image:texture(gl)};
    else {
      this.shutter=program(gl,shutterVS,shutterFS);
      for(const role of ['pitcher','batter']){
        const mesh=shutterShape(role==='batter');
        this.meshes.set(role+'shutter',upload(gl,mesh.vertices,[4,4,4,WIDTH-12],mesh.indices));
      }
    }
    this.player=program(gl,skinVS,skinFS);
    this.shadows=program(gl,skinVS,solidFS);
    this.field=program(gl,parkVS,parkFS);
    this.depth=depthTarget(gl,this.software?256:768);
    const sphere=baseball();
    this.sphere=upload(gl,sphere.vertices,[4,4,4,WIDTH-12],sphere.indices);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
  }

  private mesh(role:Role,detail:boolean) {
    const key=role+(detail?'full':'stand');
    let mesh=this.meshes.get(key);
    if(!mesh) {
      const {vertices,indices}=athlete(role,detail&&!this.software,!detail);
      mesh=upload(this.gl,vertices,[4,4,4,WIDTH-12],indices);
      this.meshes.set(key,mesh);
    }
    return mesh;
  }

  private surface(slot:number,source?:Source) {
    const gl=this.gl;
    gl.activeTexture(gl.TEXTURE0+slot);
    let hit=this.images.get(slot);
    if(!hit) {
      const t=texture(gl,slot===1||slot===3);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,
        new Uint8Array(slot===1?[126,117,110,255]:[17,50,66,255]));
      hit={texture:t};
      if(slot===3)gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
      this.images.set(slot,hit);
    }
    gl.bindTexture(gl.TEXTURE_2D,hit.texture);
    if(hit.source===source)return;
    // A WebP header exposes the size before WebGL can read its pixels.
    // ParkImages requests another frame on load. Keep the slot retryable.
    if(!source || ('complete' in source && (!source.complete || !source.naturalWidth || !source.naturalHeight))){
      // Do not reuse a decoded backdrop from the previous venue.
      if(hit.source){
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([17,50,66,255]));
        hit.source=undefined;
        if(this.plate)this.plate.key=undefined;
      }
      return;
    }
    this.picture(source,slot===9);
    hit.source=source;
    if(this.plate)this.plate.key=undefined;
  }

  private picture(source:Source,premultiplied=false) {
    const gl=this.gl;
    // Garment textures retain coverage at a distance without black fringes.
    if(premultiplied)gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
    if(premultiplied)gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  }

  private print(kit:UniformId,num:number) {
    const gl=this.gl,key=num===0?'plain':kit+num;
    let t=this.kits.get(key);
    if(!t) {
      // Limit GPU texture memory even when cycling the full two-team roster.
      if(this.kits.size>=10){
        const old=this.kits.keys().next().value!;
        gl.deleteTexture(this.kits.get(old)!);
        this.kits.delete(old);
      }
      t=texture(gl);
      if(num) this.picture(jerseyInk(kit,num),true);
      else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
      this.kits.set(key,t);
    } else gl.bindTexture(gl.TEXTURE_2D,t);
  }

  private camera(program:Program,camera:Camera,lit:boolean) {
    const gl=this.gl,u=program.uniforms;
    gl.useProgram(program.handle);
    gl.uniformMatrix4fv(u.lens,false,camera.matrix);
    gl.uniform3fv(u.eye,camera.eye);
    gl.uniform3fv(u.lightDir,this.sun);
    gl.uniform2f(u.size,this.canvas.width,this.canvas.height);
    gl.uniform1f(u.focal,camera.focalRatio*this.canvas.height);
    gl.uniform1i(u.shades,0);
    gl.uniform1i(u.lit,+lit);
    return u;
  }

  private pose(bones:Bone[],uniform:WebGLUniformLocation) {
    const m=this.matrices;
    for(let j=0;j<bones.length;j++){
      const b=bones[j],i=j*16;
      m[i]=b.x[0];m[i+1]=b.x[1];m[i+2]=b.x[2];
      m[i+4]=b.y[0];m[i+5]=b.y[1];m[i+6]=b.y[2];
      m[i+8]=b.z[0];m[i+9]=b.z[1];m[i+10]=b.z[2];
      m[i+12]=b.p[0];m[i+13]=b.p[1];m[i+14]=b.p[2];m[i+15]=1;
    }
    this.gl.uniformMatrix4fv(uniform,false,m);
  }

  private draw(mesh:Object3D,bones:Bone[],program:Program) {
    const gl=this.gl;
    this.pose(bones,program.uniforms.pose);
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0);
  }

  /** The fixed plate cameras only see the players against the park. Keep
   * moving cameras on the normal depth-tested path, even on a CPU. */
  private drawPark(stage:Stage,venue:Venue,field:Program['uniforms'],feet:number) {
    const gl=this.gl;
    const plate=stage.field?undefined:this.plate;
    const {width,height}=this.canvas;
    const camera=stage.camera;
    const key=plate && [venue,width,height,...camera.matrix].join('/');
    if(!plate || plate.key!==key) {
      gl.uniform1i(field.footCount,plate?0:feet);
      gl.uniform4fv(field.studs,this.soles);
      let park=this.grounds.get(venue);
      if(!park) {
        const {vertices,flightCount}=buildPark(venue);
        park={...upload(gl,vertices,[4,3,2]),flightCount};
        this.grounds.set(venue,park);
      }
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      if(stage.aerial && venue!=='school') {
        this.city??=upload(gl,buildCity(),[4,3,2]);
        gl.bindVertexArray(this.city.vao);
        gl.drawArrays(gl.TRIANGLES,0,this.city.count);
      }
      gl.bindVertexArray(park.vao);
      const follow=stage.field && !stage.outfield;
      gl.drawArrays(gl.TRIANGLES,0,follow?park.flightCount:park.count);
      gl.disable(gl.BLEND);
      if(!plate)return;
    }
    const {quad,image}=plate;
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D,image);
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(quad.handle);
    const u=quad.uniforms;
    gl.uniform1i(u.park,7);
    if(plate.key!==key) {
      gl.copyTexImage2D(gl.TEXTURE_2D,0,gl.RGB,0,0,width,height,0);
      plate.key=key;
    } else {
      gl.uniform1f(u.shade,-1);
      gl.uniform4f(u.bounds,0,0,1,1);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    for(let i=0;i<feet*4;i+=4) {
      const x=this.soles[i],z=this.soles[i+1],opacity=this.soles[i+2];
      if(opacity<.01)continue;
      const p=camera.project([x,moundHeight(x,z),z]);
      const factor=camera.focalRatio/p.depth;
      // Camera projection uses logical pixels, the GL viewport uses device pixels.
      gl.uniform4f(u.bounds,2*p.x/camera.width-1,1-2*p.y/camera.height,.48*factor*height/width,.11*factor);
      gl.uniform1f(u.shade,.66*opacity);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    }
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
  }

  render(stage:Stage,images:ParkImages,venue:Venue,w:number,h:number) {
    const {camera,actors,ball}=stage;
    const gl=this.gl;
    const limit=this.software?(stage.field?98000:149000):2_200_000;
    const k=Math.min(1,Math.sqrt(limit/(w*h)));
    const ow=Math.max(1,Math.round(w*k)),oh=Math.max(1,Math.round(h*k));
    if(this.canvas.width!==ow)this.canvas.width=ow;
    if(this.canvas.height!==oh)this.canvas.height=oh;
    const stadium=venue!=='school';
    const lit=(!stage.field||!!stage.outfield) && !this.software;
    const focus=stage.outfield?actors[0].rig.bones[J.Hip].p:null;
    const shadowX=focus?focus[0]:-.02,shadowZ=focus?focus[2]:-.62;
    const {target,map,res}=this.depth;
    let feet=0;
    for(const actor of actors) {
      if(feet>=8)break;
      if(actor.shadow===undefined) {
        // Distant players outside the two detailed shadow maps still
        // need a point of contact when the replay turns towards a base.
        if(stage.field || !this.software) {
          const [x,,z]=actor.rig.bones[J.Hip].p;
          this.soles[feet*4]=x+.16;
          this.soles[feet*4+1]=z+.14;
          this.soles[feet*4+2]=.83;
          this.soles[feet*4+3]=1;
          feet++;
        }
        continue;
      }
      for(const j of [J.ShoeR,J.ShoeL]) {
        const [x,y,z]=at(actor.rig.bones[j],0,-.078,.066);
        this.soles[feet*4]=x;this.soles[feet*4+1]=z;
        this.soles[feet*4+2]=Math.exp(-11*Math.max(0,y-moundHeight(x,z)));
        this.soles[feet*4+3]=0;
        feet++;
      }
    }
    if(lit) {
      gl.bindFramebuffer(gl.FRAMEBUFFER,target);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.shadows.handle);
      const u=this.shadows.uniforms;
      gl.uniform3fv(u.lightDir,this.sun);
      gl.uniform2f(u.homeShadow,shadowX,shadowZ);
      for(const actor of actors){
        const slot=actor.shadow;
        if(slot===undefined)continue;
        gl.viewport(slot*res,0,res,res);
        gl.uniform1f(u.shadow,slot);
        gl.uniform1i(u.stripe,+(actor.uniform==='classic-pinstripe' && actor.role!=='umpire'));
        this.draw(this.mesh(actor.role,!!actor.detailed),actor.rig.bones,this.shadows);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    }
    gl.viewport(0,0,ow,oh);
    gl.clearColor(.509,.685,.846,1);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,map);
    const field=this.camera(this.field,camera,lit);
    gl.uniform2f(field.homeShadow,shadowX,shadowZ);
    this.surface(1,images.image('ballpark-clay'));
    this.surface(2,images.view('school','outfield'));
    this.surface(3,stadium?images.image('koshien-stands'):images.view(venue,'backstop'));
    this.surface(4,stage.board??this.sign);
    this.surface(6,stadium?(this.stadiumBoard??=koshienSigns()):(this.schoolBoard??=schoolSigns()));
    this.surface(8,this.complexion);
    this.surface(9,this.crests);
    this.surface(10,stadium?undefined:images.image('school-wings'));
    gl.uniform1i(field.stadium,+stadium);
    gl.uniform1i(field.batterView,+(stadium && !!stage.batterView));
    gl.uniform1i(field.town,10);
    gl.uniform1i(field.fascia,6);
    gl.uniform1i(field.viewMode,stage.outfield?2:stage.field?1:0);
    gl.uniform1i(field.grain,1);gl.uniform1i(field.skyline,2);
    gl.uniform1i(field.backstop,3);gl.uniform1i(field.scoreboard,4);
    this.drawPark(stage,venue,field,feet);
    const skin=this.camera(this.player,camera,lit);
    gl.uniform2f(skin.homeShadow,shadowX,shadowZ);
    gl.activeTexture(gl.TEXTURE5);
    gl.uniform1i(skin.ink,5);
    gl.uniform1i(skin.complexion,8);
    gl.uniform1i(skin.insignia,9);
    gl.uniform1f(skin.shadow,-1);
    // Distant athletes use a compact unlettered jersey.
    for(const actor of actors) {
      const {uniform,role,detailed}=actor;
      const key=uniform+role;
      let dye=this.clothes.get(key);
      if(!dye)this.clothes.set(key,dye=palette(uniform,role));
      gl.uniform4fv(skin.dye,dye);
      const eyes=actor.eyes;
      gl.uniform3f(skin.eyes,eyes?.[0]??0,eyes?.[1]??0,eyes?.[2]??0);
      gl.uniform1i(skin.stripe,+(uniform==='classic-pinstripe' && role!=='umpire'));
      gl.uniform1i(skin.redKit,+(uniform==='gray-red' && role!=='umpire'));
      gl.uniform1i(skin.rival,role==='umpire'?0:uniform==='maruta'?1:uniform==='komaru'?2:0);
      this.print(uniform,detailed && role!=='catcher' && role!=='umpire'?actor.number:0);
      this.draw(this.mesh(role,!!detailed),actor.rig.bones,this.player);
    }
    if(ball) {
      const {radius:r,rotation:basis}=ball;
      const b=bone(ball.point,{x:mul(basis.x,r),y:mul(basis.y,r),z:mul(basis.z,r)});
      gl.uniform4fv(skin.dye,this.ballDye);
      this.draw(this.sphere,[b],this.player);
    }
    if(this.shutter)for(const actor of actors){
      // Let the driver compile the instanced path on the stationary set,
      // before the release frame. Identical poses give zero exposure.
      if(!actor.before && (this.shutterReady || actor.role!=='pitcher'))continue;
      const mesh=this.meshes.get(actor.role+'shutter')!;
      const u=this.shutter.uniforms;
      gl.useProgram(this.shutter.handle);
      gl.uniformMatrix4fv(u.lens,false,camera.matrix);
      gl.uniform3fv(u.lightDir,this.sun);
      gl.uniform4fv(u.dye,this.clothes.get(actor.uniform+actor.role)!);
      this.pose(actor.rig.bones,u.pose);
      this.pose((actor.before??actor.rig).bones,u.before);
      this.shutterReady=true;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.bindVertexArray(mesh.vao);
      gl.drawElementsInstanced(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0,12);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);
  }

  dispose(){
    const gl=this.gl;
    for(const m of [...this.grounds.values(),this.sphere,...this.meshes.values(),this.city]) {
      if(!m)continue;
      gl.deleteVertexArray(m.vao);
      m.buffers.forEach(b=>gl.deleteBuffer(b));
    }
    this.kits.forEach(t=>gl.deleteTexture(t));
    this.images.forEach(t=>gl.deleteTexture(t.texture));
    if(this.plate) {
      gl.deleteProgram(this.plate.quad.handle);
      gl.deleteTexture(this.plate.image);
    }
    if(this.shutter)gl.deleteProgram(this.shutter.handle);
    gl.deleteTexture(this.depth.map);
    gl.deleteFramebuffer(this.depth.target);
    for(const p of [this.player,this.shadows,this.field])gl.deleteProgram(p.handle);
  }
}
