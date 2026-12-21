import type { Patient } from './clinic-api';
import { Component, ElementRef, Injectable, computed, effect, inject, input, output, signal } from '@angular/core';

const icons: Record<string,string> = {
  Dashboard:'layout-dashboard', Patients:'users', Appointments:'calendar-days', Visits:'stethoscope',
  Prescriptions:'pill', Billing:'wallet', Reports:'chart-column', Settings:'settings', 'Follow-ups':'calendar-clock',
  Communications:'bell', 'Pharmacy & Inventory':'pill', 'Dental Chart':'clipboard-plus', 'Patient Reports':'clipboard-list', 'Pregnancy Tracking':'baby'
};
@Component({selector:'clinic-icon',template:'',host:{
  '[style.mask-image]':'url()', 'aria-hidden':'true'
},styles:[':host{display:inline-block;width:1.18em;height:1.18em;flex:none;vertical-align:middle;background:currentColor;mask:center/contain no-repeat}']})
export class ClinicIcon {
  readonly name=input.required<string>();
  readonly url=computed(()=>'url("/icons/'+(icons[this.name()] ?? this.name())+'.svg")');
}

export interface SearchSelectOption { value:string; label:string; detail?:string; }

@Component({selector:'clinic-search-select',template:`
  <div class="search-select">
    <input type="hidden" [attr.name]="name()||null" [value]="value()" />
    <button type="button" class="search-select-trigger" [attr.aria-expanded]="opened()" [attr.aria-labelledby]="labelId()||null" [attr.aria-invalid]="invalid()?'true':null" [attr.aria-describedby]="descriptionId()||null" (click)="toggle()">
      <span>{{selectedLabel()||placeholder()}}</span><span aria-hidden="true">⌄</span>
    </button>
    @if(opened()){
      <div class="search-select-menu" [style.top.px]="top()" [style.left.px]="left()" [style.width.px]="width()" [style.max-height.px]="maxHeight()">
        <input type="search" aria-label="Search options" [placeholder]="searchPlaceholder()" [value]="query()" (input)="queryChange.emit($any($event.target).value)" (keydown.escape)="opened.set(false)" />
        @if(loading()){<div class="search-select-state" role="status">Searching…</div>}
        @else if(options().length){@for(option of options();track option.value){<button type="button" class="search-select-option" (click)="$event.stopPropagation();choose(option)"><span>{{option.label}}</span>@if(option.detail){<small>{{option.detail}}</small>}</button>}}
        @else{<div class="search-select-state">{{query().trim().length<2?'Type at least 2 characters':'No matching records'}}</div>}
      </div>
    }
  </div>`,styles:[`.search-select{position:relative;width:100%}.search-select-trigger{width:100%;min-height:42px;display:flex;align-items:center;justify-content:space-between;gap:10px;text-align:left;padding:9px 12px;border:1px solid var(--edge);border-radius:9px;background:var(--paper);color:var(--ink);font:inherit}.search-select-menu{position:fixed;z-index:2000;overflow:auto;padding:6px;background:var(--paper);border:1px solid var(--edge);border-radius:10px;box-shadow:0 12px 30px #10213d30}.search-select-menu>input{width:100%;min-height:38px;padding:8px;border:1px solid var(--edge);border-radius:7px;background:var(--paper);color:var(--ink);font:inherit}.search-select-option{width:100%;display:grid;gap:2px;text-align:left;padding:9px;border:0;border-radius:7px;background:transparent;color:var(--ink);font:inherit;cursor:pointer}.search-select-option:hover,.search-select-option:focus{background:var(--tint)}.search-select-option small,.search-select-state{color:var(--muted);font-size:12px}.search-select-state{padding:12px}`]})
export class SearchSelect {
  readonly invalid=input(false);readonly labelId=input('');readonly descriptionId=input('');
  readonly options=input<SearchSelectOption[]>([]);readonly value=input('');readonly name=input('');readonly placeholder=input('Select an option');
  readonly searchPlaceholder=input('Search…');readonly loading=input(false);readonly query=input('');
  readonly valueChange=output<string>();readonly queryChange=output<string>();readonly opened=signal(false);
  readonly top=signal(0);readonly left=signal(0);readonly width=signal(0);readonly maxHeight=signal(320);
  selectedLabel(){return this.options().find(o=>o.value===this.value())?.label??'';}
  toggle(){this.opened.update(v=>!v);if(this.opened())this.position();}
  choose(option:SearchSelectOption){this.valueChange.emit(option.value);this.opened.set(false);}
  private position(){const rect=(document.activeElement as HTMLElement|null)?.getBoundingClientRect();
    const host=document.querySelector('clinic-search-select:focus-within') as HTMLElement|null;
    const anchor=host?.getBoundingClientRect()??rect;if(!anchor)return;
    const below=window.innerHeight-anchor.bottom-12,above=anchor.top-12;const height=Math.max(120,Math.min(320,Math.max(below,above)));
    this.left.set(Math.max(8,Math.min(anchor.left,window.innerWidth-anchor.width-8)));this.width.set(Math.min(anchor.width,window.innerWidth-16));
    this.top.set(below>=180||below>=above?anchor.bottom+4:Math.max(8,anchor.top-height-4));this.maxHeight.set(height);
  }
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

