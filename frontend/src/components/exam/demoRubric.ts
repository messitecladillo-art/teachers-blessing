import type { ExamQuestion, ExamRecord, GradingMode, RubricStep, StepScoreItem } from '../../types';

const logQuestion: ExamQuestion = {
  id:'log-parameter',type:'解答题',score:10,difficulty:'拔高 (0.52)',options:[],
  stem:'已知函数 $f(x)=\\ln x-ax$，其中 $a\\in\\mathbb R$。写出定义域，求导，并分类讨论单调区间。',
  knowledge_point:'含参对数函数的单调性',
  intent:'检查定义域、导数与参数临界点。',
  answer:"$x>0$，$f'(x)=\\frac{1-ax}{x}$。当 $a\\le 0$ 时在 $(0,+\\infty)$ 递增。当 $a>0$ 时在 $(0,1/a)$ 递增，在 $(1/a,+\\infty)$ 递减。",
  analysis:'对数真数为正，导数符号由 $1-ax$ 决定。只有 $a>0$ 时，驻点 $1/a$ 才在定义域内。',
  verification:{status:'needs_review',verification_tier:'needs_review',badge:'示范题 · 待教师复核'},
  rubric_steps:[
    {step_id:1,criterion:'确定定义域 $x>0$',key_expr:'x>0',points:2,common_error_tag:'漏判定义域'},
    {step_id:2,criterion:"求导 $f'(x)=\\frac{1-ax}{x}$",key_expr:'(1-ax)/x',points:3,common_error_tag:'求导计算失误'},
    {step_id:3,criterion:'分 $a\\le 0$ 与 $a>0$ 两种情况写出单调区间',points:5,common_error_tag:'参数临界点漏讨论'},
  ],
};

function rubric(q:ExamQuestion):RubricStep[]{
  if(q.rubric_steps?.length)return q.rubric_steps;
  if(q.parts?.length)return q.parts.map((p,i)=>({
    step_id:i+1,criterion:p.prompt,key_expr:p.answer,points:p.points,common_error_tag:'第 '+(i+1)+' 问结论待核对',
  }));
  if(q.id==='q3' && q.stem.includes('3x^2 + 2'))return [
    {step_id:1,criterion:"求导 $f'(x)=3x(x-2)$",points:4,common_error_tag:'求导计算失误'},
    {step_id:2,criterion:'按驻点 $0,2$ 写出三段单调区间',points:6,common_error_tag:'区间划分有误'},
    {step_id:3,criterion:'极大值 $2$ 与极小值 $-2$',points:5,common_error_tag:'极值判定有误'},
  ];
  if(q.id==='q4' && q.stem.includes('ax^2 + x'))return [
    {step_id:1,criterion:"求导 $g'(x)=3x^2+2ax+1$",points:4,common_error_tag:'求导计算失误'},
    {step_id:2,criterion:'导数恒非负，判别式 $4a^2-12\\le 0$',points:6,common_error_tag:'判别式条件遗漏'},
    {step_id:3,criterion:'求出 $a\\in[-\\sqrt{3},\\sqrt{3}]$',points:5,common_error_tag:'参数范围或端点有误'},
  ];
  return [{step_id:1,criterion:'核对本题结论与必要条件',key_expr:q.answer,points:q.score,common_error_tag:'结论待核对'}];
}

export function prepareSampleExams(records:Record<string,unknown>[]){
  for(const entry of records){
    const record=entry as unknown as ExamRecord;
    if(record.edit_count || !record.exam?.questions)continue;
    const qs=record.exam.questions;
    if(record.id==='exam_showcase_01' && qs.length===4 && !qs.some(q=>q.id===logQuestion.id)){
      qs.push(structuredClone(logQuestion));
      record.exam.total_score=qs.reduce((sum,q)=>sum+q.score,0);
    }
    for(const q of qs)if(!q.options?.length && !q.rubric_steps?.length)q.rubric_steps=rubric(q);
  }
  return records;
}

function normalize(s:string){
  return s.replace(/\\(?:left|right|cdot|times)/g,'').replace(/[\s$*·×]/g,'')
    .replace(/\\(?:d?frac)\{([^{}]+)\}\{([^{}]+)\}/g,(_,n,d)=>(n.length>1?'('+n+')':n)+'/'+d)
    .replace(/\\leq?|<=/g,'≤').replace(/\\geq?|>=/g,'≥').replace(/\\infty/g,'∞')
    .replace(/\\sqrt/g,'√').replace(/[{}]/g,'').replace(/[′’]/g,"'").replace(/−/g,'-')
    .replace(/（/g,'(').replace(/）/g,')').replace(/，/g,',').replace(/²/g,'^2').replace(/＝/g,'=');
}

// Use explicit evidence for the demo templates. Never assign points based on answer length.
function evidence(q:ExamQuestion,s:string):number[]|undefined{
  if(q.stem===logQuestion.stem){
    const domain=/(?:^|[^a-z])x>0(?![\d.])|定义域(?:为|是|:|：)?\(0,\+?∞\)/i.test(s);
    const derivative=/(?:^|[^0-9a-z+-])(?:\(1-(?:ax|xa)\)\/x|1\/x-a)(?![a-z0-9+^/-])/i.test(s);
    const first=/a≤0(?![\d.])[^a。;；]{0,36}(?:递增|增函数|单增)/.test(s);
    const second=s.split(/a>0(?![\d.])/)[1]?.split(/a≤0/)[0] || '';
    const inc=/\(0,1\/a\)[上内为单调]*(?:递增|增函数|单增)|(?:递增|单增|增区间)[区间为是:：在]*\(0,1\/a\)/.test(second);
    const dec=/\(1\/a,\+?∞\)[上内为单调]*(?:递减|减函数|单减)|(?:递减|单减|减区间)[区间为是:：在]*\(1\/a,\+?∞\)/.test(second);
    return [Number(domain),Number(derivative),((first?2:0)+(inc?1.5:0)+(dec?1.5:0))/5];
  }
  if(q.id==='q3' && q.stem.includes('3x^2 + 2'))return [
    Number(/3x(?:\^2-6x|\(x-2\))(?![+\-\d])/.test(s)),
    Number(/递增|增区间/.test(s)&&/递减|减区间/.test(s)&&/[(\[]-1,0/.test(s)&&s.includes('2,3')&&s.includes('0,2')),
    Number(/极大值[^。；]{0,9}2/.test(s)&&/极小值[^。；]{0,9}-2/.test(s)),
  ];
  if(q.id==='q4' && q.stem.includes('ax^2 + x'))return [
    Number(/3x\^2\+2ax\+1(?!\d)/.test(s)),Number(/4a\^2-12≤0|a\^2≤3/.test(s)),Number(s.includes('[-√3,√3]')||s.includes('-√3≤a≤√3')),
  ];
}

export function gradeWritten(q:ExamQuestion,raw:unknown,match:(a:string,b:string)=>boolean){
  const maxPts=Number(q.score || 5);
  const values=typeof raw==='object' && raw!==null ? raw as Record<string,unknown> : {'0':raw};
  const answers=(q.parts?.length?q.parts:[null]).map((_,i)=>String(values[String(i)]??'').trim());
  const invalid=(s:string)=>!s || /^(.)\1{2,}$/u.test(s.replace(/\s/g,'')) || /^(?:不会|不知道|略|不懂|随便|没学过)[。！!]*$/.test(s);
  const clean=answers.map(v=>invalid(v)?'':v);
  const text=normalize(clean.join(' '));
  const steps=rubric(q);
  const rawTotal=steps.reduce((n,r)=>n+Number(r.points),0)||maxPts;
  const correctAnswer=q.answer || q.parts?.map(p=>p.answer).join('；') || '';
  const expected=clean.map((_,i)=>q.parts?.[i]?.answer??correctAnswer);
  const literal=clean.every((v,i)=>v && normalize(v)===normalize(expected[i]));
  const exact=literal || clean.every((v,i)=>v && match(v,expected[i]));
  const hits=evidence(q,text);
  const meaningful=exact || hits?.some(Boolean) || /定义域|求导|导数|递增|递减|极值|单调|函数|区间|判别式|[=<>≤≥√∞∪∈]|^[+-]?\d+(?:\.\d+)?$|[0-9a-z][+^/-][0-9a-z]/i.test(text);
  const empty=!text || !meaningful;
  const ratios=steps.map((r,i)=>{
    if(empty)return 0;
    if(exact)return 1;
    if(q.parts?.length)return Number(Boolean(clean[i] && match(clean[i],q.parts[i]?.answer||'')));
    if(hits)return hits[i]??0;
    return Number(Boolean(r.key_expr && normalize(r.key_expr)===text));
  });
  const step_scores:StepScoreItem[]=steps.map((r,i)=>{
    const max_points=Math.round(maxPts*r.points/rawTotal*100)/100;
    const earned_points=Math.round(ratios[i]*max_points*100)/100;
    const status=ratios[i]===1?'full':ratios[i]?'partial':'missed';
    return {step_id:r.step_id,criterion:r.criterion,max_points,earned_points,status,
      comment:empty?'未找到有效作答。':status==='full'?'与参考要点一致。':status==='partial'?'已写出部分区间，请补全另一种情形。':'未匹配到该步骤，请对照标准检查。',
      error_tag:status==='full'?undefined:empty?'未作答或无效作答':r.common_error_tag||'采分依据不足'};
  });
  const earned=Math.min(maxPts,Math.round(step_scores.reduce((n,r)=>n+r.earned_points,0)*100)/100);
  const review=!empty && !exact && !hits && !q.parts?.length && earned===0;
  const grading_mode:GradingMode=empty?'empty_zero':literal?'text_exact':exact?'symbolic_exact':review?'pending_teacher_review':'rubric_llm';
  const error_tags=[...new Set(step_scores.flatMap(r=>r.error_tag?[r.error_tag]:[]))];
  return {earned,maxPts,ok:earned===maxPts && !review,correctAnswer,grading_mode,step_scores,error_tags,
    demo_rules:true,needs_teacher_review:review,feedback:review?'当前规则无法确认，待教师复核。':error_tags.join('、')||'答案核对一致'};
}
