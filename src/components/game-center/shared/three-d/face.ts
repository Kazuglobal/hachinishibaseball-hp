/** Diffuse detail shared by the skinned heads. Coordinates are millimetres
 * along the forehead and down the bridge of the nose. The transparent
 * areas retain the skin colour and the receiving surface's normals. */
export function faceDetail() {
  const c=document.createElement('canvas');
  c.width=512;c.height=640;
  const g=c.getContext('2d')!;
  g.translate(c.width/2,c.height/2);
  g.scale(c.width/190,c.height/238);
  g.lineCap='round';
  const oval=(x:number,y:number,rx:number,ry:number,color:string)=>{
    g.fillStyle=color;
    g.beginPath();g.ellipse(x,y,rx,ry,0,0,2*Math.PI);g.fill();
  };
  const shade=(x:number,y:number,rx:number,ry:number,color:string)=>{
    g.save();g.translate(x,y);g.scale(rx,ry);
    const fill=g.createRadialGradient(0,0,0,0,0,1);
    fill.addColorStop(0,color);fill.addColorStop(1,'transparent');
    g.fillStyle=fill;g.fillRect(-1,-1,2,2);g.restore();
  };
  const path=(d:string,color:string,width=0)=>{
    const p=new Path2D(d);
    if(!width){g.fillStyle=color;g.fill(p);}
    else {g.lineWidth=width;g.strokeStyle=color;g.stroke(p);}
  };
  shade(0,91,76,45,'#67504443');
  shade(0,40,25,9,'#713b28a3');
  shade(0,74,24,7,'#59332b62');
  for(const side of [-1,1]){
    g.save();
    g.scale(side,1);
    shade(52,25,37,30,'#d5705657');
    shade(64,63,22,39,'#562f2838');
    shade(35,-4,31,19,'#46241cb0');
    shade(33,5,24,7,'#522b254d');
    shade(12,1,12,25,'#66351f58');
    shade(8,30,7,14,'#97543450');
    shade(46,15,21,9,'#ffcb953b');
    // The visible iris is clipped by both lids, including under the brim.
    const opening=new Path2D('M18 1 Q25 -6.6 35 -6.8 Q45 -7.2 51 -4 Q44 2 34 2.6 Q26 3 18 1Z');
    g.save();
    g.clip(opening);
    const sclera=g.createLinearGradient(0,-7,0,4);
    sclera.addColorStop(0,'#917a70');
    sclera.addColorStop(.57,'#f4e1cd');
    sclera.addColorStop(1,'#c9ac95');
    g.fillStyle=sclera;g.fillRect(16,-9,38,14);
    oval(34,-2.2,6.56,6.72,'#201816');
    oval(34,-1.83,5.48,5.17,'#4a2c20');
    oval(34,-2.53,3.98,4.66,'#151317');
    oval(34-2.45*side,-4.11,1.33,1.18,'#e3ecf2');
    oval(34+2.41*side,.3,.53,.47,'#b9a992');
    g.restore();
    path('M17.8 1.1 Q26 -7 35 -7.1 Q44 -7.6 52 -4.3','#33211f',1.65);
    path('M19 1.5 Q34 6.2 47 -1.1','#733e33b3',.73);
    path('M24 -7 Q37 -13 50 -7.9','#64392897',.73);
    path('M22 5 Q34 8.8 46 3.4','#f6c39976',1.13);
    path('M11 -14 Q18 -20 40 -23.3 Q52 -24.4 60 -17.4 Q47 -21.5 38 -18 Q19 -10.8 11 -14','#35221c');
    for(let i=0;i<24;i++){
      const x=13+i*1.71,y=-14.1-6.83*Math.sin(i*.095);
      path('M'+x+' '+y+'l4.3 '+(-3.66+i*.304),'#251a15bf',.79);
    }
    shade(11,34,8,6,'#f4b48069');
    path('M4 39 Q8 35.6 13 37 Q9.5 40.9 4 39','#4e281e');
    path('M15 33 Q18 37 13 40','#87443466',1.06);
    shade(5,50,3,11,'#efb08580');
    shade(25,64,5,4,'#4b30257b');
    g.restore();
  }
  shade(0,28,5,13,'#ffc19162');
  path('M-25 63 Q-12 60 -6 59 L0 60.3 L6 59 Q12 60 25 63 Q8 66 0 65 Q-8 66 -25 63','#9b5244db');
  path('M-24 63.2 Q0 65.1 24 63.2 Q12 70.6 0 70.2 Q-12 70.6 -24 63.2','#c3725ace');
  path('M-24 63 Q-11 62.6 0 64.2 Q11 62.6 24 63','#502821',1.67);
  path('M-9 67.2 Q0 68.5 9 66.9','#efac8da3',1.28);
  return c;
}
