'use client';
import type {TimeReportBucket,TimeChart} from '@/lib/time-report';
import {trackedTimeLabel} from '@/lib/time-tracking';
export const timeChartColors=['#6385d0','#74a86d','#b28dd5','#dcab66','#d37885','#62aba6'];
export function TimeReportChart({chart,rows,total,select}:{chart:TimeChart;rows:TimeReportBucket[];total:number;select:(row?:TimeReportBucket)=>void}){
 if(!rows.length)return <p className="time-chart-empty">Нет данных за выбранный период.</p>;
 const max=Math.max(1,...rows.map(r=>r.milliseconds)),label=(r:TimeReportBucket)=>r.label+' · '+trackedTimeLabel(r.milliseconds),legend=<div className="time-chart-legend">{rows.map((r,i)=><button key={r.id} onClick={()=>select(r)}><i style={{background:timeChartColors[i%timeChartColors.length]}}/><span>{r.label}</span><strong>{trackedTimeLabel(r.milliseconds)}</strong></button>)}</div>;
 if(chart.style==='number')return <button className="time-chart-number" onClick={()=>select()} aria-label={'Все задачи · '+trackedTimeLabel(total)}>{trackedTimeLabel(total)}</button>;
 if(chart.style==='donut'||chart.style==='pie'){
  const groupedTotal=rows.reduce((s,v)=>s+v.milliseconds,0);let angle=0;const stops=rows.map((r,i)=>{const start=angle;angle+=total?r.milliseconds/groupedTotal*100:0;return timeChartColors[i%timeChartColors.length]+' '+start+'% '+angle+'%';});
  return <><div className={'time-chart-pie '+(chart.style==='donut'?'is-donut':'')} role="img" aria-label={'Распределение времени · '+trackedTimeLabel(total)} style={{background:total?'conic-gradient('+stops.join(',')+')':'#444'}}>{chart.style==='donut'&&<span>{trackedTimeLabel(total)}</span>}</div>{legend}</>;
 }
 if(chart.style==='line'){
  const point=(r:TimeReportBucket,i:number)=>[rows.length===1?300:35+i*530/(rows.length-1),200-r.milliseconds/max*170];
  return <><svg className="time-chart-line" viewBox="0 0 600 230" aria-label="График времени" role="img"><line x1="35" x2="565" y1="200" y2="200" stroke="#555"/><polyline points={rows.map((r,i)=>point(r,i).join(',')).join(' ')} fill="none" stroke={timeChartColors[0]} strokeWidth="3"/>{rows.map((r,i)=>{const [x,y]=point(r,i);return <g key={r.id} role="button" tabIndex={0} aria-label={label(r)} onClick={()=>select(r)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select(r);}}}><circle cx={x} cy={y} r="7" fill={timeChartColors[0]}/><title>{label(r)}</title>{chart.labels&&<text x={x} y={y-13} textAnchor="middle" fill="#ddd" fontSize="11">{trackedTimeLabel(r.milliseconds)}</text>}</g>;})}</svg>{legend}</>;
 }
 return <div className="time-chart-bars" aria-label="Диаграмма времени">{rows.map((r,i)=><button key={r.id} className="time-chart-bar" aria-label={label(r)} onClick={()=>select(r)}><span className="time-chart-bar-track"><i style={{height:Math.max(1,r.milliseconds/max*100)+'%',background:timeChartColors[i%timeChartColors.length]}}/>{chart.labels&&<strong>{trackedTimeLabel(r.milliseconds)}</strong>}</span><span title={r.label}>{r.label}</span></button>)}</div>;
}
