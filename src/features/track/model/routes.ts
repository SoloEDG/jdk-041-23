import type { Point, Track, TrackRules } from '../../../shared/race';

const rules=(
 revision:string,
 label:string,
 marks:Point[],
 width:number,
 gravel:number[],
 paint:string[],
 branchGates:TrackRules['branchGates'],
 retained:number[]|null
):TrackRules=>({revision,label,marks,width,gravel,paint,branchGates,retained});

const paintFor=(count:number,overrides:Record<number,string>={})=>
 Array.from({length:count},(_,index)=>overrides[index]??'#a8b6a3');

// 松谷：第 6 段只改涂装，仍可直接比较；第 4 段新增分支门，旧成绩从另一侧绕过。
const valleyLegacy=rules('valley-1','旧规则',
 [{x:220,y:320},{x:630,y:320},{x:710,y:220},{x:602,y:104},{x:250,y:105},{x:120,y:220}],
 38,[2,3],paintFor(6),[],null);
const valleyCurrent=rules('valley-2','新规则',
 valleyLegacy.marks,38,[2,3],paintFor(6,{5:'#e0a45b'}),
 [{segment:3,along:.35,offset:-14,span:17,label:'石门'}],
 [0,1,2,3,4,5]);

// 北岭：第 7 段只改涂装；第 2 段新增分支门；第 6 个标记点横向移动，第 5、6 段入口改变。
const ridgeLegacy=rules('ridge-1','旧规则',
 [{x:225,y:330},{x:595,y:330},{x:700,y:263},{x:585,y:140},{x:374,y:211},{x:230,y:92},{x:110,y:223}],
 33,[0,2,4],paintFor(7),[],null);
const ridgeCurrent=rules('ridge-2','新规则',
 [{x:225,y:330},{x:595,y:330},{x:700,y:263},{x:585,y:140},{x:374,y:211},{x:240,y:96},{x:110,y:223}],
 33,[0,2,4],paintFor(7,{6:'#79c8de'}),
 [{segment:1,along:.55,offset:12,span:18,label:'东岔门'}],
 [0,1,2,3,4,5,6]);

// 石门岭：线形和门位都没变，只有第 3 段重新铺成碎石；新规则只保留第 2、4 段
// 作直接比较，其余区间旧成绩不作对照。
const passLegacy=rules('pass-1','旧规则',
 [{x:210,y:330},{x:520,y:330},{x:700,y:250},{x:600,y:120},{x:360,y:120},{x:230,y:250}],
 34,[0,4],paintFor(6),[],null);
const passCurrent=rules('pass-2','新规则',
 passLegacy.marks,34,[0,3,4],paintFor(6),
 [],[1,3]);

export const tracks:Track[]=[
 {...valleyCurrent,id:'valley',name:'松谷环线',legacy:valleyLegacy},
 {...ridgeCurrent,id:'ridge',name:'北岭碎石场',legacy:ridgeLegacy},
 {...passCurrent,id:'pass',name:'石门岭',legacy:passLegacy}
];

export function spawn(track:{marks:Point[]}) {
 const [a,b]=track.marks;
 return {...a,angle:Math.atan2(b.y-a.y,b.x-a.x),speed:0};
}
