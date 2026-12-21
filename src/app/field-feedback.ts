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
    if(!field.form||!field.willValidate)return;
    const current=this.messages.get(field);
    if(field.hasAttribute('data-custom-validation'))return;
    if(event.type==='invalid'){event.preventDefault();if(Array.from(field.form.elements).find(el=>el.matches('input:invalid,select:invalid,textarea:invalid'))===field)field.focus();}
    if(field.validity.valid){
      if(current){
        field.removeAttribute('aria-invalid');
        const ids=(field.getAttribute('aria-describedby')??'').split(' ').filter(id=>id&&id!==current.id);
        if(ids.length)field.setAttribute('aria-describedby',ids.join(' '));else field.removeAttribute('aria-describedby');
        current.remove();this.messages.delete(field);
      }
    }else if(event.type==='invalid'||event.type==='focusout'||current){
      const message=current??document.createElement('small');
      if(!current){
        message.id='field-feedback-'+(++this.counter);
        message.className='field-error';
        field.after(message);this.messages.set(field,message);
        field.setAttribute('aria-describedby',[field.getAttribute('aria-describedby'),message.id].filter(Boolean).join(' '));
        field.setAttribute('aria-invalid','true');
      }
      const v=field.validity;
      message.textContent=v.customError?field.validationMessage:v.valueMissing?(field.dataset['requiredMessage']??'This field is required.')
        :field.type==='email'?'Please enter a valid email address.'
        :field.type==='tel'?'Please enter a valid mobile number.'
        :field.type==='number'?'Please enter a valid number within the allowed range.'
        :field.type.startsWith('date')?'Please enter a valid date within the allowed range.'
        :'Please check this value.';
    }
  };
  private clearForm=(event:Event)=>{
    if(!(event.target instanceof HTMLFormElement))return;
    for(const field of event.target.querySelectorAll<Field>('input,select,textarea')){
      const note=this.messages.get(field);
      if(!note)continue;
      const ids=(field.getAttribute('aria-describedby')??'').split(' ').filter(id=>id&&id!==note.id);
      if(ids.length)field.setAttribute('aria-describedby',ids.join(' '));else field.removeAttribute('aria-describedby');
      field.removeAttribute('aria-invalid');
      note.remove();
      this.messages.delete(field);
    }
  };
  private checkSubmit=(event:Event)=>{
    const form=event.target;
    if(!(form instanceof HTMLFormElement)||form.hasAttribute('data-manual-validation'))return;
    if(event instanceof SubmitEvent && event.submitter instanceof HTMLButtonElement && event.submitter.formNoValidate)return;
    if(form.reportValidity())return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  constructor(){for(const type of ['invalid','input','change','focusout'])this.root.addEventListener(type,this.onValidation,true);this.root.addEventListener('reset',this.clearForm,true);this.root.addEventListener('submit',this.checkSubmit,true);}
  ngOnDestroy(){for(const type of ['invalid','input','change','focusout'])this.root.removeEventListener(type,this.onValidation,true);this.root.removeEventListener('reset',this.clearForm,true);this.root.removeEventListener('submit',this.checkSubmit,true);}
}



