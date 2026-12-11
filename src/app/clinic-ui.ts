import type { Patient } from './clinic-api';
import { Component, ElementRef, Injectable, computed, effect, inject, input, signal } from '@angular/core';

const icons: Record<string,string> = {
  Dashboard:'layout-dashboard', Patients:'users', Appointments:'calendar-days', Visits:'stethoscope',
  Prescriptions:'pill', Billing:'wallet', Reports:'chart-column', Settings:'settings', 'Follow-ups':'calendar-clock',
  'Dental Chart':'clipboard-plus', 'Pregnancy Tracking':'baby'
};
@Component({selector:'clinic-icon',template:'',host:{
  '[style.mask-image]':'url()', 'aria-hidden':'true'
},styles:[':host{display:inline-block;width:1.18em;height:1.18em;flex:none;vertical-align:middle;background:currentColor;mask:center/contain no-repeat}']})
export class ClinicIcon {
  readonly name=input.required<string>();
  readonly url=computed(()=>'url("/icons/'+(icons[this.name()] ?? this.name())+'.svg")');
}

@Component({selector:'clinic-kpi',imports:[ClinicIcon],template:`
  <span class="metric-icon" [attr.data-tone]="tone()"><clinic-icon [name]="icon()" /></span>
  <span class="metric-label">{{ label() }}</span><strong>{{ value() }}</strong>`})
export class ClinicKpi {
  readonly label=input.required<string>(); readonly value=input.required<string|number>();
  readonly icon=input.required<string>(); readonly tone=input('teal');
}

@Component({selector:'clinic-data-table',template:'<div class="table-scroll" tabindex="0" [attr.aria-label]="label()" role="region"><ng-content /></div>'})
export class ClinicDataTable { readonly label=input.required<string>(); }

@Injectable({providedIn:'root'})
export class DisplayPreferences {
  readonly dark=signal(localStorage.getItem('clinic-theme')==='dark');
  readonly locale=signal(localStorage.getItem('clinic-locale') || 'en-IN');
  constructor(){
    effect(()=>{ document.documentElement.dataset['theme']=this.dark()?'dark':'light'; localStorage.setItem('clinic-theme',this.dark()?'dark':'light'); });
    effect(()=>localStorage.setItem('clinic-locale',this.locale()));
  }
  amount(value:number){return new Intl.NumberFormat(this.locale(),{style:'currency',currency:'INR',maximumFractionDigits:2,minimumFractionDigits:0}).format(value);}
}


@Component({selector:'clinic-patient-heading',template:`
  <div class="patient-heading"><span class="patient-monogram">{{patient().firstName[0]}}{{patient().lastName[0]}}</span>
  <div><small>{{patient().number}} · {{patient().gender}}</small><h2>{{patient().firstName}} {{patient().lastName}}</h2></div></div>
`})
export class PatientHeading {readonly patient=input.required<Patient>();}
