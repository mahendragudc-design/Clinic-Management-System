import { AfterViewInit, Directive, ElementRef, OnDestroy, inject } from '@angular/core';
import flatpickr from 'flatpickr';
import type { Instance } from 'flatpickr/dist/types/instance';

@Directive({
  selector: 'input[type=date], input[type=datetime-local]',
  host: { '(click)': 'open($event)', '(keydown.alt.arrowdown)': 'open($event)', '(keydown.escape)': 'closeFromField($event)', 'aria-haspopup': 'dialog' },
})
export class ClinicCalendar implements AfterViewInit, OnDestroy {
  private readonly field = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;
  private calendar?: Instance;
  private positioning?: AbortController;
  private time?: {hour:HTMLSelectElement; minute:HTMLSelectElement; meridiem:HTMLSelectElement; apply:HTMLButtonElement; cancel:HTMLButtonElement; clear:HTMLButtonElement; today:HTMLButtonElement};

  ngAfterViewInit() {
    const field = this.field;
    const withTime = field.type === 'datetime-local';
    // The form keeps its native input, ISO value, Angular bindings and validation.
    this.calendar = flatpickr(document.createElement('input'), {
      positionElement: field,
      position: instance => this.place(instance),
      appendTo: field.closest('dialog') ?? undefined,
      enableTime: false,
      closeOnSelect: !withTime,
      disableMobile: true,
      clickOpens: false,
      dateFormat: 'Y-m-d',
      ignoredFocusElements: [field],
      onOpen: (_, __, instance) => {
        this.positioning?.abort();
        this.positioning = new AbortController();
        const options = { capture: true, signal: this.positioning.signal };
        window.addEventListener('scroll', () => this.place(instance), options);
        window.addEventListener('resize', () => this.place(instance), options);
        window.visualViewport?.addEventListener('resize',()=>this.place(instance),options);
        window.visualViewport?.addEventListener('scroll',()=>this.place(instance),options);
        this.place(instance);
      },
      onClose: () => this.positioning?.abort(),
      onChange: (_, value) => {
        if(!withTime)this.commit(value);
      },
    });
    this.calendar.calendarContainer.classList.add('clinic-calendar-popup');
    if(withTime)this.makeTimeControls();
  }

  private commit(value:string){
    this.field.value=value;
    this.field.dispatchEvent(new Event('input',{bubbles:true}));
    this.field.dispatchEvent(new Event('change',{bubbles:true}));
  }

  private makeTimeControls(){
    const calendar=this.calendar!;
    const footer=document.createElement('div');
    footer.className='clinic-calendar-controls';
    const title=document.createElement('strong');
    title.textContent='Select time · IST';
    const fields=document.createElement('div');
    fields.className='clinic-calendar-time';
    const select=(label:string, values:string[])=>{
      const wrapper=document.createElement('label');
      wrapper.textContent=label;
      const control=document.createElement('select');
      control.setAttribute('aria-label',label);
      for(const value of values)control.add(new Option(value,value));
      wrapper.append(control);fields.append(wrapper);return control;
    };
    const hour=select('Hour',Array.from({length:12},(_,n)=>String(n+1).padStart(2,'0')));
    const minute=select('Minute',Array.from({length:60},(_,n)=>String(n).padStart(2,'0')));
    const meridiem=select('AM / PM',['AM','PM']);
    const actions=document.createElement('div');
    actions.className='clinic-calendar-actions';
    const button=(label:string,action:()=>void)=>{
      const item=document.createElement('button');
      item.type='button';item.textContent=label;item.addEventListener('click',action);actions.append(item);return item;
    };
    const today=button('Today',()=>{
      const value=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
      calendar.setDate(value,false);
    });
    const clear=button('Clear',()=>{this.commit('');calendar.close();this.field.focus();});
    const cancel=button('Cancel',()=>{calendar.close();this.field.focus();});
    const apply=button('Apply Date & Time',()=>{
      const date=calendar.selectedDates[0];
      if(!date){calendar.calendarContainer.querySelector<HTMLElement>('.flatpickr-day:not(.flatpickr-disabled)')?.focus();return;}
      const h=Number(hour.value)%12+(meridiem.value==='PM'?12:0);
      const value=calendar.formatDate(date,'Y-m-d')+'T'+String(h).padStart(2,'0')+':'+minute.value;
      if((this.field.min&&value<this.field.min)||(this.field.max&&value>this.field.max)){
        apply.setCustomValidity('Choose a date and time within the allowed range.');
        apply.reportValidity();
        return;
      }
      this.commit(value);calendar.close();this.field.focus();
    });
    for(const control of [hour,minute,meridiem])control.addEventListener('change',()=>apply.setCustomValidity(''));
    apply.className='primary';
    footer.append(title,fields,actions);calendar.calendarContainer.append(footer);
    this.time={hour,minute,meridiem,apply,cancel,clear,today};
  }

  open(event: Event) {
    if (this.field.disabled || this.field.readOnly || !this.calendar) return;
    event.preventDefault();
    this.calendar.set('minDate', this.field.min.slice(0,10) || undefined);
    this.calendar.set('maxDate', this.field.max.slice(0,10) || undefined);
    this.calendar.setDate(this.field.value.slice(0,10), false);
    if(this.time){
      const [hour,minute]=(this.field.value.split('T')[1] || '09:00').split(':').map(Number);
      this.time.hour.value=String(hour%12||12).padStart(2,'0');
      this.time.minute.value=String(minute).padStart(2,'0');
      this.time.meridiem.value=hour>=12?'PM':'AM';
      this.time.clear.hidden=this.field.required;
      this.time.apply.setCustomValidity('');
    }
    this.calendar.open();
    this.calendar.calendarContainer.querySelector<HTMLElement>('.selected, .today, .flatpickr-day:not(.flatpickr-disabled)')?.focus();
  }

  closeFromField(event: Event) {
    if (!this.calendar?.isOpen) return;
    event.preventDefault();
    event.stopPropagation();
    this.calendar.close();
  }

  private place(instance: Instance) {
    const popup = instance.calendarContainer;
    const field = this.field.getBoundingClientRect();
    const gutter = 8;
    const width = document.documentElement.clientWidth;
    const height = document.documentElement.clientHeight;
    const below = height - field.bottom - gutter;
    const above = field.top - gutter;
    const popupHeight = Math.min(popup.offsetHeight, height - gutter * 2);
    const top = below >= popupHeight || below >= above ? field.bottom + gutter : field.top - popupHeight - gutter;
    Object.assign(popup.style, {
      position: 'fixed', right: 'auto', margin: '0', maxHeight: (height - gutter * 2) + 'px',
      overflowY: popup.scrollHeight > height - gutter * 2 ? 'auto' : 'visible', top: Math.max(gutter, Math.min(top, height - popupHeight - gutter)) + 'px',
      left: Math.max(gutter, Math.min(field.left, width - popup.offsetWidth - gutter)) + 'px',
    });
  }

  ngOnDestroy() { this.positioning?.abort(); this.calendar?.destroy(); }
}
