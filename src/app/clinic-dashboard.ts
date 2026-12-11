import { Component, computed, inject, input, output, signal } from '@angular/core';
import { Dashboard, Session } from './clinic-api';
import { ClinicIcon, ClinicKpi, DisplayPreferences } from './clinic-ui';
import { ClinicChart } from './clinic-chart';

@Component({selector:'clinic-dashboard',imports:[ClinicIcon,ClinicKpi,ClinicChart],templateUrl:'./clinic-dashboard.html'})
export class ClinicDashboard {
  readonly data=input.required<Dashboard>(); readonly session=input.required<Session>(); readonly go=output<string>();
  protected ui=inject(DisplayPreferences);
  readonly chosen=signal('');
  readonly views=computed(()=>['General',...(this.data().trimesters?['Maternity']:[]),...(this.data().dental?['Dental']:[])]);
  readonly view=computed(()=>this.views().includes(this.chosen())?this.chosen():this.views()[1]??'General');
  readonly title=computed(()=>this.view()==='Maternity'?'Gynecology & maternity dashboard':this.view()==='Dental'?'Dental clinic dashboard':'Clinic dashboard');
  date(value:string){ return new Intl.DateTimeFormat(this.ui.locale(),{timeZone:"Asia/Kolkata",dateStyle:"medium"}).format(new Date(value)); }
  readonly metrics=computed(()=>{
    const d=this.data(), m:{label:string;value:number|string;icon:string;tone:string;page:string}[]=[];
    const add=(label:string,value:number|string|undefined|null,icon:string,tone:string,page:string)=>{
      if(value!=null)m.push({label,value,icon,tone,page});
    };
    add(d.totalPatients==null?'Registered today':'Total patients',d.totalPatients ?? d.registered,'Patients','teal','Patients');
    add("Today's appointments",d.appointments.length,'Appointments','blue','Appointments');
    add("Today's consultations",d.visitsToday,'Visits','purple','Visits');
    if(this.view()==='Maternity'){add('Active pregnancies',d.activePregnancies,'Pregnancy Tracking','pink','Pregnancy Tracking');
    add('ANC checkups today',d.ancToday,'calendar-check','teal','Pregnancy Tracking');
    }
    if(this.view()==='Dental'){add('Dental patients',d.dental?.patients,'Patients','blue','Dental Chart');
    add('Active treatment plans',d.dental?.active,'Dental Chart','purple','Dental Chart');
    add('Completed sessions',d.dental?.completedSessions,'circle-check','teal','Dental Chart');
    }
    add('Pending follow-ups',d.pendingFollowUps,'Follow-ups','amber','Follow-ups');
    add('Collection today',d.collectedToday!=null?this.ui.amount(d.collectedToday):null,'circle-dollar-sign','green','Reports');
    add('Pending payments',d.pending!=null?this.ui.amount(d.pending):null,'Billing','amber','Billing');
    add('Monthly revenue',d.monthly?.length?this.ui.amount(d.monthly.at(-1)!.amount):null,'Reports','purple','Reports');
    return m;
  });
  readonly actions=computed(()=>{
    const labels:Record<string,string>={Patients:'New patient',Appointments:'Book appointment',Visits:'Start consultation',Prescriptions:'Create prescription',Billing:'Billing & payments',Reports:'View reports','Dental Chart':'Dental treatment','Pregnancy Tracking':'Pregnancy & ANC'};
    return this.session().modules.filter(m=>labels[m.name]).map(m=>({page:m.name,label:labels[m.name]}));
  });
  readonly charts=computed(()=>{
    const d=this.data();const charts:{title:string;period:string;kind:'line'|'bar'|'doughnut';labels:string[];series:{label:string;data:number[]}[]}[]=[];
    const trend=[{label:'Appointments',data:d.trend.map(x=>x.count)}];
    if(d.visitsToday!=null)trend.push({label:'Consultations',data:d.trend.map(x=>x.visits)});
    if(this.view()==='Maternity'&&d.ancTrend)trend.push({label:'ANC checkups',data:d.trend.map(x=>d.ancTrend?.find(a=>a.date===x.date)?.count??0)});
    charts.push({title:'Clinic activity',period:'Last 14 days',kind:'line',labels:d.trend.map(x=>x.date.slice(5)),series:trend});
    if(this.view()==='Maternity'&&d.trimesters)charts.push({title:'Pregnancy by trimester',period:'Active pregnancies',kind:'doughnut',labels:['First','Second','Third'],series:[{label:'Pregnancies',data:d.trimesters}]});
    if(this.view()==='Dental'&&d.dental?.distribution.length)charts.push({title:'Dental treatment mix',period:'Most planned procedures',kind:'bar',labels:d.dental.distribution.map(t=>t.label),series:[{label:'Procedures',data:d.dental.distribution.map(t=>t.count)}]});
    if(d.monthly)charts.push({title:'Monthly revenue',period:'Collections in INR · Last 6 months',kind:'bar',labels:d.monthly.map(m=>new Intl.DateTimeFormat(this.ui.locale(),{month:'short',timeZone:'UTC'}).format(new Date(m.month))),series:[{label:'Collections (₹)',data:d.monthly.map(m=>m.amount)}]});
    if(this.view()==='General' || (this.view()==='Dental'&&!d.dental?.distribution.length)){
      const groups=new Map<string,number>();for(const a of d.appointments)groups.set(a.status,(groups.get(a.status)??0)+1);
      charts.push({title:'Appointment status',period:'Today’s schedule',kind:'doughnut',labels:[...groups.keys()],series:[{label:'Appointments',data:[...groups.values()]}]});
    }
    return charts;
  });
}

