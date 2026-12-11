import { AfterViewInit, Directive, ElementRef, OnDestroy, inject } from '@angular/core';
import flatpickr from 'flatpickr';
import type { Instance } from 'flatpickr/dist/types/instance';

@Directive({
  selector: 'input[type=date], input[type=datetime-local]',
  host: { '(click)': 'open($event)', '(keydown.alt.arrowdown)': 'open($event)', 'aria-haspopup': 'dialog' },
})
export class ClinicCalendar implements AfterViewInit, OnDestroy {
  private readonly field = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;
  private calendar?: Instance;

  ngAfterViewInit() {
    const field = this.field;
    const withTime = field.type === 'datetime-local';
    // The form keeps its native input, ISO value, Angular bindings and validation.
    this.calendar = flatpickr(document.createElement('input'), {
      positionElement: field,
      appendTo: field.closest('dialog') ?? undefined,
      enableTime: withTime,
      time_24hr: true,
      disableMobile: true,
      clickOpens: false,
      dateFormat: withTime ? 'Y-m-d\\TH:i' : 'Y-m-d',
      ignoredFocusElements: [field],
      onChange: (_, value) => {
        field.value = value;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new Event('change', { bubbles: true }));
      },
    });
  }

  open(event: Event) {
    if (this.field.disabled || this.field.readOnly || !this.calendar) return;
    event.preventDefault();
    this.calendar.set('minDate', this.field.min || undefined);
    this.calendar.set('maxDate', this.field.max || undefined);
    this.calendar.setDate(this.field.value, false);
    this.calendar.open();
    this.calendar.calendarContainer.querySelector<HTMLElement>('.selected, .today, .flatpickr-day:not(.flatpickr-disabled)')?.focus();
  }

  ngOnDestroy() { this.calendar?.destroy(); }
}
