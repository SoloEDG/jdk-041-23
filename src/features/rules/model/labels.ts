import type { BranchGate, SegmentDiff, Surface, TrackRules } from '../../../shared/race';

export const surfaceName=(surface:Surface|null)=>surface==='gravel'?'碎石':surface==='tarmac'?'柏油':surface==='grass'?'草地':'—';

export const gateSummary=(gate:BranchGate)=>
 `${gate.label}・第 ${Math.round(gate.along*100)}% 处${gate.offset>=0?'左':'右'}偏 ${Math.abs(gate.offset)}（±${gate.span}）`;

export const rulesSummary=(rules:TrackRules)=>{
 const gravel=rules.gravel.length?rules.gravel.map(index=>index+1).join('、'):'无';
 const gates=rules.branchGates.length?rules.branchGates.map(gateSummary).join('；'):'无';
 return {width:rules.width,gravel,gates,revision:rules.label,id:rules.revision};
};

export const stateLabel=(diff:SegmentDiff)=>{
 switch(diff.state) {
  case 'same':return '未变';
  case 'paint':return '仅改涂装';
  case 'gate':return '分支门改变';
  case 'changed':return '不是同一区间';
  case 'removed':return '已移除';
  case 'new':return '新增区间';
  case 'unretained':return '未列为沿用';
 }
};

export const verdictLabel=(diff:SegmentDiff)=>{
 if(diff.state==='removed'||diff.state==='new'||diff.state==='changed')return '不可对照';
 if(diff.state==='unretained')return '不作对照';
 if(diff.state==='gate')return '需回放确认';
 return '可直接比较';
};
