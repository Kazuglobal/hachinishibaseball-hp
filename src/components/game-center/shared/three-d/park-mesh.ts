import type { V } from './space';

export const enum Ground {
  Dirt, Bank, Stands, Board, Solid, Fence, White, Track, Rear, Tier, Sky, Wing, Fascia, Roof, Lamps,
  Landscape, Mesh, Sign, Building, Shade, Windows, Tin, Padding,
}
export type Quad=(a:V,b:V,c:V,d:V,id:Ground,color?:V,u?:number,v?:number,U?:number,V?:number)=>void;
