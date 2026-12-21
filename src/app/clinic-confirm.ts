import { Component, ElementRef, Injectable, OnDestroy, effect, inject, signal, viewChild } from '@angular/core';

@Injectable({providedIn:'root'})
export class ConfirmAction {
  readonly prompt=signal('');
  readonly detail=signal('');readonly confirmLabel=signal('Confirm');
  private resolve?: (accepted:boolean)=>void;
  ask(message:string,options?:{detail:string;confirmLabel:string}):Promise<boolean> {
    if(this.resolve)return Promise.resolve(false);
    return new Promise(resolve=>{this.resolve=resolve;this.detail.set(options?.detail??'');this.confirmLabel.set(options?.confirmLabel??'Confirm');this.prompt.set(message);});
  }
  answer(accepted:boolean) {this.resolve?.(accepted);this.resolve=undefined;this.prompt.set('');}
}

@Component({selector:'clinic-confirm',template:`
  <dialog #modal class="confirm-modal" aria-labelledby="confirm-title" (cancel)="action.answer(false)">
    <h2 id="confirm-title">{{action.prompt()}}</h2>@if(action.detail()){<p>{{action.detail()}}</p>}
    <div class="actions"><button autofocus class="outline" (click)="action.answer(false)">Cancel</button>
    <button class="solid" (click)="action.answer(true)">{{action.confirmLabel()}}</button></div>
  </dialog>`})
export class ClinicConfirm implements OnDestroy {
  protected action=inject(ConfirmAction);
  private dialog=viewChild<ElementRef<HTMLDialogElement>>('modal');
  constructor(){effect(()=>{
    const dialog=this.dialog()?.nativeElement;
    if(this.action.prompt()){if(dialog&&!dialog.open)dialog.showModal();}
    else if(dialog?.open)dialog.close();
  });}
  ngOnDestroy(){this.action.answer(false);}
}


