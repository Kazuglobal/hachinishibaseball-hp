import { clamp, fenceDistanceAt, type PlayResult } from '../../shared/baseball-physics';
import { BAGS, DEFENSE } from '../../shared/field-defense';
import { DIAMOND_WIDTH, drawAthlete } from '../../shared/diamond-art';
import { positionNumbers } from '../../shared/diamond-poses';
import { standLayout } from '../../shared/stadium';
import type { MatchState } from '../match/match-rules';

type Ctx = CanvasRenderingContext2D;

/** A diegetic display. The DOM scoreboard stays authoritative and accessible.
 * Build the LED layer only when a count, a run or a plate appearance changes. */
export function scoreboard(state:MatchState|undefined,balls:number,strikes:number,
  homers:number,score:number) {
  const board=document.createElement('canvas');
  board.width=640;
  board.height=84;
  const c=board.getContext('2d')!;
  c.fillStyle='#051e29';
  c.fillRect(0,0,640,84);
  c.textAlign='center';
  c.textBaseline='middle';
  const label=(value:string,x:number,y:number,color:string,size:number,max=122)=>{
    c.font='bold '+size+'px Arial';
    c.fillStyle=color;
    c.fillText(value,x,y,max);
  };
  const white='#dbf0e3',yellow='#ffcf6f';
  if(state) {
    for(let side=0;side<2;side++){
      const home=side===state.options.userSide;
      label(home?'NISHI':'MINATO',side?423:67,43,white,27);
      label(String(state.teams[side].runs),side?302:184,44,yellow,45,60);
    }
    label(String(state.inning)+(state.half?' ▼':' ▲'),243,43,'#9acad8',20,49);
  } else {
    label('HR',61,43,white,31);
    label(String(homers),134,44,yellow,45);
    label('SCORE',267,43,white,28);
    label(String(score),405,44,yellow,40,138);
  }
  c.fillStyle='#396570';
  c.fillRect(500,8,2,68);
  const counts=state ? [balls,strikes,state.outs] : [balls,strikes];
  counts.forEach((value,row)=>{
    const y=state ? 17+row*25 : 25+row*35;
    label('BSO'[row],527,y,white,19);
    for(let j=0;j<(row===0?3:2);j++) {
      c.fillStyle=j<value ? ['#72fba9','#ffe672','#fc665b'][row] : '#344851';
      c.beginPath();
      c.arc(555+j*31,y,8,0,Math.PI*2);
      c.fill();
    }
  });
  c.fillStyle='#0007102b';
  for(let y=0;y<84;y+=4) c.fillRect(0,y,640,1);
  return board;
}

/** One offscreen panel per active render. Do not allocate a canvas per
 * frame or retain a frame buffer for every plate appearance of a long game. */
let lastPanel:{label:string;canvas:HTMLCanvasElement}|undefined;
export function flightPanel(play:PlayResult,distance?:number) {
  const replay=distance===undefined;
  const clear=!replay && play.outcome==='homerun' && distance>=fenceDistanceAt(play.sprayAngleDeg,play.venue);
  const title=replay ? 'REPLAY' : clear ? 'HOME RUN' : 'IN PLAY';
  const value=clear ? play.distance+' m' : play.exitVelocityKmh+' km/h    '+
    (replay ? play.distance+' m' : play.launchAngleDeg+'°');
  const label=title+' '+value;
  if (lastPanel?.label===label) return lastPanel.canvas;

  const board=document.createElement('canvas');
  board.width=640;
  board.height=84;
  const c=board.getContext('2d')!;
  c.fillStyle=clear ? '#ffc44b' : '#051e29';
  c.fillRect(0,0,640,84);
  c.textBaseline='middle';
  c.font=clear ? 'italic 900 63px Arial' : 'italic 900 44px Arial';
  c.fillStyle=clear ? '#162536' : '#ffc560';
  c.fillText(title,22,46,clear ? 385 : 235);
  c.textAlign='right';
  c.fillStyle=clear ? '#192335' : '#e2efe4';
  c.font=clear ? 'italic 900 52px Arial' : 'bold 38px Arial';
  c.fillText(value,616,44,clear ? 175 : 340);
  c.fillStyle='#0311132b';
  for(let y=0;y<84;y+=4) c.fillRect(0,y,640,1);
  lastPanel={label,canvas:board};
  return board;
}

/** Register the screen and flags to the centre-field fascia in the panorama. */
export function outfieldStand(c:Ctx,w:number,h:number,board:HTMLCanvasElement,seconds:number,
  flight?:ReturnType<typeof standLayout>) {
  const layout=flight ?? standLayout(w,h*.343);
  const center=layout.x+layout.w/2;
  const unit=layout.h/(flight ? .797 : .967);
  const top=layout.y+unit*.626;
  const width=layout.w*.286;
  c.save();
  c.drawImage(board,center-width/2,top,width,unit*(flight ? .108 : .155));
  for(const side of [-1,1]){
    const x=center+side*layout.w*.112;
    const y=top-unit*.173;
    c.fillStyle='#939eafd9';
    c.fillRect(x,y,Math.max(.68,unit*.004),unit*.159);
    const wave=seconds*3.7+side;
    const length=unit*(.107+Math.sin(wave)*.004);
    for(let i=0;i<10;i++){
      const a=i/10;
      const offset=unit*(.004+a*.009*Math.sin(a*6-wave));
      c.fillStyle=side<0 ? '#e9eced' : '#a71134';
      c.fillRect(x+a*length,y+offset,length/10+.34,unit*.061);
      c.fillStyle=side<0 ? '#173c73' : '#f8e1bc';
      c.fillRect(x+a*length,y+offset+unit*.024,length/10+.34,unit*.013);
    }
  }
  c.restore();
}

type Lens=(x:number,y:number,z:number)=>{x:number;y:number;scale:number};

export function behindMound(c:Ctx,w:number,project:Lens,defense:HTMLImageElement,
  offense:HTMLImageElement|undefined,number:number,phase:number) {
  if(defense.naturalWidth===DIAMOND_WIDTH) {
    for (const i of [6,2,3]) {
      const f=DEFENSE[i], p=project(f.x,0,f.z);
      if(p.x<-p.scale || p.x>w+p.scale) continue;
      drawAthlete(c,defense,4,p.x,p.y,p.scale*1.82,positionNumbers[i],
        defense.src.endsWith('gray-red.webp'));
    }
  }
  if (number && offense?.naturalWidth===DIAMOND_WIDTH) {
    // The runner takes a secondary lead towards third during the delivery.
    const lead=(2.15+.84*clamp((phase-.63)/.52,0,1))/Math.SQRT2;
    const p=project(-lead,0,BAGS[2].z-lead);
    drawAthlete(c,offense,154,p.x,p.y,p.scale*1.82,number,
      offense.src.endsWith('gray-red.webp'));
  }
}
