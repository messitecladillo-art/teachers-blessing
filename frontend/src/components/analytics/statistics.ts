const mean=(a:number[])=>a.reduce((s,x)=>s+x,0)/a.length;
const variance=(a:number[])=>{const avg=mean(a);return a.length>1?a.reduce((s,x)=>s+(x-avg)**2,0)/(a.length-1):0};
export function rounded(v:number,d=2){const k=10**d,x=Math.abs(v)*k,f=Math.floor(x),r=x-f;return Math.sign(v)*(Math.abs(r-.5)<1e-10?(f%2?f+1:f):Math.round(x))/k;}
export function analyticsStats(headers:string[],rows:string[][]){
 const cols=headers.map((name,idx)=>({name,idx,values:rows.map(r=>r[idx]?.trim())}))
  .filter(c=>!/代号|编号|班级/.test(c.name)&&c.values.every(v=>v!==undefined&&v!==''&&Number.isFinite(Number(v))))
  .map(c=>({...c,values:c.values.map(Number)}));
 if(!cols.length||!rows.length)throw Error('未检测到可计算的数值成绩列');
 const total=cols.find(c=>/总分|total|score|成绩/i.test(c.name))||cols.reduce((a,b)=>Math.max(...a.values)>=Math.max(...b.values)?a:b);
 const totals=total.values,n=totals.length,sorted=[...totals].sort((a,b)=>a-b);
 const full=(name:string,max:number)=>Number(name.match(/(\d+(?:\.\d+)?)\s*分/)?.[1])||(/总分|score/i.test(name)?max<=100?100:max<=150?150:max:max>0?max:10);
 const maximum=full(total.name,Math.max(...totals)),avg=mean(totals),sd=Math.sqrt(variance(totals));
 const pct=(p:number)=>{const x=(n-1)*p;return rounded(sorted[Math.floor(x)]+(sorted[Math.ceil(x)]-sorted[Math.floor(x)])*(x-Math.floor(x)))};
 const items=cols.filter(c=>c!==total),k=items.length,k27=Math.max(1,rounded(n*.27,0));
 const order=totals.map((v,i)=>i).sort((a,b)=>totals[a]-totals[b]);
 const metrics=items.map(c=>{
  const max=full(c.name,Math.max(...c.values)),mastery=rounded(mean(c.values)/max*100,1);
  return {item:c.name,full_score:max,mean_score:rounded(mean(c.values)),mastery_pct:mastery,
   discrimination:rounded((mean(order.slice(-k27).map(i=>c.values[i]))-mean(order.slice(0,k27).map(i=>c.values[i])))/max,3),
   status:mastery<70?'薄弱预警':mastery<85?'良好':'掌握扎实'};
 });
 const sums=rows.map((r,i)=>items.reduce((s,c)=>s+c.values[i],0)),v=variance(sums);
 const alpha=k>=2&&n>=3&&v>0?rounded(k/(k-1)*(1-items.reduce((s,c)=>s+variance(c.values),0)/v),3):null;
 const skew=n>=3&&sd>0?rounded(n/((n-1)*(n-2))*totals.reduce((s,x)=>s+((x-avg)/sd)**3,0),3):null;
 const nameIndex=headers.findIndex(h=>h==='脱敏学生代号');
 const alias=(i:number)=>nameIndex>=0?rows[i][nameIndex]:'Stu_'+String(i+1).padStart(3,'0');
 const attention=totals.map((t,i)=>t<maximum*.6?alias(i):'').filter(Boolean);
 const bounds=[0,.6,.7,.8,.9,Infinity];
 return {student_count:n,spec_version:'analytics_v2' as const,total_column:total.name,full_score:maximum,
  summary:{mean:rounded(avg),median:pct(.5),std:rounded(sd),q25:pct(.25),q75:pct(.75),min:rounded(sorted[0]),max:rounded(sorted[n-1]),
   pass_rate:rounded(totals.filter(t=>t>=maximum*.6).length/n*100,1),excellent_rate:rounded(totals.filter(t=>t>=maximum*.85).length/n*100,1),
   cronbach_alpha:alpha,reliability_label:alpha==null?null:alpha>=.8?'优秀':alpha>=.7?'良好':'需扩充题量',
   skewness:skew,difficulty_diagnosis:skew==null?null:skew<-.5?'偏易':skew>.5?'偏难':'梯度合理'},
  distribution:['<60','60-69','70-79','80-89','90+'].map((bucket,i)=>({bucket,count:totals.filter(t=>t<maximum*bounds[i+1]&&(i===0||t>=maximum*bounds[i])).length})),
  item_metrics:metrics,cohorts:{excellence_count:totals.filter(t=>t>=maximum*.85).length,steady_count:totals.filter(t=>t>=maximum*.6&&t<maximum*.85).length,
   attention_count:attention.length,attention_aliases:attention.slice(0,12)},
  students:totals.map((total,i)=>({alias:alias(i),total,item_scores:Object.fromEntries(items.map(c=>[c.name,c.values[i]]))})),
 };
}
