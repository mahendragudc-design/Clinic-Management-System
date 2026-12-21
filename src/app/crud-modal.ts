import { AfterViewInit, Component, ElementRef, inject, input, output, viewChild } from '@angular/core';
import { ConfirmAction } from './clinic-confirm';
import { ClinicIcon } from './clinic-ui';

@Component({selector:'clinic-crud-modal',imports:[ClinicIcon],template:`
<dialog #dialog class="crud-dialog" [class.premium-dialog]="premium()" [attr.aria-label]="title()" (cancel)="$event.preventDefault();requestClose()">
 <header><div class="crud-heading">@if(premium()||leadingIcon()){<span class="premium-icon"><clinic-icon [name]="leadingIcon()||'calendar-check'"/></span>}<div><h2>{{title()}}</h2>@if(subtitle()){<p>{{subtitle()}}</p>}</div></div><button type="button" aria-label="Close dialog" class="crud-close" [disabled]="busy()" (click)="requestClose()">×</button></header>
 <div class="modal-content" (input)="dirty=true" (change)="dirty=true"><ng-content/></div>
 <footer><button type="button" class="outline" [disabled]="busy()" (click)="requestClose()">{{formId()?'Cancel':closeLabel()}}</button>
 @if(formId()){<button class="solid" type="submit" [attr.form]="formId()" [disabled]="busy()">@if(busy()){<span class="clinic-button-spinner" aria-hidden="true"></span> Saving…}@else{ {{submitLabel()}} }</button>}</footer>
</dialog>`})
export class CrudModal implements AfterViewInit {
 readonly title=input.required<string>(); readonly formId=input(''); readonly submitLabel=input('Save');readonly busy=input(false);readonly closed=output<void>();
 readonly leadingIcon=input(''); readonly premium=input(false);readonly subtitle=input('');
 readonly closeLabel=input('Close');
 private dialog=viewChild.required<ElementRef<HTMLDialogElement>>('dialog');private confirm=inject(ConfirmAction);dirty=false;
 ngAfterViewInit(){this.dialog().nativeElement.showModal();}
 async requestClose(){if(this.busy())return;if(this.formId()&&this.dirty&&!await this.confirm.ask('Discard unsaved changes?'))return;this.closed.emit();}
}


