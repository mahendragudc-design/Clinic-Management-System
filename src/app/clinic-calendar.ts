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

  ngAfterViewInit() {
    const field = this.field;
    const withTime = field.type === 'datetime-local';
    // The form keeps its native input, ISO value, Angular bindings and validation.
    this.calendar = flatpickr(document.createElement('input'), {
      positionElement: field,
      position: instance => this.place(instance),
      appendTo: field.closest('dialog') ?? undefined,
      enableTime: withTime,
      time_24hr: true,
      disableMobile: true,
      clickOpens: false,
      dateFormat: withTime ? 'Y-m-d\\TH:i' : 'Y-m-d',
      ignoredFocusElements: [field],
      onOpen: (_, __, instance) => {
        this.positioning?.abort();
        this.positioning = new AbortController();
        const options = { capture: true, signal: this.positioning.signal };
        window.addEventListener('scroll', () => this.place(instance), options);
        window.addEventListener('resize', () => this.place(instance), options);
      },
      onClose: () => this.positioning?.abort(),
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
      overflowY: 'auto', top: Math.max(gutter, Math.min(top, height - popupHeight - gutter)) + 'px',
      left: Math.max(gutter, Math.min(field.left, width - popup.offsetWidth - gutter)) + 'px',
    });
  }

  ngOnDestroy() { this.positioning?.abort(); this.calendar?.destroy(); }
}
