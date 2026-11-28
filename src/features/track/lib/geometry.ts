import type { Point } from '../../../shared/race';

/** Polyline helpers shared by the timing replay and the circuit drawing. */
export const segments=(rules:{marks:Point[]})=>
 rules.marks.map((a,i)=>({a,b:rules.marks[(i+1)%rules.marks.length],i}));

export interface Frame {
 a:Point;
 b:Point;
 length:number;
 direction:Point;
 left:Point;
}

export function frame(rules:{marks:Point[]},index:number):Frame {
 const count=rules.marks.length;
 const a=rules.marks[index], b=rules.marks[(index+1)%count];
 const dx=b.x-a.x, dy=b.y-a.y, length=Math.hypot(dx,dy)||1;
 const direction={x:dx/length,y:dy/length};
 return {a,b,length,direction,left:{x:-direction.y,y:direction.x}};
}

export interface Projection {
 index:number;
 /** Clamped position along the segment, 0–1. */
 param:number;
 /** Unclamped offset along the segment in pixels. */
 along:number;
 distance:number;
 lateral:number;
 point:Point;
}

export function closestOnSegment(point:Point,rules:{marks:Point[]},index:number):Projection {
 const f=frame(rules,index);
 const raw=((point.x-f.a.x)*f.direction.x+(point.y-f.a.y)*f.direction.y)/f.length;
 const param=Math.max(0,Math.min(1,raw));
 const foot={x:f.a.x+f.direction.x*f.length*param,y:f.a.y+f.direction.y*f.length*param};
 return {index,param,along:raw*f.length,distance:Math.hypot(point.x-foot.x,point.y-foot.y),
  lateral:(point.x-f.a.x)*f.left.x+(point.y-f.a.y)*f.left.y,point:foot};
}

export function closest(point:Point,track:{marks:Point[]}):Projection {
 let best=closestOnSegment(point,track,0);
 for(const {i} of segments(track)) {
  const hit=closestOnSegment(point,track,i);
  if(hit.distance<best.distance)best=hit;
 }
 return best;
}

export interface Cross {
 point:Point;
 /** Fraction of the `before → after` pair at which the crossing happens. */
 t:number;
 /** Signed offset of the crossing from the pole along the gate line. */
 lateral:number;
}

/**
 * Forward crossing of the gate plane. The plane passes through `pole` and is
 * perpendicular to `axis`, the direction of travel. `limit` bounds how far from
 * the pole the crossing may be, measured along the gate line.
 */
export function crossPlane(before:Point,after:Point,pole:Point,axis:Point,limit=Infinity):Cross|null {
 const from=(before.x-pole.x)*axis.x+(before.y-pole.y)*axis.y;
 const to=(after.x-pole.x)*axis.x+(after.y-pole.y)*axis.y;
 if(from>=0||to<0)return null;
 const t=-from/(to-from);
 const point={x:before.x+(after.x-before.x)*t,y:before.y+(after.y-before.y)*t};
 const lateral=(point.x-pole.x)*-axis.y+(point.y-pole.y)*axis.x;
 if(Math.abs(lateral)>limit)return null;
 return {point,t,lateral};
}
