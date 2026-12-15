import { useLayoutEffect, useRef, useState } from 'react';
import { MathText } from '../MathText';

const groups=[
  {label:'常用符号',keys:['\\frac{a}{b}','\\sqrt{x}','x^{2}','\\le','\\ge','\\neq','\\pm','\\infty']},
  {label:'导数与函数',keys:["f'(x)",'\\ln x','e^{x}','x > 0','a \\le 0','a > 0','x = \\frac{1}{a}']},
  {label:'集合与区间',keys:['\\in','\\cup','\\cap','(-\\infty, +\\infty)','(0, +\\infty)','[a, b]']},
];

function preview(text:string){
  return text.split(/(\$\$[\s\S]*?\$\$|\$[^$\n]+\$|\\\(.+?\\\)|\\\[.+?\\\])/g).map((chunk,i)=>
    i%2 ? chunk : chunk.replace(/[a-zA-Z0-9\\{}_^=<>+*/(),.\[\]'′−≤≥∞π√±∪∩∈≠ \t-]+/g,part=>{
      if(!part.trim() || !/[a-zA-Z0-9\\≤≥∞π√±∪∩∈≠]/.test(part)) return part;
      const expr=part.replace(/′/g,"'").replace(/−/g,'-').replace(/√([a-zA-Z0-9])/g,'\\sqrt{$1}');
      return '$'+expr+'$';
    })
  ).join('');
}

export function MathSymbolKeyboard({value,onChange,locked,part,testId}:{
  value:string;onChange:(s:string)=>void;locked:boolean;part?:number;testId:string;
}){
  const [index,setIndex]=useState(0);
  const [open,setOpen]=useState(true);
  const field=useRef<HTMLInputElement|HTMLTextAreaElement|null>(null);
  const caret=useRef<number|null>(null);
  function restore(){
    if(caret.current===null || !field.current)return;
    field.current.focus({preventScroll:true});
    field.current.setSelectionRange(caret.current,caret.current);
    caret.current=null;
  }
  useLayoutEffect(restore,[value]);
  function insert(symbol:string){
    const el=field.current;
    if(!el)return;
    const start=el.selectionStart??value.length, end=el.selectionEnd??start;
    const token=symbol+(/\\[a-z]+$/.test(symbol)?' ':'');
    const next=value.slice(0,start)+token+value.slice(end);
    caret.current=start+token.length;
    if(next===value)restore();
    else onChange(next);
  }
  const props={value,readOnly:locked,'data-testid':testId,
    onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>onChange(e.target.value)};
  return <div className="ex-entry">
    {!locked && <div className="ex-keys">
      <div className="ex-row">
        <button type="button" aria-expanded={open} onClick={()=>setOpen(!open)}>公式键盘 {open?'⌃':'⌄'}</button>
        {open && groups.map((g,i)=><button type="button" key={g.label} aria-pressed={index===i} onClick={()=>setIndex(i)}>{g.label}</button>)}
      </div>
      {open && <div className="ex-row ex-symbols">{groups[index].keys.map(symbol=>
        <button type="button" key={symbol} data-symbol={symbol} onMouseDown={e=>e.preventDefault()} onClick={()=>insert(symbol)}>
          <MathText inline text={'$'+symbol+'$'}/>
        </button>)}</div>}
    </div>}
    {!locked && (part==null?<textarea {...props} className="textarea" rows={3} ref={el=>{field.current=el}} placeholder="在此输入你的答案或关键解答结论…"/>:
      <input {...props} className="input" ref={el=>{field.current=el}} placeholder={'输入第（'+part+'）问答案或关键结论…'}/>)}
    {value.trim() && <div className="ex-preview"><small>{locked?'我的作答':'公式预览'}</small><MathText text={preview(value)}/></div>}
  </div>;
}
