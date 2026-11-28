import type { Point, Surface, TrackRules } from '../../../shared/race';
import { closest } from '../../track/lib/geometry';

const roadSurface=(rules:TrackRules,index:number):Surface=>
 rules.gravel.includes(index)?'gravel':'tarmac';

export function surfaceAt(rules:TrackRules,p:Point):Surface {
 const {index,distance}=closest(p,rules);
 if(distance>rules.width)return 'grass';
 return roadSurface(rules,index);
}
