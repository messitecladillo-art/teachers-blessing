import {useEffect,useRef,useState} from 'react';
import {prefersReducedMotion} from '../../utils/motion';
import type {CSSProperties} from 'react';
import type { ExamQuestion, ExamSubmissionResult, GradingMode } from '../../types';
import { MathText } from '../MathText';

const modes: Record<GradingMode,string> = {
  choice:'选项核对',local_mismatch:'答案不匹配',choice_exact:'选项核对',text_exact:'参考答案一致',symbolic_exact:'符号代数等价满分',
  rubric_llm:'分步采分点智能阅卷',empty_zero:'未作答或无效凑字 · 0分',pending_teacher_review:'待教师人工复核',
};

export function RubricGradingReportCard({grade,question,answer,onReview,onOpenErrorBook}:{
  onOpenErrorBook?:()=>void;
  grade:ExamSubmissionResult['item_results'][number];question:ExamQuestion;answer:unknown;onReview?:(prompt:string,context:import("../../types").TutorDraftContext)=>void;
}){
  const ref=useRef<HTMLElement>(null);
  const [ready,setReady]=useState(prefersReducedMotion);
  useEffect(()=>{
    if(ready||prefersReducedMotion()){setReady(true);return}
    const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setReady(true);observer.disconnect()}},{threshold:.1});
    if(ref.current)observer.observe(ref.current);return()=>observer.disconnect();
  },[ready]);
  const pending=grade.needs_teacher_review || grade.grading_mode==='pending_teacher_review';
  const mode=grade.grading_mode;
  const steps=grade.step_scores?.length ? grade.step_scores :
    (mode==='empty_zero' || grade.correct ? question.rubric_steps?.map(r=>({
      ...r, max_points:r.points,earned_points:grade.correct?r.points:0,
      error_tag:grade.correct?undefined:'未作答或无效作答',feedback:'',comment:'',
    })) : undefined) ?? [];
  const lost=steps.filter(s=>s.earned_points<s.max_points);
  const tags=[...new Set([...(grade.error_tags||[]),...lost.flatMap(s=>s.error_tag?[s.error_tag]:[])])];
  function review(){
    const work=typeof answer==='object' && answer ? Object.entries(answer).map(([k,v])=>'第 '+(Number(k)+1)+' 问 '+v).join('；') : String(answer??'');
    onReview?.([question.stem,...(question.parts||[]).map((part,i)=>'（'+(i+1)+'）'+part.prompt)].join('\n'),{
      studentWork:work.trim().slice(0,800)||'未作答',
      lostCriteria:lost.map(s=>s.criterion).join('；')||grade.feedback,
      errorTags:tags,
    });
  }
  return <section ref={ref} data-score-ready={ready} className="ex-report" aria-label="分步采分诊断">
    <div className="ex-row">
      <b>分步采分</b><strong>{grade.earned} / {grade.max_score} 分</strong>
      <span className="ex-badge" data-mode={pending?'pending_teacher_review':mode}>
        {pending?modes.pending_teacher_review:mode?modes[mode]:'判分记录'}
      </span>
    </div>
    {steps.map((s,i)=>{
      const full=s.earned_points>=s.max_points;
      const state=full?'full':s.earned_points>0?'partial':'missed';
      return <div key={s.step_id} className="ex-step" style={{'--score-index':Math.min(i,7)} as CSSProperties} data-status={state}>
        <b><span className="ex-step-mark">{full?'✓':state==='partial'?'△':'✕'}</span> 第 {s.step_id} 步</b>
        <div><MathText text={s.criterion}/>
          {(s.comment||s.feedback) && <small><MathText text={s.comment||s.feedback||''}/></small>}
        </div>
        <div className="ex-points">+{s.earned_points} / {s.max_points} 分
          <progress max={s.max_points} value={s.earned_points} aria-label={'第 '+s.step_id+' 步得分'}/>
          {!full && <span className="ex-error">{s.error_tag||'采分依据不足'}</span>}
        </div>
      </div>;
    })}
    <div className="ex-row">
      {tags.filter(t=>!lost.some(s=>s.error_tag===t)).map(t=><span className="ex-error" key={t}>{t}</span>)}
      {!grade.correct && onReview && <button type="button" className="btn btn-primary btn-sm" onClick={review}>针对此错因进入苏格拉底复盘 →</button>}
    </div>
    <details className="ex-reference"><summary>参考答案与解析</summary>
      {question.parts?.length ? question.parts.map((part,i)=><div key={i}><b>第 {i+1} 问</b><MathText text={part.answer}/><MathText text={part.explanation}/></div>)
        : <><MathText text={question.answer}/><MathText text={question.analysis}/></>}
    </details>
    {!grade.correct && !pending && onOpenErrorBook && <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenErrorBook}>已入错题本 · 查看 →</button>}
  </section>;
}
