import { Component, inject, Injectable, input, signal } from '@angular/core';
import { ClinicIcon } from './clinic-ui';

type Tone = 'success'|'error'|'warning';
interface Toast {id:number;tone:Tone;message:string}

@Injectable({providedIn:'root'})
export class ClinicToasts {
  readonly entries=signal<Toast[]>([]);
  private id=0;
  private readonly timers=new Map<number,ReturnType<typeof setTimeout>>();
  show(message:string,tone:Tone='success'){
    if(!message||this.entries().some(item=>item.message===message&&item.tone===tone))return;
    const id=++this.id;
    const oldest=this.entries().length>=4?this.entries()[0]:null;
    if(oldest)this.dismiss(oldest.id);
    this.entries.update(items=>[...items,{id,tone,message}]);
    if(tone!=='error')this.timers.set(id,setTimeout(()=>this.dismiss(id),6500));
  }
  dismiss(id:number){
    clearTimeout(this.timers.get(id));this.timers.delete(id);
    this.entries.update(items=>items.filter(item=>item.id!==id));
  }
}

@Component({selector:'clinic-toasts',imports:[ClinicIcon],template:`
<div class="clinic-toasts" aria-label="Notifications">
@for(item of service.entries();track item.id){
<div class="clinic-toast" [attr.data-tone]="item.tone">
<clinic-icon [name]="item.tone==='success'?'check':'bell'"/>
<p [attr.role]="item.tone==='error'?'alert':'status'">{{item.message}}</p>
<button type="button" aria-label="Dismiss notification" (click)="service.dismiss(item.id)">×</button>
</div>}
</div>`})
export class ClinicToastHost {protected readonly service=inject(ClinicToasts);}

@Component({selector:'clinic-loader',imports:[ClinicIcon],template:`
<div class="clinic-loader" role="status"><span class="clinic-loader-mark"><clinic-icon name="heart-pulse"/></span><strong>{{message()}}</strong></div>`})
export class ClinicLoader {readonly message=input.required<string>();}
