import type { V } from './space';

export const enum Ground {
  // Keep IDs stable across the venue-specific GLSL material functions.
  Dirt, Bank, Stands, Board, Solid, Fence, White, Track, Rear, Tier, Sky, Wing, Fascia, Roof, Lamps,
  Landscape, Mesh, Sign, Building, Shade, Windows, Tin, Padding,
  Terrace, Street, City, Ivy, Solar,
}
export type Quad=(a:V,b:V,c:V,d:V,id:Ground,color?:V,u?:number,v?:number,U?:number,V?:number)=>void;
