import { useEffect, useId, useRef, useState } from 'react';
import type { SourceChunkHit } from '../../types';
import { MathText } from '../MathText';
import { CopyActionBtn } from '../CopyActionBtn';
import { smoothScrollBehavior } from '../../utils/motion';
import './kb.css';

export function KbCitationWorkbench({chunks,focusId,onSpeak,onAsk,speakingId,clean}:{
  chunks:SourceChunkHit[];focusId?:string|null;
  onSpeak:(chunk:SourceChunkHit)=>void;onAsk?:(chunk:SourceChunkHit)=>void;
  speakingId?:string|null;clean:(text:string)=>string;
}){
  const [query,setQuery]=useState('');
  const [active,setActive]=useState('');
  const [notice,setNotice]=useState('');
  const [peek,setPeek]=useState<string|null>(null);
  const [question,setQuestion]=useState('');
  const [results,setResults]=useState<SourceChunkHit[]|null>(null);
  const id=useId();
  const refs=useRef<Record<string,HTMLElement|null>>({});
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const hintRef=useRef<HTMLDivElement>(null);
  useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current)},[]);
  function locate(chunk:SourceChunkHit){
    setPeek(null);
    setActive(chunk.id);
    setNotice('已定位至引用源 #'+(chunks.indexOf(chunk)+1));
    requestAnimationFrame(()=>refs.current[chunk.id]?.scrollIntoView({behavior:smoothScrollBehavior(),block:'center'}));
    if(timer.current)clearTimeout(timer.current);
    timer.current=setTimeout(()=>setActive(''),2000);
  }
  useEffect(()=>{const chunk=chunks.find(c=>c.id===focusId);if(chunk)locate(chunk)},[focusId,chunks]);
  function cite(chunk:SourceChunkHit){
    const num=chunks.indexOf(chunk)+1;
    return <span className="kb-cite-host" key={chunk.id}>
      <button type="button" className="kb-cite" aria-describedby={peek===chunk.id?id+'-'+num:undefined}
        onMouseEnter={()=>setPeek(chunk.id)} onMouseLeave={()=>setPeek(null)}
        onFocus={()=>setPeek(chunk.id)} onBlur={()=>setPeek(null)} onClick={()=>locate(chunk)}>[{num}]</button>
      {peek===chunk.id && <span role="tooltip" id={id+'-'+num} className="kb-cite-preview">
        <b>{clean(chunk.chapter_title)}</b><MathText text={clean(chunk.content)}/>
        <small>{chunk.score!=null?'检索相关度 '+Number(chunk.score).toFixed(2):'当前讲义原文摘录'}</small>
      </span>}
    </span>;
  }
  function search(){
    const terms=question.trim().toLowerCase().split(/[\s，。？！]+/).filter(Boolean);
    if(!terms.length){setResults(null);return;}
    const ranked=chunks.map(chunk=>({chunk,score:terms.reduce((n,t)=>n+(chunk.content.toLowerCase().includes(t)||chunk.chapter_title.toLowerCase().includes(t)?1:0),0)}))
      .filter(r=>r.score>0).sort((a,b)=>b.score-a.score).map(r=>r.chunk);
    setResults(ranked);
  }
  return <section className="kb-citation" aria-label="双栏原文溯源工作台">
    <div className="kb-citation-header">
      <div><b>从要点回到原文</b><small>对照阅读 · 点击角标定位证据</small></div>
      <input className="input" type="search" aria-label="原文关键词高亮" placeholder="高亮原文关键词…" value={query} onChange={e=>setQuery(e.target.value)}/>
    </div>
    <div className="kb-citation-layout">
      <section className="kb-original" aria-label="原文切片">
        <nav aria-label="章节跳转">{chunks.map((chunk,i)=><button type="button" key={chunk.id} onClick={()=>locate(chunk)}>{i+1} · {clean(chunk.chapter_title)}</button>)}</nav>
        <div className="kb-location" role="status">{notice||'选择章节或引用角标，查看原文依据'}</div>
        <div className="kb-original-scroll">
          {chunks.map((chunk,i)=><article key={chunk.id} data-chunk-id={chunk.id}
            ref={el=>{refs.current[chunk.id]=el}} className="kb-source" data-highlight={active===chunk.id}>
            <div className="kb-source-meta">{chunk.page_number!=null?'P'+chunk.page_number+' · ':''}片段 #{i+1}</div>
            <h4><MathText text={clean(chunk.chapter_title)} highlightQuery={query}/></h4>
            <MathText text={clean(chunk.content)} highlightQuery={query}/>
            <div className="kb-source-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={()=>onSpeak(chunk)}>{speakingId===chunk.id?'停止朗读':'朗读'}</button>
              <CopyActionBtn text={clean(chunk.content)} compact/>
              {onAsk && <button type="button" className="btn btn-surface btn-sm" onClick={()=>onAsk(chunk)}>围绕此节提问</button>}
            </div>
          </article>)}
        </div>
      </section>
      <aside className="kb-insights" aria-label="要点与检索">
        <h3>讲义要点</h3><p className="kb-caption">沿用原文摘要，保留每条依据</p>
        <div className="kb-insight-scroll">{chunks.map(chunk=><article className="kb-insight" key={chunk.id}>
          <div className="kb-insight-title"><b><MathText inline text={clean(chunk.chapter_title)}/></b>{cite(chunk)}</div>
          <MathText text={clean(chunk.summary || chunk.content.split('\n').find(line=>line.trim()) || chunk.content)}/>
        </article>)}</div>
        <form onSubmit={e=>{e.preventDefault();search();requestAnimationFrame(()=>hintRef.current?.scrollIntoView({block:'nearest',behavior:smoothScrollBehavior()}))}}>
          <label htmlFor={id+'-query'}>在本篇检索依据</label>
          <div className="kb-query"><input className="input" id={id+'-query'} value={question} onChange={e=>setQuestion(e.target.value)} placeholder="例如，临界点"/><button type="submit" className="btn btn-primary btn-sm">检索</button></div>
        </form>
        {results && <div ref={hintRef} role="status" className="kb-results">
          <b>{results.length?'找到相关原文':'本篇暂无匹配依据，可尝试章节关键词'}</b>
          {results.map(chunk=><div key={chunk.id}><MathText inline text={clean(chunk.chapter_title)}/>{cite(chunk)}</div>)}
        </div>}
      </aside>
    </div>
  </section>;
}
