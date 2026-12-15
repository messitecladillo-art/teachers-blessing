import { useEffect, useRef } from 'react';

const views = [
  ['等轴测',Math.PI/4,Math.asin(1/Math.sqrt(3))],
  ['俯视',0,Math.PI/2],
  ['正视',0,0],
  ['复位视角',.65,.58],
] as const;
export function CameraPresets({yaw,pitch,setYaw,setPitch}:{yaw:number; pitch:number; setYaw:(n:number)=>void; setPitch:(n:number)=>void}){
  const frame=useRef(0);
  useEffect(()=>{
    const cancel=()=>cancelAnimationFrame(frame.current);
    window.addEventListener('pointerdown',cancel,true);
    return ()=>{cancel();window.removeEventListener('pointerdown',cancel,true)};
  },[]);
  function move(y:number,p:number){
    cancelAnimationFrame(frame.current);
    const start=performance.now();
    const dy=Math.atan2(Math.sin(y-yaw),Math.cos(y-yaw));
    function tick(t:number){
      const progress=Math.min(1,Math.max(0,t-start)/320);
      const ease=1-(1-progress)**3;
      setYaw(progress===1?y:yaw+dy*ease);
      setPitch(pitch+(p-pitch)*ease);
      if(progress<1)frame.current=requestAnimationFrame(tick);
    }
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)tick(start+320);
    else frame.current=requestAnimationFrame(tick);
  }
  return <div className="pm-row">{views.map(([label,y,p])=><button type="button" key={label}
    aria-pressed={Math.abs(yaw-y)<.001 && Math.abs(pitch-p)<.001} onClick={()=>move(y,p)}>{label}</button>)}</div>;
}
