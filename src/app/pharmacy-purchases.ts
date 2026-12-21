import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ClinicApi, Session } from './clinic-api';
import { ClinicCalendar } from './clinic-calendar';
import { ConfirmAction } from './clinic-confirm';
import { CrudModal } from './crud-modal';
import { documentMoney, renderClinicalDocument, type DocumentMode } from './clinical-pdf';

interface Choice {id:string;name:string;active:boolean;strength?:string;defaultPurchasePrice?:number;defaultSellingPrice?:number;taxRate?:number}
interface PurchaseLine {medicineId:string;batch:string;manufactured:string|null;expiry:string;quantity:number;freeQuantity:number;unitCost:number;sellingPrice:number;mrp:number|null;discount:number;taxRate:number}
interface PurchaseRow {id:string;supplierName:string;supplierInvoice:string;purchaseDate:string;total:number;paid:number;confirmed?:string;version:string}
interface Purchase extends PurchaseRow {subtotal:number;discount:number;tax:number;paymentMethod:string;remarks?:string;items:(PurchaseLine&{id:string;medicineName:string;total:number;tax:number})[]}
const blankLine=():PurchaseLine=>({medicineId:'',batch:'',manufactured:null,expiry:'',quantity:1,freeQuantity:0,unitCost:0,sellingPrice:0,mrp:null,discount:0,taxRate:0});

@Component({
  selector:'clinic-pharmacy-purchases',
  imports:[FormsModule,ClinicCalendar,CrudModal],
  template:`
    <section class="card crud-list">
      <header><div><h2>Purchase Register</h2><p>Review supplier invoices and confirm stock receipts.</p></div>
        <button class="solid" type="button" (click)="openDraft()">+ New purchase</button></header>
      <div class="crud-toolbar"><label>Supplier <select aria-label="Filter purchase supplier" [ngModel]="supplierFilter" (ngModelChange)="supplierFilter=$event;load(1)">
        <option value="">All suppliers</option>@for(s of suppliers();track s.id){<option [value]="s.id">{{s.name}}</option>}</select></label>
        <label>Find supplier <input type="search" aria-label="Search purchase suppliers" (change)="findSuppliers($any($event.target).value)"></label>
        <strong>Confirmed outstanding {{money(result().outstanding)}}</strong>
      </div>
      @if(error()&&!creating()&&!selected()){<p role="alert" class="field-error">{{error()}}</p>}
      @if(notice()){<p role="status" class="settings-success">{{notice()}}</p>}
      <div class="crud-scroll"><table aria-label="Purchase register"><thead><tr><th>Supplier invoice</th><th>Supplier</th><th>Date</th><th>Purchase status</th><th>Total</th><th>Paid</th><th>Balance</th><th>Actions</th></tr></thead>
      <tbody>@for(row of result().rows;track row.id){<tr><td>{{row.supplierInvoice}}</td><td>{{row.supplierName}}</td><td>{{row.purchaseDate}}</td><td>{{row.confirmed?'Confirmed':'Draft'}}</td>
      <td>{{money(row.total)}}</td><td>{{money(row.paid)}}</td><td>{{money(row.total-row.paid)}}</td><td><button class="outline" type="button" (click)="view(row.id)">View purchase</button></td></tr>}
      @empty{<tr><td colspan="8">No purchase invoices found.</td></tr>}</tbody></table></div>
      <footer class="crud-pager"><span>{{result().count}} purchases · Page {{result().page}}</span><button class="outline" [disabled]="result().page<=1" (click)="load(result().page-1)">Previous</button><button class="outline" [disabled]="result().page*10>=result().count" (click)="load(result().page+1)">Next</button></footer>
    </section>
    @if(creating()){
      <clinic-crud-modal title="New Medicine Purchase" subtitle="Create a draft before recording stock" [premium]="true" formId="purchase-draft" submitLabel="Save Draft" [busy]="busy()" (closed)="creating.set(false)">
        <form id="purchase-draft" class="entry-form" #draft (submit)="$event.preventDefault();save(draft)">
          <div class="crud-form">
            <label>Supplier *<select name="supplierId" required><option value="">Select supplier</option>@for(s of suppliers();track s.id){@if(s.active){<option [value]="s.id">{{s.name}}</option>}}</select></label>
            <label>Supplier invoice number *<input name="supplierInvoice" maxlength="80" required></label>
            <label>Purchase date *<input name="purchaseDate" type="date" [value]="today" [max]="today" required></label>
            <label>Payment method *<select name="paymentMethod"><option>Credit</option><option>Cash</option><option>UPI</option><option>Card</option><option>Bank Transfer</option></select></label>
            <label>Paid amount (₹)<input name="paid" type="number" min="0" step=".01" value="0" required></label>
            <label>Remarks<textarea name="remarks" maxlength="500"></textarea></label>
          </div>
          <label>Find active medicine<input type="search" (change)="findMedicines($any($event.target).value)"></label>
          @for(line of lines();track line;let i=$index){
            <fieldset class="purchase-line"><legend>Medicine {{i+1}}</legend><div class="crud-form">
            <label>Medicine *<select [name]="'medicine'+i" [attr.name]="'medicine'+i" required [ngModel]="line.medicineId" (ngModelChange)="selectMedicine(line,$event)"><option value="">Select medicine</option>
            @for(m of medicines();track m.id){@if(m.active){<option [value]="m.id">{{m.name}} {{m.strength}}</option>}}</select></label>
            <label>Batch *<input [name]="'batch'+i" [attr.name]="'batch'+i" required maxlength="64" [(ngModel)]="line.batch"></label>
            <label>Manufactured<input type="date" [name]="'manufactured'+i" [attr.name]="'manufactured'+i" [(ngModel)]="line.manufactured"></label>
            <label>Expiry *<input type="date" [name]="'expiry'+i" [attr.name]="'expiry'+i" required [min]="today" [(ngModel)]="line.expiry"></label>
            <label>Purchased quantity *<input [name]="'quantity'+i" [attr.name]="'quantity'+i" type="number" min="1" max="1000000" step="1" required [(ngModel)]="line.quantity"></label>
            <label>Free quantity<input [name]="'free'+i" [attr.name]="'free'+i" type="number" min="0" max="1000000" step="1" required [(ngModel)]="line.freeQuantity"></label>
            <label>Purchase price (₹) *<input [name]="'cost'+i" [attr.name]="'cost'+i" type="number" min="0" step=".01" required [(ngModel)]="line.unitCost"></label>
            <label>Selling price (₹) *<input [name]="'price'+i" [attr.name]="'price'+i" type="number" min="0" step=".01" required [(ngModel)]="line.sellingPrice"></label>
            <label>MRP (₹)<input [name]="'mrp'+i" [attr.name]="'mrp'+i" type="number" min="0" step=".01" [(ngModel)]="line.mrp"></label>
            <label>Line discount (₹)<input [name]="'discount'+i" [attr.name]="'discount'+i" type="number" min="0" step=".01" required [(ngModel)]="line.discount"></label>
            <label>Tax rate (%)<input [name]="'tax'+i" [attr.name]="'tax'+i" type="number" min="0" max="100" step=".01" required [(ngModel)]="line.taxRate"></label>
            @if(lines().length>1){<div class="actions"><button type="button" class="outline" (click)="removeLine(i)">Remove item</button></div>}
            </div></fieldset>
          }
          <div class="actions"><button type="button" class="outline" [disabled]="lines().length>=40" (click)="addLine()">+ Add medicine line</button></div>
          @if(error()){<p role="alert" class="field-error">{{error()}}</p>}
        </form>
      </clinic-crud-modal>
    }
    @if(selected();as p){
      <clinic-crud-modal [title]="p.confirmed?'Confirmed Purchase':'Draft Purchase'" [premium]="true" [busy]="busy()" (closed)="selected.set(null)">
        <p><strong>{{p.supplierName}}</strong> · {{p.supplierInvoice}} · {{p.purchaseDate}}</p>
        <div class="crud-scroll"><table aria-label="Purchase items"><thead><tr><th>Medicine</th><th>Batch</th><th>Qty</th><th>Free</th><th>Tax</th><th>Total</th></tr></thead>
        <tbody>@for(row of p.items;track row.id){<tr><td>{{row.medicineName}}</td><td>{{row.batch}}</td><td>{{row.quantity}}</td><td>{{row.freeQuantity}}</td><td>{{money(row.tax)}}</td><td>{{money(row.total)}}</td></tr>}</tbody></table></div>
        <p>Subtotal {{money(p.subtotal)}} · Discount {{money(p.discount)}} · Tax {{money(p.tax)}}</p>
        <p><strong>Total {{money(p.total)}}</strong> · Paid {{money(p.paid)}} · Outstanding {{money(p.total-p.paid)}}</p>
        <p>{{p.remarks}}</p>
        <div class="actions">
          @if(!p.confirmed){<button type="button" class="solid" [disabled]="busy()" (click)="confirm(p)">Confirm purchase</button>}
          @else{<button type="button" class="outline" (click)="export(p,'view')">View PDF</button><button type="button" class="outline" (click)="export(p,'print')">Print</button><button type="button" class="solid" (click)="export(p,'download')">Download purchase PDF</button>}
        </div>
        @if(error()){<p role="alert" class="field-error">{{error()}}</p>}
      </clinic-crud-modal>
    }
  `,
  styles:['.purchase-line{min-width:0;border:1px solid var(--edge);border-radius:10px;padding:.75rem}.purchase-line legend{padding:0 .4rem;font-weight:650}']
})
export class PharmacyPurchases {
  readonly session=input.required<Session>();
  private readonly api=inject(ClinicApi);
  private readonly confirmation=inject(ConfirmAction);
  readonly money=documentMoney;
  readonly today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date());
  readonly creating=signal(false);
  readonly selected=signal<Purchase|null>(null);
  readonly suppliers=signal<Choice[]>([]);
  readonly medicines=signal<Choice[]>([]);
  readonly lines=signal<PurchaseLine[]>([]);
  readonly result=signal({rows:[] as PurchaseRow[],page:1,count:0,outstanding:0});
  readonly busy=signal(false);
  readonly error=signal('');
  readonly notice=signal('');
  supplierFilter='';
  private requestId='';
  constructor(){void this.load(1);void this.findSuppliers('');}
  async load(page:number){
    try{this.result.set(await firstValueFrom(this.api.get<ReturnType<typeof this.result>>('/pharmacy/purchases/',{page,...(this.supplierFilter?{supplierId:this.supplierFilter}:{})})));}
    catch{this.error.set('Unable to load purchase invoices.');}
  }
  async findSuppliers(search:string){
    try{const data=await firstValueFrom(this.api.get<{rows:Choice[]}>('/pharmacy/suppliers',{search}));
      this.suppliers.update(prev=>[...new Map([...prev,...data.rows].map(row=>[row.id,row])).values()]);}
    catch{this.error.set('Unable to search suppliers.');}
  }
  async findMedicines(search:string){
    try{const data=await firstValueFrom(this.api.get<{rows:Choice[]}>('/pharmacy/medicines',{search}));
      this.medicines.update(prev=>[...new Map([...prev,...data.rows].map(row=>[row.id,row])).values()]);}
    catch{this.error.set('Unable to search medicines.');}
  }
  openDraft(){this.error.set('');this.notice.set('');this.requestId=crypto.randomUUID();this.lines.set([blankLine()]);this.creating.set(true);void this.findMedicines('');}
  addLine(){this.lines.update(lines=>[...lines,blankLine()]);}
  removeLine(index:number){this.lines.update(lines=>lines.filter((_,i)=>i!==index));}
  selectMedicine(line:PurchaseLine,id:string){
    const medicine=this.medicines().find(x=>x.id===id);line.medicineId=id;
    if(medicine){line.unitCost=medicine.defaultPurchasePrice??0;line.sellingPrice=medicine.defaultSellingPrice??0;line.taxRate=medicine.taxRate??0;}
  }
  async save(form:HTMLFormElement){
    if(this.busy()||!form.reportValidity())return;
    const data=new FormData(form);
    this.busy.set(true);this.error.set('');
    try{
      const created=await firstValueFrom(this.api.post<{id:string}>('/pharmacy/purchases/',{
        requestId:this.requestId,supplierId:data.get('supplierId'),supplierInvoice:data.get('supplierInvoice'),
        purchaseDate:data.get('purchaseDate'),paymentMethod:data.get('paymentMethod'),paid:Number(data.get('paid')),
        remarks:data.get('remarks'),items:this.lines().map(x=>({...x,manufactured:x.manufactured||null}))
      }));
      this.creating.set(false);this.notice.set('Purchase draft saved. Stock will be added on confirmation.');
      await this.load(1);await this.view(created.id);
    }catch(e){this.handle(e,'Unable to save the purchase draft.');}
    finally{this.busy.set(false);}
  }
  async view(id:string){this.error.set('');
    try{this.selected.set(await firstValueFrom(this.api.get<Purchase>('/pharmacy/purchases/'+id)));}
    catch(e){this.handle(e,'Unable to open the purchase.');}
  }
  async confirm(p:Purchase){
    if(this.busy()||!await this.confirmation.ask('Confirm this purchase and add all eligible batches to inventory?'))return;
    this.busy.set(true);this.error.set('');
    try{
      await firstValueFrom(this.api.post('/pharmacy/purchases/'+p.id+'/confirm',{version:p.version}));
      this.notice.set('Purchase confirmed. Stock has been added.');
      await this.view(p.id);await this.load(this.result().page);
    }catch(e){this.handle(e,'Unable to confirm the purchase.');}
    finally{this.busy.set(false);}
  }
  async export(p:Purchase,mode:DocumentMode){
    try{await renderClinicalDocument({brand:this.session(),title:'Medicine purchase invoice',filename:'Purchase-'+p.id.slice(0,8),
      fields:[['Purchase number','PUR-'+p.id.slice(0,8)],['Supplier invoice',p.supplierInvoice],['Supplier',p.supplierName],['Date',p.purchaseDate],['Payment method',p.paymentMethod]],
      tables:[{columns:['Medicine','Batch','Qty / Free','Cost','Discount','Tax','Total'],widths:[43,25,21,21,21,18,24],
        rows:p.items.map(x=>[x.medicineName,x.batch,x.quantity+' / '+x.freeQuantity,this.money(x.unitCost),this.money(x.discount),this.money(x.tax),this.money(x.total)])}],
      totals:[['Subtotal',this.money(p.subtotal)],['Discount',this.money(p.discount)],['Tax',this.money(p.tax)],['Total',this.money(p.total)],['Paid',this.money(p.paid)],['Outstanding',this.money(p.total-p.paid)]]
    },mode);}catch(e){this.handle(e,'Unable to generate the purchase PDF.');}
  }
  private handle(e:unknown,message:string){this.error.set((e as {error?:{error?:string}}).error?.error||message);}
}

