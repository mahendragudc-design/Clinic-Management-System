import { Directive, ElementRef, OnDestroy, inject } from '@angular/core';

type Field=HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

@Directive({selector:'[clinicFieldFeedback]'})
export class FieldFeedback implements OnDestroy {
  private root=inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private messages=new WeakMap<Field,HTMLElement>();
  private counter=0;
  private onValidation=(event:Event)=>{
    const field=event.target;
    if(!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement))return;
    const current=this.messages.get(field);
    if(field.validity.valid){
      if(current){
        field.removeAttribute('aria-invalid');
        const ids=(field.getAttribute('aria-describedby')??'').split(' ').filter(id=>id&&id!==current.id);
        if(ids.length)field.setAttribute('aria-describedby',ids.join(' '));else field.removeAttribute('aria-describedby');
        current.remove();this.messages.delete(field);
      }
    }else if(event.type==='invalid'||current){
      const message=current??document.createElement('small');
      if(!current){
        message.id='field-feedback-'+(++this.counter);
        message.className='field-error';
        field.after(message);this.messages.set(field,message);
        field.setAttribute('aria-describedby',[field.getAttribute('aria-describedby'),message.id].filter(Boolean).join(' '));
        field.setAttribute('aria-invalid','true');
      }
      message.textContent=field.validationMessage;
    }
  };
  constructor(){for(const type of ['invalid','input','change'])this.root.addEventListener(type,this.onValidation,true);}
  ngOnDestroy(){for(const type of ['invalid','input','change'])this.root.removeEventListener(type,this.onValidation,true);}
}

