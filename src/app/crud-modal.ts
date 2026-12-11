import { AfterViewInit, Component, ElementRef, inject, input, output, viewChild } from '@angular/core';
import { ConfirmAction } from './clinic-confirm';

@Component({selector:'clinic-crud-modal',template:`
<dialog #dialog class="crud-dialog" [attr.aria-label]="title()" (cancel)="$event.preventDefault();requestClose()">
 <header><h2>{{title()}}</h2><button type="button" aria-label="Close dialog" class="crud-close" [disabled]="busy()" (click)="requestClose()">×</button></header>
 <div class="modal-content" (input)="dirty=true" (change)="dirty=true"><ng-content/></div>
 <footer><button type="button" class="outline" [disabled]="busy()" (click)="requestClose()">{{formId()?'Cancel':'Close'}}</button>
 @if(formId()){<button class="solid" type="submit" [attr.form]="formId()" [disabled]="busy()">{{busy()?'Saving…':submitLabel()}}</button>}</footer>
</dialog>`})
export class CrudModal implements AfterViewInit {
 readonly title=input.required<string>(); readonly formId=input(''); readonly submitLabel=input('Save');readonly busy=input(false);readonly closed=output<void>();
 private dialog=viewChild.required<ElementRef<HTMLDialogElement>>('dialog');private confirm=inject(ConfirmAction);dirty=false;
 ngAfterViewInit(){this.dialog().nativeElement.showModal();}
 async requestClose(){if(this.busy())return;if(this.formId()&&this.dirty&&!await this.confirm.ask('Discard unsaved changes?'))return;this.closed.emit();}
}

