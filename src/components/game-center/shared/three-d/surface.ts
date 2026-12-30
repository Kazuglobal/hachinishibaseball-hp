import { type V, type Basis, axis, cross, add, sub, mul, move, rotate, unit, ID, Z, X } from './space';
import { Joint } from './skeleton';

export const enum Material {
  Kit, Pants, Navy, Trim, Gold, Skin, Lip, Hair, White, Leather, Lace, Palm,
  Boot, Helmet, Metal, Wood, Tape, Glove, Socks, Ball, Visor, Red, Uniform, Black,
  Umpire, Pad, Eye, Seam, Rib, Wrist, Cap, Sleeve, Upper, Collar, Cleat,
}

export interface Geometry { vertices:Float32Array; indices:Uint16Array }
type Section=[height:number,rx:number,rz?:number,depth?:number,light?:number];
interface Sample {
  p:V;
  uv?:[number,number];
  light?:number;
  n?:V;
}
export interface Bind {
  id:Joint;
  other?:Joint;
  weight?:number;
  restY?:number;
  start?:number;
  otherY?:number;
  otherStart?:number;
}
export const WIDTH=16;
const tau=2*Math.PI;
type SectionOptions={
  center?:V; basis?:Basis; light?:number; count?:number; radiusY?:number;
  bind?:(height:number)=>Bind;
  shape?:(sample:Sample,a:number,height:number,row:number)=>void;
};

/** Parametric indexed surfaces. At a joint each vertex carries a local
 * position in both adjacent bone frames. No geometry is rebuilt per frame. */
export class Surface {
  private readonly data:number[]=[];
  private readonly elements:number[]=[];
  constructor(readonly detail:boolean) {}
  build():Geometry {
    if(this.data.length/WIDTH>=65536) throw new Error('Athlete exceeds 16-bit index buffer');
    return {vertices:new Float32Array(this.data),indices:new Uint16Array(this.elements)};
  }

  patch(material:Material,columns:number,rows:number,wrap:boolean,
      sample:(i:number,j:number)=>Sample,link:(s:Sample,j:number)=>Bind) {
    const base=this.data.length/WIDTH;
    const grid:Sample[]=[];
    for(let j=0;j<=rows;j++) for(let i=0;i<=columns;i++) grid.push(sample(i,j));
    for(let j=0;j<=rows;j++) for(let i=0;i<=columns;i++){
      const k=j*(columns+1)+i;
      const s=grid[k], p=s.p;
      const b=link(s,j);
      let n=s.n;
      if(!n) {
        const prev=grid[i===0 ? k+(wrap ? columns-1:0) : k-1].p;
        const next=grid[i===columns ? k-(wrap ? columns-1:0):k+1].p;
        const lo=grid[j===0?k:k-columns-1].p, hi=grid[j===rows?k:k+columns+1].p;
        n=unit(cross(sub(next,prev),sub(hi,lo)));
      }
      const {id,other=id,weight=0,restY=1,start=0,otherY=restY,otherStart=start}=b;
      const uv=s.uv??[0,0];
      this.data.push(p[0],(p[1]-start)/restY,p[2], (p[1]-otherStart)/otherY,
        n[0],n[1],n[2],weight, id,other,material,s.light??1,
        uv[0],uv[1],0,0);
      if(i<columns && j<rows){
        const a=base+k,b=a+columns+1;
        this.elements.push(a,a+1,b,b,a+1,b+1);
      }
    }
  }

  lathe(joint:Joint,mat:Material,profile:Section[],options:SectionOptions={}) {
    const count=options.count??(this.detail?16:9);
    const frame=options.basis??ID, center=options.center??[0,0,0];
    const defaultLink:Bind={id:joint,restY:options.radiusY};
    this.patch(mat,count,profile.length-1,true,(i,j)=>{
      const [y,rx,rz=rx,z=0,tone=1]=profile[j];
      const u=i/count,a=(u-.75)*tau;
      const s:Sample={p:[Math.sin(a)*rx,y,Math.cos(a)*rz+z],light:tone*(options.light??1),uv:[1-u,1-j/(profile.length-1)]};
      options.shape?.(s,a,y,j);
      s.p=add(center,rotate(frame,s.p));
      return s;
    },(s)=>options.bind?.(s.p[1])??defaultLink);
  }

  oval(joint:Joint,mat:Material,c:V,r:V,light=1,basis=ID,count=this.detail?10:7,rows=this.detail?6:4,restY=1) {
    this.patch(mat,count,rows,true,(i,j)=>{
      const v=j/rows, u=i/count, a=(u-.75)*tau, b=(v-.5)*Math.PI;
      const x=Math.cos(b)*Math.sin(a),y=Math.sin(b),z=Math.cos(b)*Math.cos(a);
      return {p:add(c,rotate(basis,[r[0]*x,r[1]*y,r[2]*z])),
        n:unit(rotate(basis,[x/r[0],y/r[1],z/r[2]])),uv:[1-u,1-v],light};
    },()=>({id:joint,restY}));
  }

  tube(joint:Joint,mat:Material,a:V,b:V,r:number,r2=r,light=1,count=6,restY=1) {
    const line=sub(b,a);
    const frame=axis(line,Math.abs(unit(line)[2])<.9?Z:X);
    this.patch(mat,count,1,true,(i,j)=>{
      const t=i/count*tau;
      const n=move(mul(frame.x,Math.cos(t)),frame.z,Math.sin(t));
      return {p:move(j?b:a,n,j?r2:r),n,light};
    },()=>({id:joint,restY}));
  }

  cord(joint:Joint,mat:Material,path:V[],r:number,light=1,count=5,restY=1) {
    for(let k=1;k<path.length;k++) this.tube(joint,mat,path[k-1],path[k],r,r,light,count,restY);
  }
}
