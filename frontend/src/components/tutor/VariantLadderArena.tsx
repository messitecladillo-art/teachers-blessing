import { useEffect, useRef, useState } from 'react';
import type { TutorSolution } from '../../types';
import { MathText } from '../MathText';

type Variant=TutorSolution['variants'][number];
function letter(s:string){return s.trim().match(/^([A-F])(?:[.、:：\s)）]|$)/i)?.[1]?.toUpperCase();}
export function VariantLadderArena({variants,title,onSave,onOpenBook,saved}:{
  variants:Variant[];title:string;onSave:(v:Variant,index:number,answer:string)=>Promise<void>;
  onOpenBook:()=>void;saved:(v:Variant)=>boolean;
}){
  const [answers,setAnswers]=useState<Record<number,string>>({});
  const [results,setResults]=useState<Record<number,boolean>>({});
  const [saving,setSaving]=useState<number|null>(null);
  const [error,setError]=useState('');
  const [stored,setStored]=useState<Record<number,boolean>>({});
  const refs=useRef<(HTMLElement|null)[]>([]);
  const [active,setActive]=useState(0);
  useEffect(()=>{setAnswers({});setResults({});setStored({});setActive(0);setError('')},[variants]);
  const list=variants.slice(0,3);
  function go(i:number){setActive(i);refs.current[i]?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'nearest'});}
  return <section className="paper-folio variant-arena" aria-label="变式闯关台">
    <h3 className="serif-heading">{title}、三级认知梯度变式闯关</h3>
    <div className="learning-row variant-nav">
      {list.map((v,i)=><button type="button" key={i} aria-pressed={active===i} onClick={()=>go(i)}>
        {results[i]===true?'✓':results[i]===false?'△':'○'} L{i+1} {['基础巩固','变式进阶','综合与迁移'][i]}
      </button>)}
      <small>已攻克 {Object.values(results).filter(Boolean).length} / {list.length} 关</small>
    </div>
    {list.map((v,i)=><article key={i} className="variant-task" ref={el=>{refs.current[i]=el}} data-level={i+1}>
      <div className="learning-row"><b>L{i+1} · {v.tier}</b><small>{results[i]===true?'已攻克':results[i]===false?'等待重做':'待挑战'}</small></div>
      <MathText text={v.question}/>
      {v.options?.length ? <div className="variant-options">{v.options.map((opt,oi)=>
        <button key={oi} type="button" data-outcome={results[i]!=null ? ((letter(v.answer)?letter(opt)===letter(v.answer):opt===v.answer)?'correct':answers[i]===opt?'wrong':undefined):undefined} aria-pressed={answers[i]===opt} disabled={results[i]!=null}
          onClick={()=>{setActive(i);setAnswers(a=>({...a,[i]:opt}))}}><MathText text={opt}/></button>)}</div>:
        <textarea className="textarea" aria-label={'L'+(i+1)+' 作答'} value={answers[i]||''} readOnly={results[i]!=null} onChange={e=>setAnswers(a=>({...a,[i]:e.target.value}))}/>}
      {results[i]==null ? <button type="button" className="btn btn-primary btn-sm" disabled={!answers[i]?.trim()} onClick={()=>{
        const expected=letter(v.answer);
        const correct=expected ? letter(answers[i])===expected : answers[i].replace(/[\s$]/g,'')===v.answer.replace(/[\s$]/g,'');
        setResults(r=>({...r,[i]:correct}));setActive(i);
      }}>提交检验</button>:<div className={results[i]?'callout-verified':'callout-warn'} role="status">
        <b>{results[i]?'✓ 回答正确':'△ 先看解析，再试一次'}</b>
        {!results[i] && <MathText text={'正确答案　'+v.answer}/>}
        <MathText text={v.explanation}/>
        <div className="learning-row">
          {results[i] && i<list.length-1 && <button type="button" className="btn btn-surface btn-sm" onClick={()=>go(i+1)}>挑战下一关 →</button>}
          <button type="button" className="btn btn-surface btn-sm" onClick={()=>{setResults(r=>{const n={...r};delete n[i];return n});setAnswers(a=>({...a,[i]:''}))}}>重新作答</button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={saving!==null} onClick={async()=>{
            if(saved(v)||stored[i]){onOpenBook();return;}
            setSaving(i);setError('');
            try{await onSave(v,i,answers[i]);setStored(s=>({...s,[i]:true}));}
            catch(e){setError(e instanceof Error?e.message:'收录失败，请重试');}
            finally{setSaving(null);}
          }}>{saved(v)||stored[i]?'已入错题本 · 查看':saving===i?'收录中…':'收入错题本'}</button>
        </div>
      </div>}
    </article>)}
    {error && <p role="alert" className="callout-danger">{error}</p>}
  </section>;
}
