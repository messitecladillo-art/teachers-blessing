import type { TutorSolution } from '../../types';
import { MathText } from '../MathText';

export function KnowledgeContextMiniMap({graph,onExplore}:{
  graph:TutorSolution['knowledge_graph'];onExplore:(node:string)=>void;
}){
  function nodes(items:string[]|undefined,tone?:string){
    return (items||[]).map((node,i)=><button type="button" key={i} className={tone} onClick={()=>onExplore(node)}><MathText text={node}/><span aria-hidden>↗</span></button>);
  }
  return <section className="paper-folio knowledge-context" aria-label="知识关系微图">
    <div className="learning-row"><h3>知识脉络</h3><small>点击节点，继续追问</small></div>
    <div className="knowledge-columns">
      <svg className="knowledge-lines" viewBox="0 0 900 180" preserveAspectRatio="none" aria-hidden><path d="M150 40 Q350 40 450 90 M150 140 Q350 140 450 90 M450 90 Q550 40 750 40 M450 90 Q550 140 750 140"/></svg>
      <div><h4>前置基石</h4>{nodes(graph.prerequisites)}{!graph.prerequisites?.length && <small>暂无前置记录</small>}</div>
      <div><h4>核心思想与易错点</h4>{nodes([graph.core_concept].filter(Boolean),'knowledge-core')}{nodes(graph.common_traps,'knowledge-trap')}</div>
      <div><h4>进阶与跨学科桥接</h4>{nodes(graph.extensions)}{nodes(graph.interdisciplinary_bridges)}</div>
    </div>
  </section>;
}
