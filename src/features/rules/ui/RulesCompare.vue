<script setup lang="ts">
import { computed } from 'vue';
import { BadgeCheck,BadgeX,ChevronRight,ArrowRight } from 'lucide-vue-next';
import type { Admission, Board, RulesComparison, Run, SegmentDiff, Track } from '../../../shared/race';
import { formatTime } from '../../timing';
import { rulesSummary,stateLabel,verdictLabel } from '../model/labels';

const props=defineProps<{
 track:Track;
 board:Board;
 oldRun:Run|null;
 newRun:Run|null;
 comparison:RulesComparison;
 admission:Admission|null;
}>();
const emit=defineEmits<{ promote:[]; replay:[] }>();

const oldRules=computed(()=>props.oldRun?.rules??props.track.legacy);
const oldSummary=computed(()=>rulesSummary(oldRules.value));
const newSummary=computed(()=>rulesSummary(props.track));

const blocking=computed(()=>props.comparison.reasons.filter(reason=>
 reason.severity==='block'&&reason.code!=='branch-gate-changed'));
const unretained=computed(()=>props.comparison.segments.filter(diff=>diff.state==='unretained'));
const resolvedGates=computed(()=>props.comparison.reasons.filter(reason=>
 reason.code==='branch-gate-changed'&&props.admission?.eligible));
const unconfirmedGates=computed(()=>props.comparison.reasons.filter(reason=>
 reason.code==='branch-gate-changed'&&!props.admission?.eligible));
const clean=computed(()=>!blocking.value.length&&!unconfirmedGates.value.length);
const notes=computed(()=>props.comparison.reasons.filter(reason=>reason.severity==='note'));
const gateDiffs=computed(()=>props.comparison.segments.filter(diff=>diff.state==='gate'));

const verdictOf=(diff:SegmentDiff)=>verdictLabel(diff);
const stateOf=(diff:SegmentDiff)=>stateLabel(diff);

const admissionReasons=computed(()=>{
 if(!props.admission)return [];
 if(props.admission.eligible)return [];
 return props.admission.reasons.filter(reason=>reason.severity==='block');
});
const segmentChecks=computed(()=>props.admission?.segments??[]);
const canPromote=computed(()=>!!props.admission?.eligible&&!!props.oldRun);
</script>

<template>
<section class="rules" aria-label="规则变更对照">
 <header class="rules-head">
  <div>
   <strong>规则对照</strong>
   <span class="muted">按 {{track.name}} 的新规则重核旧成绩</span>
  </div>
  <div class="pills">
   <span class="pill">旧 <b>{{oldSummary.id}}</b></span>
   <ArrowRight :size="14" />
   <span class="pill new">新 <b>{{newSummary.id}}</b></span>
  </div>
 </header>

 <div class="grid">
  <div class="conditions">
   <h3>旧成绩的赛前条件</h3>
   <dl>
    <dt>成绩</dt><dd data-testid="old-time">{{oldRun?formatTime(oldRun.time):'—'}}</dd>
    <dt>赛道路宽</dt><dd>{{oldSummary.width}} px</dd>
    <dt>当时路面</dt><dd>{{oldSummary.gravel}}</dd>
    <dt>当时门位</dt><dd>{{oldSummary.gates}}</dd>
   </dl>
   <h3>新规则的赛前条件</h3>
   <dl>
    <dt>赛道路宽</dt><dd>{{newSummary.width}} px</dd>
    <dt>路面</dt><dd>{{newSummary.gravel}}</dd>
    <dt>门位</dt><dd>{{newSummary.gates}}</dd>
    <dt>新榜最佳</dt><dd data-testid="new-time">{{newRun?formatTime(newRun.time):'—'}}</dd>
   </dl>
  </div>

  <div class="segments">
   <h3>对应区间</h3>
   <ol class="seg-list">
    <li v-for="diff in comparison.segments" :key="diff.index" :data-state="diff.state" :data-index="diff.index">
     <span class="seg-index">{{diff.index+1}}</span>
     <span class="seg-state" :class="diff.state">{{stateOf(diff)}}</span>
     <span class="seg-verdict" :class="{ok:diff.comparable,bad:diff.blocked,warn:diff.conditional}">{{verdictOf(diff)}}</span>
     <ul v-if="diff.changes.length" class="seg-changes">
      <li v-for="(change,i) in diff.changes" :key="i">{{change.detail}}</li>
     </ul>
     <p v-for="(reason,i) in diff.reasons" :key="'r'+i" class="reason" :class="reason.severity">{{reason.text}}</p>
    </li>
   </ol>
  </div>
 </div>

 <div class="why" aria-label="不能认同的原因">
  <h3>不能认同的原因</h3>
  <p v-if="clean&&!unretained.length" class="muted good">没有硬性阻断；{{gateDiffs.length?'分支门变更的区间以回放判定为准。':'所有沿用区间仍可直接比较。'}}</p>
  <ul v-if="blocking.length">
   <li v-for="(reason,i) in blocking" :key="i" class="reason block">
    <BadgeX :size="14" /> {{reason.text}}
   </li>
  </ul>
  <p v-for="diff in unretained" :key="'u'+diff.index" class="reason block">
   <BadgeX :size="14" /> 第 {{diff.index+1}} 段未列为沿用区间：旧成绩覆盖该段，不能作为整圈转入新榜。
  </p>
  <p v-for="(reason,i) in resolvedGates" :key="'g'+i" class="reason ok-line">
    <BadgeCheck :size="14" /> 分支门变更已由回放确认：{{reason.text.replace('旧成绩不能直接沿用','旧成绩的实际路线符合新门位')}}
  </p>
  <p v-for="(reason,i) in unconfirmedGates" :key="'u'+i" class="reason block">
    <BadgeX :size="14" /> {{reason.text}}
  </p>
  <p v-for="(note,i) in notes" :key="'n'+i" class="reason note">{{note.text}}</p>
  <p v-if="gateDiffs.length" class="muted">分支门变更：{{gateDiffs.map(d=>d.index+1).join('、')}} 号区间只改门位；只有回放确认真实路线后才进入新榜。</p>
 </div>

 <div class="admission">
  <h3>回放校验</h3>
  <p v-if="!oldRun" class="muted">还没有旧成绩。</p>
  <template v-else-if="admission">
   <p class="verdict">
    <BadgeCheck v-if="admission.eligible" :size="16" class="good" />
    <BadgeX v-else :size="16" class="bad" />
    {{admission.eligible?'完整执行新规则，可进入新榜':'不能进入新榜'}}
   </p>
   <ul v-if="admissionReasons.length">
    <li v-for="(reason,i) in admissionReasons" :key="i" class="reason block">{{reason.text}}</li>
   </ul>
   <p class="muted">
    {{admission.fresh?'本圈按当前规则记录':'旧成绩按当时条件回放'}}：{{admission.actual.complete?'走完全部检查点':'未走完'}}；
    按新规则回放：{{admission.current.complete?'走完全部检查点':'未走完'}}，门{{admission.current.gates.length===0?'无':admission.current.gates.every(g=>g.ok)?'全部符合':'有不符合'}}。
   </p>
   <ul class="seg-checks" v-if="segmentChecks.length">
    <li v-for="check in segmentChecks" :key="check.index" :class="{ok:check.reasons.length===0,bad:check.reasons.length>0}">
     沿用区间 {{check.index+1}}：入口{{check.entry?'一致':'不符'}} · 方向{{check.direction?'一致':'不符'}}
    </li>
   </ul>
   <div class="actions">
    <button type="button" :disabled="!canPromote" @click="emit('promote')">
     <BadgeCheck :size="15" />转入新榜
    </button>
    <button type="button" @click="emit('replay')"><ChevronRight :size="15" />{{oldRun?.rules&&oldRun.rules.revision===track.revision?'重跑当前规则':'按旧条件回放'}}</button>
   </div>
  </template>
 </div>
</section>
</template>

<style scoped>
.rules{display:grid;gap:10px;background:#1f3b37;border:1px solid #4d6f66;border-radius:6px;padding:10px 12px;font-size:13px;}
.rules-head{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;}
.rules-head strong{font-size:14px;}
.muted{color:#9fbcb2;font-weight:400;margin-left:6px;font-size:12px;}
.pills{display:flex;align-items:center;gap:6px;color:#9fbcb2;}
.pill{border:1px solid #5c7f74;border-radius:999px;padding:1px 8px;}
.pill.new{border-color:#93caba;color:#bef0e0;}
.pill b{font-weight:600;}
.grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr);gap:12px;}
h3{margin:0 0 4px;font-size:12px;color:#b4d8c9;letter-spacing:.04em;}
dl{display:grid;grid-template-columns:auto 1fr;gap:2px 8px;margin:0 0 8px;}
dt{color:#8fb0a5;font-size:12px;}
dd{margin:0;font-variant-numeric:tabular-nums;}
.seg-list{list-style:none;margin:0;padding:0;display:grid;gap:4px;max-height:210px;overflow:auto;}
.seg-list>li{display:grid;grid-template-columns:22px auto 1fr;gap:4px 6px;align-items:baseline;padding:3px 0;border-bottom:1px dashed #3d5b53;}
.seg-index{color:#8fb0a5;font-variant-numeric:tabular-nums;}
.seg-state{font-weight:600;}
.seg-state.same{color:#c8d8cf;}.seg-state.paint{color:#e0c07a;}.seg-state.gate{color:#8ec7e8;}
.seg-state.changed,.seg-state.removed{color:#ff9a83;}.seg-state.new{color:#b8a4ec;}.seg-state.unretained{color:#d6a2a2;}
.seg-verdict{font-size:12px;color:#9fbcb2;justify-self:end;}
.seg-verdict.ok{color:#93caba;}.seg-verdict.bad{color:#ff9a83;}.seg-verdict.warn{color:#8ec7e8;}
.seg-changes{grid-column:1/-1;margin:0;padding-left:24px;color:#9fbcb2;font-size:12px;}
.reason{grid-column:1/-1;margin:2px 0 0;font-size:12px;line-height:1.45;}
.reason.block{color:#ffb2a2;display:flex;gap:5px;align-items:flex-start;}
.reason.warn{color:#e0c07a;}
.reason.note{color:#9fbcb2;}
.why ul{list-style:none;margin:0;padding:0;display:grid;gap:3px;}
.good{color:#93caba;}.bad{color:#ff9a83;}
.reason.ok-line{color:#93caba;display:flex;gap:5px;align-items:flex-start;}
.admission{display:grid;gap:5px;border-top:1px solid #3d5b53;padding-top:8px;}
.verdict{display:flex;align-items:center;gap:6px;margin:0;font-weight:600;}
.seg-checks{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:4px 12px;font-size:12px;}
.seg-checks .ok{color:#93caba;}.seg-checks .bad{color:#ff9a83;}
.actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:2px;}
@media(max-width:560px){.grid{grid-template-columns:1fr;}}
</style>
