import type { ExamQuestion } from '../../types';
import { IconShieldLock } from '../EduIcons';
import './exam.css';

const levels = ['基础','中档','拔高','未标注'];
export function ExamBlueprintBalanceBar({questions}:{questions:ExamQuestion[]}) {
  const groups = new Map<string, {count:number; points:number}>();
  const counts = [0,0,0,0];
  let total=0, verified=0, weighted=0, weight=0;
  for(const q of questions){
    const type=(q.type || '其他').replace(/题$/,'') || '其他';
    const group=groups.get(type) ?? {count:0,points:0};
    const pts=Number(q.score)||0;
    group.count++;
    group.points+=pts;
    groups.set(type,group);
    total+=pts;
    const v=q.verification;
    if(v?.verification_tier==='symbolic_verified' || (!v?.verification_tier && v?.status==='verified')) verified++;
    const label=String(q.difficulty ?? '');
    const raw=label.match(/(?:^|[（(\s])([01](?:\.\d+)?)(?=$|[）)\s])/);
    const value=raw ? Number(raw[1]) : undefined;
    const index=/基础|简单|容易/.test(label)?0:/中档|中等|适中|进阶/.test(label)?1:/拔高|压轴|难|综合/.test(label)?2:
      value==null?3:value>=.8?0:value>=.55?1:2;
    counts[index]++;
    if(index!==3){
      weighted+=pts*(value!=null && value<=1?value:[.85,.65,.4][index]);
      weight+=pts;
    }
  }
  return <section className="ex-balance no-print" aria-label="试卷结构与难度">
    <div className="ex-row">
      <strong>总分 {Number(total.toFixed(2))}</strong>
      {[...groups].map(([type,g])=><span key={type}>{type} {g.count}题 · {Number(g.points.toFixed(2))}分</span>)}
      <b className="ex-shield"><IconShieldLock size={15}/>符号核验 {verified}/{questions.length} 题</b>
    </div>
    <div className="ex-row">
      <div className="ex-scale">{counts.map((n,i)=>n>0 && <i key={i} style={{flexGrow:n,background:'var(--level'+i+')'}}/>)}</div>
      {levels.map((name,i)=>i===3 && !counts[i]?null:<span key={name}><i style={{background:'var(--level'+i+')'}}/>{name} {Math.round(counts[i]*100/(questions.length||1))}%</span>)}
      <span title="按分值加权。无系数时基础、中档、拔高分别估为 0.85、0.65、0.40，未标注不计。">预估难度系数 {weight?(weighted/weight).toFixed(2):'—'}</span>
    </div>
  </section>;
}
