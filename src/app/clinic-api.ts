import { HttpClient, HttpInterceptorFn } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { Subject, takeUntil, tap } from 'rxjs';

export interface ModuleLink {
  code: string;
  name: string;
  icon: string;
  core: boolean;
}
export interface Session {
  subscription: LicenseStatus;
  address?:string;contactMobile?:string;contactEmail?:string;logo?:string;
  name: string;
  displayName: string;
  clinicRole: string;
  specialties: string[];
  pregnancyEnabled: boolean;
  dentalEnabled: boolean;
  modules: ModuleLink[];
}
export interface LicenseStatus {
  status: string;
  days: number | null;
  remind: boolean;
  supportName?: string;
  supportMobile?: string;
  license?: {
    registered: string;
    plan: string;
    trialUsed?: boolean;
    start?: string;
    end?: string;
    amount: number;
    paid: number;
  };
}
export interface Patient {
  id: string;
  number: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  gender: string;
  mobile: string;
  email?: string;
  address?: string;
  bloodGroup?: string;
}
export interface Appointment {
  id: string;
  startsAt: string;
  type: string;
  specialty: string;
  status: string;
  patient: string;
  doctorName?: string;
  doctorId?: string;
  version: string;
}
export interface FollowUp {
  id: string;
  dueOn: string;
  type: string;
  patient: string;
}
export interface Dashboard {
  today: string;
  appointments: Appointment[];
  trend: { date: string; count: number; visits: number }[];
  registered: number;
  recentPatients?: {name:string;number:string;createdAt:string}[];
  totalPatients?: number;
  collectedToday?: number;
  pendingFollowUps?: number;
  dental?: { active?:number; patients:number; planned:number; completedSessions:number; recent?:{patient:string;startsAt:string;status:string}[]; distribution:{label:string;count:number}[] };
  ancTrend?: {date:string;count:number}[];
  expectedDeliveries?: {date:string;patient:string}[];
  visitsToday?: number | null;
  followUps?: FollowUp[];
  monthly?: { month: string; amount: number }[];
  pending?: number;
  activePregnancies?: number;
  ancToday?: number;
  trimesters?: number[];
}
export interface Pregnancy {
  id: string;
  registeredOn: string;
  lmp: string;
  expectedDelivery: string;
  risk: string;
  isActive: boolean;
}
export interface AncRecord {
  id?: string;
  version?: string;
  date: string;
  type: string;
  complaints: string;
  weight: number | null;
  bloodPressure: string;
  pulse: number | null;
  temperature: number | null;
  hemoglobin: number | null;
  urineProtein: string;
  urineSugar: string;
  fetalAssessment: string;
  examination: string;
  diagnosis: string;
  advice: string;
  nextVisit: string | null;
  highRiskReview: boolean;
  completed: boolean;
}
export interface PregnancyProfile {
  patient: Patient;
  pregnancies: Pregnancy[];
  visits: AncRecord[];
}

@Injectable({ providedIn: 'root' })
export class ClinicCredentials {
  readonly token = signal<string | null>(null);
  readonly ended = new Subject<void>();
  readonly subscriptionBlocked = new Subject<void>();

  clear() {
    this.token.set(null);
    this.ended.next();
  }
}

export const clinicAuthInterceptor: HttpInterceptorFn = (request, next) => {
  const credentials = inject(ClinicCredentials);
  const token = credentials.token();
  return next(
    token && request.url.startsWith('/api/')
      ? request.clone({ setHeaders: { Authorization: 'Bearer ' + token } })
      : request,
  ).pipe(tap({error: error => {
    if (error.status === 403 && error.error?.code === 'subscription_blocked')
      credentials.subscriptionBlocked.next();
  }}));
};

@Injectable({ providedIn: 'root' })
export class ClinicApi {
  private readonly http = inject(HttpClient);
  private readonly session = inject(ClinicCredentials);

  file(path:string){return this.http.get('/api'+path,{responseType:'blob'}).pipe(takeUntil(this.session.ended));}
  get<T>(path: string, params?: Record<string, string | number>) {
    return this.http.get<T>('/api' + path, { params }).pipe(takeUntil(this.session.ended));
  }

  post<T>(path: string, body: unknown) {
    return this.http.post<T>('/api' + path, body).pipe(takeUntil(this.session.ended));
  }

  put<T>(path: string, body: unknown) {
    return this.http.put<T>('/api' + path, body).pipe(takeUntil(this.session.ended));
  }

  delete(path: string) {
    return this.http.delete('/api' + path).pipe(takeUntil(this.session.ended));
  }

  search(search: string, page = 1, sort = 'name', size = 20) {
    return this.get<{ patients: Patient[]; count: number; page: number }>('/patients', {
      search,
      sort,
      page,
      size,
    });
  }
}
