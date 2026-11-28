import type { Point } from '../../../shared/race';
import { crossPlane } from '../../track/lib/geometry';

/**
 * Forward crossing of the checkpoint at `target`. The gate plane faces the way
 * the run arrives: along the previous segment, not the outgoing one, so a sharp
 * turn cannot make a car miss its own gate.
 */
export function gateAxis(rules:{marks:Point[]},target:number) {
 const count=rules.marks.length;
 const gate=rules.marks[target];
 const origin=rules.marks[(target-1+count)%count];
 const dx=gate.x-origin.x, dy=gate.y-origin.y, length=Math.hypot(dx,dy)||1;
 return {x:dx/length,y:dy/length};
}

/** True when the car crossed the checkpoint between the two poses. */
export function hitGate(before:Point,after:Point,rules:{marks:Point[];width:number},target:number) {
 return !!crossPlane(before,after,rules.marks[target],gateAxis(rules,target),rules.width);
}

/**
 * The exact pose at which the car crossed the checkpoint, so the recorded run
 * replays to the same gate hits as the live race did. Returns null when there
 * was no crossing.
 */
export function gateCrossing(before:Point,after:Point,rules:{marks:Point[];width:number},target:number) {
 const cross=crossPlane(before,after,rules.marks[target],gateAxis(rules,target),rules.width);
 if(!cross)return null;
 return {x:cross.point.x,y:cross.point.y,t:cross.t};
}
