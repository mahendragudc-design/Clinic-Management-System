import { Component, Directive, forwardRef, input, signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { ClinicCalendar } from './clinic-calendar';

@Directive()
abstract class CalendarValue implements ControlValueAccessor {
  readonly name=input('');
  readonly label=input.required<string>();
  readonly minDate=input('');
  readonly maxDate=input('');
  readonly required=input(false);
  readonly requiredMessage=input('');
  readonly disabled=input(false);
  readonly initial=input('');
  readonly value=signal<string|null>(null);
  readonly formDisabled=signal(false);
  private changed=(value:string)=>{};
  private touched=()=>{};

  writeValue(value:string|null){this.value.set(value??'');}
  registerOnChange(fn:(value:string)=>void){this.changed=fn;}
  registerOnTouched(fn:()=>void){this.touched=fn;}
  setDisabledState(disabled:boolean){this.formDisabled.set(disabled);}
  inputChanged(value:string){this.changed(value);}
  blur(){this.touched();}
}

@Component({
  selector:'app-date-picker',
  imports:[ClinicCalendar],
  providers:[{provide:NG_VALUE_ACCESSOR,useExisting:forwardRef(()=>AppDatePickerComponent),multi:true}],
  template:`<label>{{label()}}<input type="date" [attr.name]="name()||null" [value]="value() ?? initial()"
    [min]="minDate()" [max]="maxDate()" [required]="required()" [attr.data-required-message]="requiredMessage()||null" [disabled]="disabled() || formDisabled()"
    (input)="inputChanged($any($event.target).value)" (blur)="blur()"></label>`
})
export class AppDatePickerComponent extends CalendarValue {}

@Component({
  selector:'app-date-time-picker',
  imports:[ClinicCalendar],
  providers:[{provide:NG_VALUE_ACCESSOR,useExisting:forwardRef(()=>AppDateTimePickerComponent),multi:true}],
  template:`<label>{{label()}}<input type="datetime-local" [attr.name]="name()||null" [value]="value() ?? initial()"
    [min]="minDate()" [max]="maxDate()" [required]="required()" [attr.data-required-message]="requiredMessage()||null" [disabled]="disabled() || formDisabled()"
    (input)="inputChanged($any($event.target).value)" (blur)="blur()"></label>`
})
export class AppDateTimePickerComponent extends CalendarValue {}

export interface DateRange {from:string;to:string;}
@Component({
  selector:'app-date-range-picker',
  imports:[AppDatePickerComponent],
  providers:[{provide:NG_VALUE_ACCESSOR,useExisting:forwardRef(()=>AppDateRangePickerComponent),multi:true}],
  template:`
    <app-date-picker name="from" label="From date" [initial]="range().from" [maxDate]="range().to"
      [required]="required()" [attr.data-required-message]="requiredMessage()||null" [disabled]="disabled()" (input)="update('from',$any($event.target).value)" (focusout)="blur()"/>
    <app-date-picker name="to" label="To date" [initial]="range().to" [minDate]="range().from"
      [required]="required()" [attr.data-required-message]="requiredMessage()||null" [disabled]="disabled()" (input)="update('to',$any($event.target).value)" (focusout)="blur()"/>
  `
})
export class AppDateRangePickerComponent implements ControlValueAccessor {
  readonly required=input(false);
  readonly requiredMessage=input('');
  readonly range=signal<DateRange>({from:'',to:''});
  readonly disabled=signal(false);
  private changed=(value:DateRange)=>{};
  private touched=()=>{};
  writeValue(value:DateRange|null){this.range.set(value??{from:'',to:''});}
  registerOnChange(fn:(value:DateRange)=>void){this.changed=fn;}
  registerOnTouched(fn:()=>void){this.touched=fn;}
  setDisabledState(disabled:boolean){this.disabled.set(disabled);}
  update(key:keyof DateRange,value:string){this.range.update(range=>({...range,[key]:value}));this.changed(this.range());}
  blur(){this.touched();}
}

