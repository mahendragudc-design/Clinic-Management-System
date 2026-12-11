import { Component, ElementRef, effect, inject, input, viewChild } from '@angular/core';
import { Chart, CategoryScale, LinearScale, LineController, LineElement, PointElement, BarController, BarElement, DoughnutController, ArcElement, Filler, Tooltip, Legend } from 'chart.js';
import { DisplayPreferences } from './clinic-ui';
Chart.register(CategoryScale,LinearScale,LineController,LineElement,PointElement,BarController,BarElement,DoughnutController,ArcElement,Filler,Tooltip,Legend);
export type Series={label:string;data:number[]};
@Component({selector:'clinic-chart',template:'<h2>{{ title() }}</h2><small>{{ period() }}</small><div class="plot"><canvas #plot role="img" [attr.aria-label]="description()"></canvas></div>'})
export class ClinicChart {
  readonly title=input.required<string>(); readonly period=input.required<string>();
  readonly kind=input.required<'line'|'bar'|'doughnut'>(); readonly labels=input.required<string[]>(); readonly series=input.required<Series[]>();
  private canvas=viewChild<ElementRef<HTMLCanvasElement>>('plot'); private preferences=inject(DisplayPreferences);
  description(){ return this.title()+'. '+this.series().map(s=>s.label+': '+s.data.map((v,i)=>this.labels()[i]+' '+v).join(', ')).join('. '); }
  constructor(){effect(cleanup=>{
    const canvas=this.canvas(); if(!canvas)return;
    const colors=['#008e98','#327deb','#9260df','#dd549b','#d19526'];
    const text=this.preferences.dark()?'#b8cbd5':'#64748b',kind=this.kind();
    const chart=new Chart(canvas.nativeElement,{type:kind,data:{labels:this.labels(),datasets:this.series().map((s,i)=>({...s,
      borderColor:kind==='doughnut'?'transparent':colors[i],backgroundColor:kind==='doughnut'?colors:kind==='line'?colors[i]+'18':colors[i],
      fill:kind==='line',tension:0.32,pointRadius:2,borderWidth:kind==='line'?2:0,borderRadius:kind==='bar'?5:0,maxBarThickness:32}))},
      options:{responsive:true,maintainAspectRatio:false,animation:false,locale:this.preferences.locale(),
        plugins:{legend:{display:kind==='doughnut'||this.series().length>1,position:'bottom',labels:{color:text,usePointStyle:true,boxWidth:8,font:{size:11}}}},
        scales:kind==='doughnut'?{}:{x:{grid:{display:false},ticks:{color:text,maxTicksLimit:7}},y:{beginAtZero:true,grid:{color:text+'25'},ticks:{color:text,maxTicksLimit:5,precision:0}}}}});
    cleanup(()=>chart.destroy());
  });}
}
