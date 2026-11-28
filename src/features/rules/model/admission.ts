import type { Admission, Reason, Run, Track } from '../../../shared/race';
import { compareRules, sameRules } from '../lib/compare';
import { checkSegments, validateRun } from './validate';

const dedupe=(reasons:Reason[])=>{
 const seen=new Set<string>();
 return reasons.filter(reason=>{
  const key=reason.code+'/'+reason.segment+'/'+reason.text;
  if(seen.has(key))return false;
  seen.add(key);
  return true;
 });
};

/**
 * Decide whether a run may enter the new board.
 *
 * `actual` replays under the conditions really in force when the run started,
 * which is how an old result is checked against the rules it was set under.
 * `current` replays under today's rules.
 *
 * A result only enters the new board when it fully executed those rules: every
 * checkpoint in order and every branch gate on the required side.
 *
 * For an old result the lap is only the same lap when every interval survived
 * as the same interval and is still accepted for comparison. A repaint does not
 * change that. A moved branch gate does not change the interval, but it changes
 * which branch qualifies, so only the replay can decide. A changed entry, exit,
 * surface or width, a dropped/added interval, or an interval the new rules do
 * not retain, all mean the old total cannot stand as a lap of the new course:
 * a sum that skips an interval is not a lap.
 */
export function admitRun(run:Run,track:Track):Admission {
 const recorded=run.rules??track.legacy;
 const comparison=compareRules(recorded,track);
 const actual=validateRun(run,recorded);
 const current=validateRun(run,track);
 const segments=checkSegments(run,track,comparison.segments);
 const fresh=sameRules(recorded,track);

 const keptStates=new Set(['same','paint','gate']);
 const sameLap=fresh||comparison.segments.every(diff=>keptStates.has(diff.state));
 const segmentsOk=segments.every(check=>check.reasons.length===0);

 const intervalReasons:Reason[]=[];
 if(!fresh) {
  for(const diff of comparison.segments) {
   if(keptStates.has(diff.state))continue;
   const detail=diff.changes.find(change=>change.kind!=='paint')?.detail;
   const notRetained=diff.state==='unretained';
   intervalReasons.push({code:notRetained?'interval-not-retained':'interval-changed',segment:diff.index,
    severity:'block',
    text:notRetained
     ? `第 ${diff.index+1} 段未被新规则保留，旧成绩覆盖它，不能作为整圈转入新榜`
     : `沿用整圈不可行：${detail??diff.reasons.find(reason=>reason.severity==='block')?.text??'第 '+(diff.index+1)+' 段不是同一区间'}`});
  }
 }

 const reasons=dedupe([
  ...intervalReasons,
  ...current.reasons,
  ...segments.flatMap(check=>check.reasons)
 ]);
 const eligible=current.ok&&segmentsOk&&sameLap&&(fresh||segments.length>0);
 return {run,recorded,comparison,actual,current,segments,fresh,eligible,reasons};
}
