import { Ground as G, type Quad } from './park-mesh';
import { type V, move, sub, mul, cross, unit, X, Y } from './space';

/** Both venues share the static structure primitives and the park buffer.
 * Draw nets last so the field remains visible through the nylon. */
export class VenueMesh {
  private readonly mesh:Array<()=>void>=[];
  private readonly shade:Array<()=>void>=[];
  constructor(readonly quad:Quad) {}

  /** Local metres for the skewed footprint of the school gym. */
  rotated(x:number,z:number,radians:number) {
    const c=Math.cos(radians),s=Math.sin(radians);
    const transform=([X,y,Z]:V):V=>[x+c*X-s*Z,y,z+s*X+c*Z];
    return new VenueMesh((a,b,c,d,...rest)=>
      this.quad(transform(a),transform(b),transform(c),transform(d),...rest));
  }

  box(x:number,y:number,z:number,w:number,h:number,d:number,color:V) {
    const left=x-w/2,right=x+w/2,near=z-d/2,far=z+d/2,top=y+h;
    this.quad([left,top,near],[right,top,near],[right,top,far],[left,top,far],G.Building,color);
    for(const sign of [-1,1]) {
      const X=x+sign*w/2,Z=z+sign*d/2;
      this.quad([left,y,Z],[right,y,Z],[right,top,Z],[left,top,Z],G.Building,mul(color,sign>0?.68:.92));
      this.quad([X,y,near],[X,y,far],[X,top,far],[X,top,near],G.Building,mul(color,sign>0?.73:1));
    }
  }

  beam(a:V,b:V,r:number,color:V,segments=4,endRadius=r) {
    const n=unit(sub(b,a)),u=unit(cross(n,Math.abs(n[1])>.95?X:Y)),v=cross(u,n);
    const dir=(i:number):V=>{
      const angle=(i+.5)*Math.PI*2/segments;
      return move(mul(u,Math.cos(angle)),v,Math.sin(angle));
    };
    for(let i=0;i<segments;i++){
      const p=dir(i),q=dir(i+1),m=dir(i+.5);
      const light=.74+.29*Math.max(0.,m[1]-.61*m[0]-.466*m[2]);
      this.quad(move(a,p,r),move(a,q,r),move(b,q,endRadius),move(b,p,endRadius),G.Building,mul(color,light));
    }
  }

  shadow(a:V,b:V,width:number,depth:number,alpha=.32) {
    const foot=(p:V,side:number):V=>[p[0]+p[1]*.61+width*side,.007,p[2]+p[1]*.466+depth*side];
    this.shade.push(()=>this.quad(foot(a,-1),foot(a,1),foot(b,1),foot(b,-1),G.Shade,[alpha,0,0]));
  }

  net(a:V,b:V,top:number,bottom=0,spacing=.055,sag=0,tint:V=[.084,.211,.174]) {
    const width=Math.hypot(a[0]-b[0],a[2]-b[2]);
    const edge=(t:number,above:boolean):V=>[a[0]+t*(b[0]-a[0]),
      above?top-sag*4*t*(1-t):bottom,a[2]+t*(b[2]-a[2])];
    const count=sag?6:1;
    for(let i=0;i<count;i++) {
      const from=i/count,to=(i+1)/count;
      this.mesh.push(()=>this.quad(edge(from,false),edge(to,false),edge(to,true),edge(from,true),
        G.Mesh,tint,from*width/spacing,0,to*width/spacing,(top-bottom)/spacing));
      if(sag)this.beam(edge(from,true),edge(to,true),.016,[.15,.19,.21]);
    }
  }

  finish(){
    this.shade.forEach(draw=>draw());
    this.mesh.forEach(draw=>draw());
  }
}
