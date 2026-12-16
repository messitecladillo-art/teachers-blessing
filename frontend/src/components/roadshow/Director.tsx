import { useEffect, useState, useRef, type ComponentProps } from 'react';
import { LegacyDirector } from '../RoadshowDirectorDock';
import { applyThemePreference } from '../../utils/motion';
import './director.css';

const acts = [
 ['学情诊断','0:00–0:50','先看脱敏前后对比，再看五段分布与信度。','用四象限定位薄弱题，带着掌握度去备课。'],
 ['备课与核验','0:50–1:50','同一份学情可以生成教案和课堂讲稿。','展开纠错对比，核对极值两侧的导数符号。'],
 ['动态数形','1:50–2:55','启动自动演示，观察参数穿过零时的变化。','让学生先预测极值点，再用图像和导数验证。'],
 ['学生复盘','2:55–4:00','用公式键盘写过程，逐项查看失分依据。','从原文溯源回到七天复习，安排下一次练习。']
];
const tabs:Target[][]=[['学情'],['影院 PPT','时间轴教案','自修复对比'],['含参白板'],['公式键盘与分步阅卷','双栏溯源知识库','艾宾浩斯复习']];
export type Target='学情'|'影院 PPT'|'时间轴教案'|'自修复对比'|'含参白板'|'公式键盘与分步阅卷'|'双栏溯源知识库'|'艾宾浩斯复习';
type Props=ComponentProps<typeof LegacyDirector>&{go:(target:Target)=>void;projection:boolean;toggle:()=>void;onOpenBenchmarks:()=>void};
export function RoadshowDirectorDock(props:Props){
 const [legacy,setLegacy]=useState(false);
 if(!props.open)return null;
 if(legacy)return <LegacyDirector {...props} onClose={()=>setLegacy(false)}/>;
 return <Console {...props} legacy={()=>setLegacy(true)}/>;
}
function Console({go,onClose,projection,toggle,legacy,onOpenBenchmarks}:Props&{legacy:()=>void}){
 const [act,setAct]=useState(0),[mini,minimize]=useState(false),[notes,show]=useState(false);
 const [left,setLeft]=useState(240000),[end,setEnd]=useState(0);
 const dock=useRef<HTMLDivElement>(null);
 useEffect(()=>{
   if(!end)return;
   const tick=()=>{const n=Math.max(0,end-performance.now());setLeft(n);if(!n)setEnd(0)};
   const t=setInterval(tick,200);return ()=>clearInterval(t);
 },[end]);
 useEffect(()=>{
   const root=document.documentElement;
   const obs=new ResizeObserver(()=>root.style.setProperty('--director-height',dock.current!.offsetHeight+'px'));
   obs.observe(dock.current!);
   const key=(e:KeyboardEvent)=>{if(mini&&e.altKey&&e.code==='KeyD'){e.preventDefault();e.stopImmediatePropagation();minimize(false)}};
   window.addEventListener('keydown',key,true);
   return ()=>{obs.disconnect();root.style.removeProperty('--director-height');window.removeEventListener('keydown',key,true)};
 },[mini]);
 const sec=Math.ceil(left/1000);
 const clock=[Math.floor(sec/60),sec%60].map(n=>String(n).padStart(2,'0')).join(':');
 return <div ref={dock} className={'final-dock no-print'+(mini?' mini':'')}>
 {mini?<button onClick={()=>minimize(false)}>🎬 导演台 (Alt+D) · {clock}</button>:<>
 {notes&&<div className="final-notes">{acts[act][2]} {acts[act][3]}</div>}
 <div className="final-row">{acts.map(([label,time],i)=><button key={label} data-act={i+1} aria-pressed={act===i} onClick={()=>{setAct(i);go(tabs[i][0])}}>第 {i+1} 幕 · {label} <small>{time}</small></button>)}
 <strong data-warn={sec<=30}>{clock}</strong>
 <button onClick={()=>{if(end)setLeft(Math.max(0,end-performance.now()));setEnd(end?0:left?performance.now()+left:0)}}>{end?'⏸ 暂停':'▶ 开始计时'}</button>
 <button onClick={()=>{setEnd(0);setLeft(240000)}}>↺ 重置</button>
 <button onClick={()=>minimize(true)}>收起</button><button aria-label="关闭导演台" onClick={onClose}>×</button></div>
 <div className="final-row">{tabs[act].length>1&&tabs[act].map(t=><button key={t} className="final-link" onClick={()=>go(t)}>{t}</button>)}
 <button className="final-link" onClick={()=>{onClose();onOpenBenchmarks()}}>Harness 评测与压测基准</button>
 <button aria-pressed={notes} onClick={()=>show(!notes)}>提词</button>
 <button aria-pressed={projection} onClick={toggle}>投影大屏高对比度</button>
 <button onClick={()=>applyThemePreference(document.documentElement.dataset.theme==='dark'?'light':'dark')}>暗黑 / 亮色</button>
 <button onClick={legacy}>经典六幕</button></div></>}
 </div>
}
