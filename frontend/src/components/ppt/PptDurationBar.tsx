import type { PptSlide } from '../../types';
import { layoutLabel } from './PptFilmstripRail';
export function PptDurationBar({slides,onSelect}:{slides:PptSlide[];onSelect:(i:number)=>void}){
 const weights=slides.map((s,i)=>['封面','总结','目标'].includes(layoutLabel(s,i,slides.length))?1:/推演/.test(layoutLabel(s,i,slides.length))?3:2);
 const sum=weights.reduce((s,w)=>s+w,0)||1;
 const minutes=weights.map(w=>45*w/sum);
 return <section className="ppt-duration" aria-label="课堂讲授时长分配">
   <div><b>45 分钟课堂建议配比</b><small>根据页面环节估算，可按实际课堂调整</small></div>
   <div className="ppt-duration-track">{slides.map((s,i)=><button key={i} type="button" style={{flex:weights[i],background:'var(--ppt-tone'+i%4+')'}}
     onClick={()=>onSelect(i)} title={'第 '+(i+1)+' 页 '+s.title+' · 建议 '+minutes[i].toFixed(1)+' 分钟'}
     aria-label={'第 '+(i+1)+' 页，建议 '+minutes[i].toFixed(1)+' 分钟'}>{i+1}</button>)}</div>
 </section>;
}
