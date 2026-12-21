import { ClinicToastHost, ClinicToasts } from './clinic-feedback';
import { CrudModal } from './crud-modal';
import { SubscriptionAdmin, SubscriptionStatusCard } from './clinic-subscription';
import { CollectionReports } from './collection-reports';
import { RecordDirectory } from './record-directory';
import { Communications, Pharmacy } from './clinic-extensions';
import { FieldFeedback } from './field-feedback';
import { ConfirmAction, ClinicConfirm } from './clinic-confirm';
import { ClinicIcon, ClinicDataTable, DisplayPreferences } from './clinic-ui';
import { ClinicDashboard } from './clinic-dashboard';
import { ClinicCalendar } from './clinic-calendar';
import {
  Component,

  ViewEncapsulation,
  computed,

  inject,
  signal,

} from '@angular/core';
import { UpiPanel } from './upi';
import { CareMode, PatientCare } from './patient-care';
import { DentalChart } from './dental-chart';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import {
  AncRecord,
  Appointment,
  ClinicApi,
  ClinicCredentials,
  Dashboard,
  FollowUp,
  Patient,
  PregnancyProfile,
  Session,
} from './clinic-api';

const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const daysBetween = (start: string, end: string) =>
  Math.floor((Date.parse(end) - Date.parse(start)) / 86400000);
const blankVisit = (): AncRecord => ({
  date: today(),
  type: 'ANC Checkup',
  complaints: '',
  weight: null,
  bloodPressure: '',
  pulse: null,
  temperature: null,
  hemoglobin: null,
  urineProtein: '',
  urineSugar: '',
  fetalAssessment: '',
  examination: '',
  diagnosis: '',
  advice: '',
  nextVisit: null,
  highRiskReview: false,
  completed: false,
});

@Component({
  selector: 'app-root',
  hostDirectives: [FieldFeedback],
  imports: [ClinicToastHost, CollectionReports, SubscriptionAdmin, SubscriptionStatusCard, Communications, Pharmacy, CrudModal, RecordDirectory, ClinicConfirm, ClinicDashboard, ClinicIcon, ClinicDataTable, ClinicCalendar, FormsModule, NgTemplateOutlet, DentalChart, PatientCare, UpiPanel],
  encapsulation: ViewEncapsulation.None,
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private readonly confirmAction = inject(ConfirmAction);
  private readonly api = inject(ClinicApi);
  private readonly credentials = inject(ClinicCredentials);
  protected readonly ui = inject(DisplayPreferences);
  protected readonly popover = signal('');
  protected readonly seen = signal<string[]>([]);
  protected readonly alerts = computed(() => (this.dashboard()?.appointments ?? []).filter(a=>!['Cancelled','Completed','No Show'].includes(a.status)));
  protected readonly unread = computed(() => this.alerts().filter(a=>!this.seen().includes(a.id)).length);
  protected openMenu(key:string) {
    this.popover.update(old=>old===key?'':key);
    if(key==='alerts')this.seen.set(this.alerts().map(a=>a.id));
  }
  protected navLabel(value:string) {
    const hi:Record<string,string>={Dashboard:'डैशबोर्ड',Patients:'मरीज़',Appointments:'अपॉइंटमेंट',Visits:'परामर्श',Prescriptions:'प्रिस्क्रिप्शन',Billing:'बिलिंग',Reports:'रिपोर्ट',Settings:'सेटिंग्स','Follow-ups':'फ़ॉलो-अप','Dental Chart':'डेंटल चार्ट','Pregnancy Tracking':'गर्भावस्था ट्रैकिंग'};
    return this.ui.locale()==='hi-IN' ? hi[value] ?? value : value;
  }
  protected readonly groups = computed(()=>{
    const modules=this.session()?.modules??[];
    return [{title:'Workspace',items:modules.filter(m=>m.core&&!['Billing','Reports','Settings','Pharmacy & Inventory'].includes(m.name))},
      {title:'Specialty care',items:modules.filter(m=>!m.core)},
      {title:'Management',items:modules.filter(m=>['Billing','Reports','Settings','Pharmacy & Inventory'].includes(m.name))}].filter(g=>g.items.length);
  });
  protected readonly communicationAppointment = signal('');
  protected openCommunication(id: string) {
    this.communicationAppointment.set(id);
    this.navigate('Communications');
  }
  protected readonly query = signal('');
  protected readonly results = signal<Patient[]>([]);
  protected readonly session = signal<Session | null>(null);
  protected readonly subscriptionBlocked = computed(() => {
    const session = this.session();
    return !!session && !['Legacy','Active','Trial Active','Expiring Soon'].includes(session.subscription.status);
  });
  protected readonly subscriptionOpen = signal(false);
  protected readonly subscriptionReminder = signal(false);
  protected readonly page = signal(this.hashPage());
  protected readonly sidebar = signal(false);
  protected readonly message = signal('');
  protected readonly authMode = signal<'login' | 'setup'>('login');
  protected readonly busy = signal(false);
  protected readonly dashboard = signal<Dashboard | null>(null);
  protected readonly patients = signal<Patient[]>([]);
  protected readonly directorySort = signal('name');
  protected readonly scheduleFilter = signal('');
  protected readonly visibleAppointments = computed(()=>this.appointments().filter(a=>!this.scheduleFilter()||a.status===this.scheduleFilter()));
  protected readonly directoryFilter = signal('');
  private directoryVersion = 0;
  protected filterDirectory(value:string){ this.directoryFilter.set(value); this.loadPatients(1); }
  protected readonly patientPage = signal(1);
  protected readonly patientPageSize = signal(10);
  protected readonly patientPages = computed(() => Math.max(1, Math.ceil(this.patientCount() / this.patientPageSize())));
  protected readonly patientPageButtons = computed(() => {
    const start = Math.max(1, Math.min(this.patientPage() - 1, this.patientPages() - 2));
    return Array.from({ length: Math.min(3, this.patientPages()) }, (_, index) => start + index);
  });
  protected readonly patientCount = signal(0);
  protected readonly directoryPage=computed<'Patients'|'Appointments'|'Billing'|null>(()=>{const p=this.page()==='Patient 360°'?'Patients':this.page();return (p==='Patients'||p==='Appointments'||p==='Billing')&&this.session()?.modules.some(m=>m.name===p)?p:null;});
  protected readonly bookingPatient=signal<Patient|null>(null);
  protected directoryMove(event:{page:string;patient:Patient}){this.navigate(event.page);if(event.page==='Appointments')this.bookingPatient.set(event.patient);else this.openPatient(event.patient);}
  protected readonly careMode = computed<CareMode | null>(() => {
    const page = this.page();
    if (!this.session()?.modules.some((module) => module.name === page)) return null;
    return page === 'Visits' || page === 'Prescriptions' || page === 'Patient Reports' || page === 'Billing' ? page : null;
  });
  protected readonly followUps = signal<FollowUp[]>([]);
  protected readonly appointments = signal<Appointment[]>([]);
  protected readonly doctors = signal<{ id: string; displayName: string }[]>([]);
  protected readonly appointmentStatus = [
    'Scheduled',
    'Confirmed',
    'Waiting',
    'In Progress',
    'Completed',
    'Cancelled',
    'No Show',
  ];
  protected readonly appointmentEdit = signal<Appointment | null>(null);
  protected readonly selected = signal<Patient | null>(null);
  protected readonly pregnancyProfile = signal<PregnancyProfile | null>(null);
  protected readonly visit = signal(blankVisit());
  protected readonly specialties = [
    'general',
    'gynecology',
    'dental',
    'pediatrics',
    'orthopedics',
    'dermatology',
    'ent',
    'ophthalmology',
    'physiotherapy',
    'homeopathy',
    'ayurveda',
    'other',
  ];
  protected readonly setupSpecialties = signal(['general']);
  protected readonly pregnancyModule = computed(() =>
    this.session()?.modules.some((module) => module.code === 'pregnancy'),
  );
  protected readonly dentalModule = computed(() =>
    this.session()?.modules.some((module) => module.code === 'dental-chart'),
  );
  protected readonly registryModules = computed(
    () => this.session()?.modules.filter((module) => module.core) ?? [],
  );
  protected readonly profileModules = computed(()=>this.session()?.modules.filter(m=>['Visits','Prescriptions','Patient Reports','Dental Chart','Pregnancy Tracking','Billing'].includes(m.name)) ?? []);
  protected patientSection(page:string) {
    const patient=this.selected(); if(!patient)return;
    this.navigate(page);
    this.openPatient(patient);
  }
  protected readonly currentPregnancy = computed(() => this.pregnancyProfile()?.pregnancies[0]);
  protected readonly visits = computed(() => this.pregnancyProfile()?.visits ?? []);
  protected readonly gestationDays = computed(() => {
    const current = this.currentPregnancy();
    return current ? Math.max(0, daysBetween(current.lmp, this.visit().date || today())) : 0;
  });
  protected readonly age = computed(() => {
    const patient = this.selected();
    if (!patient) return 0;
    const now = today();
    return (
      +now.slice(0, 4) -
      +patient.dateOfBirth.slice(0, 4) -
      Number(now.slice(5) < patient.dateOfBirth.slice(5))
    );
  });
  protected readonly ga = computed(
    () => Math.floor(this.gestationDays() / 7) + ' weeks ' + (this.gestationDays() % 7) + ' days',
  );
  protected readonly timeline = computed(() => {
    const current = this.currentPregnancy();
    if (!current) return [];
    const completed = this.visits().filter((record) => record.completed).length;
    return [
      ['Patients', 'Patient Registration', this.selected()?.number ?? '', 'done'],
      ['clipboard-list', 'Pregnancy Registration', current.registeredOn, 'done'],
      [
        'calendar-days',
        'Pregnancy Tracking',
        current.isActive ? 'Ongoing' : 'Historical',
        current.isActive ? 'active' : 'done',
      ],
      ['heart-pulse', 'ANC Checkups', completed + ' completed', completed ? 'done' : 'pending'],
    ];
  });

  protected chooseAnother() {
    this.selected.set(null);
    this.pregnancyProfile.set(null);
    this.visit.set(blankVisit());
    this.selectionRequest++;
    history.replaceState(null, '');
  }

  protected readonly indicators = computed(() => {
    const current = this.currentPregnancy();
    if (!current) return [];
    const days = this.gestationDays();
    return [
      ['▦', 'LMP', current.lmp, ''],
      ['▦', 'EDD', current.expectedDelivery, ''],
      ['♙', 'Gestational Age', this.ga(), ''],
      [
        '▱',
        'Trimester',
        days < 98 ? 'First trimester' : days < 196 ? 'Second trimester' : 'Third trimester',
        '',
      ],
      ['⚠', 'Risk Classification', current.risk, 'risk'],
      [
        '▦',
        'Next ANC Date',
        this.visits().find((visit) => visit.completed && visit.nextVisit)?.nextVisit ??
          'Unscheduled',
        'next',
      ],
    ];
  });

  private selectionRequest = 0;
  private refreshTimer?: ReturnType<typeof setTimeout>;

  protected readonly patientIdToken = signal(this.readPatientIdToken());
  private readPatientIdToken(){return /^#patient-id\/([A-Za-z0-9_-]{1,1024})$/.exec(location.hash)?.[1]??'';}
  protected readonly checkoutToken = location.hash.startsWith('#pay/') ? location.hash.slice(5) : '';

  protected readonly toasts=inject(ClinicToasts);
  constructor() {
    this.credentials.subscriptionBlocked.subscribe(() => this.checkSubscription());
    if (this.checkoutToken) return;
    this.refreshSession(true);
    addEventListener('hashchange', () => {
      this.patientIdToken.set(this.readPatientIdToken());
      this.page.set(this.hashPage());
      if (this.session()) this.loadPage();
    });
    toObservable(this.query)
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        switchMap((query) =>
          query.trim().length >= 2
            ? this.api.search(query.trim()).pipe(catchError(() => of({ patients: [] })))
            : of({ patients: [] }),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((result) => this.results.set(result.patients));

  }

  private hashPage() { if(this.readPatientIdToken())return 'Patients';
    try {
      return decodeURIComponent(location.hash.slice(1)) || 'Dashboard';
    } catch {
      return 'Dashboard';
    }
  }

  protected navigate(page: string) {
    this.popover.set('');
    if(page!==this.page())this.directoryFilter.set('');
    this.bookingPatient.set(null);
    this.page.set(page);
    this.sidebar.set(false);
    this.query.set('');
    this.message.set('');
    if (this.hashPage() !== page || this.readPatientIdToken()) location.hash = encodeURIComponent(page);
    else this.loadPage();
  }

  protected toggleSidebar() {
    this.sidebar.update((open) => !open);
  }

  protected toggleSpecialty(specialty: string) {
    this.setupSpecialties.update((values) =>
      values.includes(specialty)
        ? values.filter((value) => value !== specialty)
        : [...values, specialty],
    );
  }

  protected authenticate(form: HTMLFormElement) {
    if (this.busy()) return;
    if (this.authMode() === 'setup') {
      const password = form.elements.namedItem('password') as HTMLInputElement;
      const confirmation = form.elements.namedItem('confirmPassword') as HTMLInputElement;
      confirmation.setCustomValidity(confirmation.value && confirmation.value !== password.value ? 'Passwords must match.' : '');
    }
    if (!form.reportValidity()) return;
    const values = Object.fromEntries(new FormData(form));
    this.busy.set(true);
    this.message.set('');
    if (this.authMode() === 'setup') {
      this.api
        .post('/auth/register', {
          ...values,
          specialties: this.setupSpecialties(),
          enablePregnancy: this.setupSpecialties().includes('gynecology'),
        })
        .subscribe({
          next: () => {
            this.authMode.set('login');
            this.busy.set(false);
            this.message.set('Registration received. Clinical access requires Super Admin approval.');
          },
          error: (error) => this.fail(error),
        });
      return;
    }
    this.api.post<{ accessToken: string }>('/auth/login', values).subscribe({
      next: (result) => {
        this.acceptToken(result.accessToken);
        this.loadSession();
      },
      error: (error) => this.fail(error),
    });
  }

  protected logout() {
    this.api.post('/auth/logout', {}).subscribe({
      next: () => this.clearSession(),
      error: (error) => (error.status === 401 ? this.clearSession() : this.fail(error)),
    });
  }

  private clearSession() {
    this.staffNotice.set('');
    this.clinicStaff.set([]);
    this.staffDialog.set(false);
    this.staffEdit.set(null);
    this.subscriptionOpen.set(false);
    this.subscriptionReminder.set(false);
    clearTimeout(this.refreshTimer);
    history.replaceState(null, '');
    this.credentials.clear();
    this.message.set('');
    this.busy.set(false);
    this.session.set(null);
    this.selected.set(null);
    this.pregnancyProfile.set(null);
    this.visit.set(blankVisit());
    this.results.set([]);
    this.patients.set([]);
    this.followUps.set([]);
    this.appointments.set([]);
    this.doctors.set([]);
    this.appointmentEdit.set(null);
    this.dashboard.set(null);
    this.seen.set([]);
    this.popover.set('');
    this.query.set('');
    this.selectionRequest++;
  }

  private acceptToken(accessToken: string) {
    this.credentials.token.set(accessToken);
    clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => this.refreshSession(false), 12 * 60 * 1000);
  }

  private refreshSession(initial: boolean) {
    if (initial) this.busy.set(true);
    this.api.post<{ accessToken: string }>('/auth/refresh', {}).subscribe({
      next: (result) => {
        this.acceptToken(result.accessToken);
        if (initial) this.loadSession();
        else this.checkSubscription();
      },
      error: (error) => {
        this.busy.set(false);
        if (!initial) {
          if (error.status === 401 || error.status === 409) {
            this.clearSession();
            this.message.set('Your session expired. Sign in again.');
          } else {
            this.refreshTimer = setTimeout(() => this.refreshSession(false), 30_000);
          }
        }
      },
    });
  }

  protected checkSubscription() {
    if (this.session()?.clinicRole === 'Super Admin') return;
    this.api.get<Session['subscription']>('/subscription/').subscribe({
      next: subscription => {
        const blocked = this.subscriptionBlocked();
        this.session.update(session => session ? {...session, subscription} : session);
        this.handleReminder();
        if (blocked && !this.subscriptionBlocked()) this.loadSession();
      },
      error: error => this.fail(error)
    });
  }

  private handleReminder() {
    const session = this.session();
    if (session?.subscription.status !== 'Expiring Soon') this.subscriptionReminder.set(false);
    if (session?.clinicRole !== 'Clinic Admin' || !session.subscription.remind) return;
    this.api.post<{show?: boolean} | null>('/subscription/reminder', {}).subscribe({
      next: result => { if (result?.show && this.session()?.subscription.status === 'Expiring Soon') this.subscriptionReminder.set(true); },
      error: error => this.fail(error)
    });
  }

  private loadSession() {
    this.api.get<Session>('/auth/session').subscribe({
      next: (session) => {
        this.session.set(session);
        this.busy.set(false);
        if (session.clinicRole === 'Super Admin' || this.subscriptionBlocked()) return;
        this.handleReminder();
        if (!session.modules.some((module) => module.name === this.page()))
          this.navigate(session.clinicRole === 'Pharmacist' ? 'Pharmacy & Inventory' : 'Dashboard');
        else {
          this.loadPage();
          const patientId = history.state?.patientId;
          if (
            (['Pregnancy Tracking', 'Dental Chart'].includes(this.page()) || this.careMode()) &&
            typeof patientId === 'string' &&
            !this.selected()
          ) {
            this.api.get<Patient>('/patients/' + encodeURIComponent(patientId)).subscribe({
              next: (patient) => this.openPatient(patient),
              error: (error) => this.fail(error),
            });
          }
        }
      },
      error: (error) => this.fail(error),
    });
  }

  protected readonly staffDialog=signal(false);
  protected readonly clinicStaff=signal<{id:string;displayName:string;email:string;clinicRole:string;phoneNumber?:string;registrationNumber?:string}[]>([]);
  protected readonly settingsTabs=[
    {label:'Clinic Profile',icon:'hospital'},{label:'Document Settings',icon:'file-text'},
    {label:'UPI & Payment Settings',icon:'wallet'},{label:'Specializations & Modules',icon:'layers'},
    {label:'Staff & Users',icon:'users'},{label:'My Subscription',icon:'calendar-check'}
  ];
  protected readonly settingsTab=signal('Clinic Profile');
  protected readonly moduleSpecialties=signal<string[]>([]);
  protected readonly modulePregnancy=signal(false);
  protected readonly moduleDental=signal(false);
  protected setSettingsTab(label:string){
    this.settingsTab.set(label);
    if(label==='Specializations & Modules'){
      this.moduleSpecialties.set(this.session()?.specialties.filter(Boolean)??[]);
      this.modulePregnancy.set(this.session()?.pregnancyEnabled??false);
      this.moduleDental.set(this.session()?.dentalEnabled??false);
    }
  }
  protected toggleModuleSpecialty(specialty:string){
    this.moduleSpecialties.update(items=>items.includes(specialty)?items.filter(item=>item!==specialty):[...items,specialty]);
    if(!this.moduleSpecialties().includes('gynecology'))this.modulePregnancy.set(false);
    if(!this.moduleSpecialties().includes('dental'))this.moduleDental.set(false);
  }
  protected saveModuleSettings(){
    if(this.busy()||!this.moduleSpecialties().length)return;
    this.busy.set(true);
    this.api.put('/settings/modules',{specialties:this.moduleSpecialties(),enablePregnancy:this.modulePregnancy(),enableDental:this.moduleDental()}).subscribe({
      next:()=>{this.busy.set(false);this.message.set('Specializations and modules saved.');this.loadSession();},
      error:e=>this.fail(e)
    });
  }
  protected readonly staffSearch=signal('');
  protected readonly staffRole=signal('');
  protected readonly staffActionUser=signal<ReturnType<typeof this.clinicStaff>[number] | null>(null);
  protected showStaffActions(event:MouseEvent,user:ReturnType<typeof this.clinicStaff>[number],menu:HTMLElement){
    const anchor=(event.currentTarget as HTMLElement).getBoundingClientRect();
    this.staffActionUser.set(user);
    if(!menu.matches(':popover-open'))menu.showPopover();
    const width=menu.offsetWidth,height=menu.offsetHeight;
    menu.style.left=Math.max(8,Math.min(innerWidth-width-8,anchor.right-width))+'px';
    menu.style.top=Math.max(8,anchor.bottom+height+12<=innerHeight?anchor.bottom+4:anchor.top-height-4)+'px';
  }
  protected readonly staffRoles=computed(()=>[...new Set(this.clinicStaff().map(u=>u.clinicRole))].sort());
  protected readonly filteredStaff=computed(()=>{
    const query=this.staffSearch().trim().toLowerCase(),role=this.staffRole();
    return this.clinicStaff().filter(u=>(!role||u.clinicRole===role) &&
      [u.displayName,u.email,u.phoneNumber].some(value=>value?.toLowerCase().includes(query)));
  });
  protected readonly logoPreview=signal('');
  protected documentDoctor='';
  protected registrationNumber(){return this.clinicStaff().find(u=>u.id===this.documentDoctor)?.registrationNumber||'';}
  protected previewClinicLogo(event:Event){
    const file=(event.target as HTMLInputElement).files?.[0];
    this.logoPreview.set('');
    if(!file)return;
    if(file.type!=='image/png'||file.size>250000){this.message.set('Choose a PNG smaller than 250 KB.');return;}
    const reader=new FileReader();
    reader.onload=()=>this.logoPreview.set(String(reader.result));
    reader.readAsDataURL(file);
  }
  protected readonly staffEdit=signal<ReturnType<typeof this.clinicStaff>[number] | null>(null);
  protected readonly staffNotice=signal('');
  protected openStaff(user: ReturnType<typeof this.clinicStaff>[number] | null = null) {
    this.staffEdit.set(user); this.staffNotice.set(''); this.staffDialog.set(true);
  }
  protected saveStaff(form:HTMLFormElement) {
    const doctor=this.staffEdit();
    if(!doctor){this.submitRecord('/users',form);return;}
    if(!form.reportValidity()||this.busy())return;
    this.busy.set(true);
    this.api.put('/users/doctors/'+encodeURIComponent(doctor.id),Object.fromEntries(new FormData(form))).subscribe({
      next:()=>this.staffSaved('Doctor details updated.'),
      error:error=>this.fail(error)
    });
  }
  protected async removeDoctor(doctor:ReturnType<typeof this.clinicStaff>[number]) {
    if(this.busy()||!await this.confirmAction.ask('Remove '+doctor.displayName+' from active staff? Existing appointments and medical records will be retained.'))return;
    this.busy.set(true);
    this.api.delete('/users/doctors/'+encodeURIComponent(doctor.id)).subscribe({
      next:()=>this.staffSaved('Doctor removed from active staff.'),
      error:error=>this.fail(error)
    });
  }
  private staffSaved(message:string) {
    this.busy.set(false);this.staffDialog.set(false);this.staffNotice.set(message);this.message.set('');this.loadPage();
  }
  private loadPage() {
    if(this.page()==='Settings' && this.session()?.clinicRole==='Clinic Admin')
      this.api.get<ReturnType<typeof this.clinicStaff>>('/directory/users').subscribe({next:rows=>this.clinicStaff.set(rows),error:e=>this.fail(e)});
    if (!this.session()?.modules.some((module) => module.name === this.page())) return;
    if (this.page() === 'Dashboard')
      this.api.get<Dashboard>('/dashboard').subscribe({
        next: (dashboard) => this.dashboard.set(dashboard),
        error: (error) => this.fail(error),
      });
    if (
      this.page() === 'Patients' ||
      this.page() === 'Pregnancy Tracking' ||
      this.page() === 'Appointments' ||
      this.page() === 'Dental Chart' ||
      this.careMode()
    )
      this.loadPatients(1);
    if (this.page() === 'Appointments') {
      this.loadAppointments();
      this.api.get<{ id: string; displayName: string }[]>('/doctors').subscribe({
        next: (doctors) => this.doctors.set(doctors),
        error: (error) => this.fail(error),
      });
    }
    if (this.page() === 'Follow-ups')
      this.api.get<FollowUp[]>('/follow-ups').subscribe({
        next: (results) => this.followUps.set(results),
        error: (error) => this.fail(error),
      });
  }

  protected loadPatients(page: number) {
    const version = ++this.directoryVersion;
    this.api.search(this.directoryFilter(), page, this.directorySort(), this.patientPageSize()).subscribe({
      next: (result) => {
        if(version!==this.directoryVersion)return;
        this.patients.set(result.patients);
        this.patientCount.set(result.count);
        this.patientPage.set(result.page);
      },
      error: (error) => this.fail(error),
    });
  }

  private loadAppointments() {
    this.api.get<Appointment[]>('/appointments').subscribe({
      next: (records) => this.appointments.set(records),
      error: (error) => this.fail(error),
    });
  }

  protected openPatientProfile(patient: Patient) {
    this.chooseAnother();
    this.navigate('Patient 360°');
    this.bookingPatient.set(patient);
  }

  protected openPatient(patient: Patient) {
    this.selected.set(patient);
    this.query.set('');
    this.pregnancyProfile.set(null);
    this.visit.set(blankVisit());
    const request = ++this.selectionRequest;
    const dental = this.page() === 'Dental Chart' && this.dentalModule();
    const care = this.careMode();
    this.navigate(
      care ??
        (dental ? 'Dental Chart' : this.pregnancyModule() ? 'Pregnancy Tracking' : 'Patients'),
    );
    if(this.page()==='Patients'||this.page()==='Billing')this.bookingPatient.set(patient);
    if (dental || care || this.pregnancyModule())
      history.replaceState({ patientId: patient.id }, '');
    if (dental || care || !this.pregnancyModule()) return;
    this.api.get<PregnancyProfile>('/pregnancies/patient/' + patient.id).subscribe({
      next: (profile) => {
        if (request !== this.selectionRequest) return;
        this.pregnancyProfile.set(profile);
        this.visit.set(profile.visits.find((record) => !record.completed) ?? blankVisit());
      },
      error: (error) => {
        if (request === this.selectionRequest) this.fail(error);
      },
    });
  }

  protected async manageAppointment(form: HTMLFormElement) {
    const record = this.appointmentEdit();
    if (!record || !form.reportValidity() || this.busy()) return;
    const fields = new FormData(form);
    const startsAt = fields.get('startsAt');
    const status = fields.get('status');
    if (status === 'Cancelled' && !await this.confirmAction.ask('Cancel this appointment?')) return;
    this.busy.set(true);
    this.api
      .put('/appointments/' + record.id, {
        startsAt: startsAt ? String(startsAt) + ':00+05:30' : null,
        version: record.version,
        status,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.appointmentEdit.set(null);
          this.loadAppointments();
          this.message.set('Appointment updated.');
        },
        error: (error) => this.fail(error),
      });
  }

  protected async saveBrand(form:HTMLFormElement){
    if(!form.reportValidity()||this.busy())return;
    const d=new FormData(form);const file=d.get('logo') as File;let logo=this.session()?.logo;
    if(file?.size){if(file.size>250000){this.message.set('Choose a PNG smaller than 250 KB.');return;}
      logo=await new Promise<string>((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result));r.onerror=no;r.readAsDataURL(file);});}
    this.busy.set(true);
    this.api.put('/settings/branding',{...Object.fromEntries(d),logo}).subscribe({next:()=>{
      this.busy.set(false);this.logoPreview.set('');this.loadSession();
      this.message.set(d.has('doctorId')?'Document settings saved.':'Clinic profile saved.');
    },error:e=>this.fail(e)});
  }
  protected submitRecord(path: string, form: HTMLFormElement) {
    if (!form.reportValidity() || this.busy()) return;
    const values = Object.fromEntries(new FormData(form));
    const payload =
      path === '/appointments'
        ? { ...values, startsAt: String(values['startsAt']) + ':00+05:30' }
        : path === '/pregnancies'
          ? { ...values, patientId: this.selected()?.id }
          : values;
    this.busy.set(true);
    this.api.post(path, payload).subscribe({
      next: () => {
        this.busy.set(false);
        form.reset();
        if(path==='/users'){this.staffSaved(values['role']==='Doctor'?'Doctor added successfully.':'Clinic user added successfully.');return;}
        if (path === '/pregnancies' && this.selected()) this.openPatient(this.selected()!);
        else this.loadPage();
        this.message.set('Record saved.');
      },
      error: (error) => this.fail(error),
    });
  }

  protected setField(key: keyof AncRecord, value: string | number | boolean | null) {
    this.visit.update((record) => ({ ...record, [key]: value }));
  }

  protected save(form: HTMLFormElement, complete: boolean) {
    const pregnancy = this.currentPregnancy();
    if (!pregnancy || this.busy() || (complete && !form.reportValidity())) return;
    const source = this.visit();
    this.busy.set(true);
    this.api
      .put<{ id: string; version: string; completed: boolean }>(
        '/pregnancies/' + pregnancy.id + '/anc',
        {
          ...source,
          completed: complete,
          nextVisit: source.nextVisit || null,
          weight: this.numberOrNull(source.weight),
          pulse: this.numberOrNull(source.pulse),
          temperature: this.numberOrNull(source.temperature),
          hemoglobin: this.numberOrNull(source.hemoglobin),
        },
      )
      .subscribe({
        next: (result) => {
          this.busy.set(false);
          if (this.currentPregnancy()?.id !== pregnancy.id) return;
          if (complete) this.openPatient(this.selected()!);
          else this.visit.set({ ...source, ...result });
          this.message.set(complete ? 'ANC visit completed.' : 'ANC draft saved.');
        },
        error: (error) => this.fail(error),
      });
  }

  private numberOrNull(value: number | string | null): number | null {
    return value === null || value === '' ? null : Number(value);
  }

  protected formatTime(iso: string) {
    return new Intl.DateTimeFormat(this.ui.locale(), {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  }

  private fail(error: { status?: number; error?: { error?: string } }) {
    this.busy.set(false);
    if (error.status === 401 && this.session()) {
      this.clearSession();
      this.message.set('Your session expired. Sign in again.');
      return;
    }
    this.message.set(
      error.error?.error ||
        (error.status === 401
          ? 'Sign-in details were rejected.'
          : error.status === 403
            ? 'You do not have access to this action.'
            : 'The request failed. Try again.'),
    );
  }

}






