import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

const base = process.env.CLINIC_TEST_URL ?? 'https://localhost:7208';
const setupKey = process.env.Authentication__SetupKey;
const password = 'Test!' + randomBytes(20).toString('hex') + '1';
const suffix = randomBytes(6).toString('hex');
if (!setupKey) throw new Error('Set the isolated test server setup key.');

async function request(path, status, options = {}) {
  const { token, body, cookie, method = 'GET', raw = false } = options;
  const response = await fetch(base + '/api' + path, {
    method,
    cache: 'no-store',
    headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  assert.equal(response.status, status, method + ' ' + path);
  if (raw) return response;
  return response.status === 204 ? null : response.json().catch(() => null);
}

async function login(email) {
  return (await request('/auth/login', 200, { method: 'POST', body: { email, password } })).accessToken;
}
async function setup(name, specialties) {
  const email = name + '-' + suffix + '@example.invalid';
  await request('/auth/setup', 200, { method: 'POST', body: {
    setupKey, clinicName: 'Fictional ' + name, displayName: 'Integration Administrator', email, password,
    specialties, enablePregnancy: specialties.includes('gynecology'),
  } });
  return login(email);
}
async function doctor(admin, name) {
  const email = 'doctor-' + name + '-' + suffix + '@example.invalid';
  await request('/users', 201, { method: 'POST', token: admin, body: {
    email, password, displayName: 'Fictional Doctor', role: 'Doctor',
  } });
  return login(email);
}

await request('/patients', 401);
const adminA = await setup('gynecology', ['general', 'gynecology']);
const adminB = await setup('dental', ['dental']);
const doctorA = await doctor(adminA, 'gyn');
const doctorB = await doctor(adminB, 'dental');
const patient = await request('/patients', 201, { method: 'POST', token: adminA, body: {
  firstName: 'Fictional', lastName: 'Patient-' + suffix, dateOfBirth: '1994-08-12', gender: 'Female',
  mobile: '0000000001',
} });

assert.equal((await request('/patients?search=' + suffix, 200, { token: doctorA })).count, 1);
assert.equal((await request('/patients?search=' + suffix, 200, { token: doctorB })).count, 0);
await request('/patients/' + patient.id, 404, { token: doctorB });
await request('/pregnancies/patient/' + patient.id, 403, { token: adminA });
await request('/pregnancies/patient/' + patient.id, 403, { token: doctorB });

const date = '2026-12-03';
const nextDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
const pregnancy = await request('/pregnancies', 201, { method: 'POST', token: doctorA, body: {
  patientId: patient.id, registeredOn: '2026-09-01', lmp: '2026-07-01',
  expectedDelivery: '2027-04-07', risk: 'Fictional example',
} });
const ancPath = '/pregnancies/' + pregnancy.id + '/anc';
const body = { date, type: 'ANC Checkup', complaints: 'Fictional note', weight: 60,
  bloodPressure: '110/70', diagnosis: 'Fictional example', nextVisit: nextDate, completed: false };
const draft = await request(ancPath, 200, { method: 'PUT', token: doctorA, body });
assert.ok(draft.version);
const profile = await request('/pregnancies/patient/' + patient.id, 200, { token: doctorA });
assert.equal(profile.visits[0].id, draft.id);
assert.equal(profile.visits[0].complaints, body.complaints);
await request(ancPath, 409, { method: 'PUT', token: doctorA, body });
await request(ancPath, 200, { method: 'PUT', token: doctorA, body: { ...body, version: draft.version, completed: true } });
await request(ancPath, 409, { method: 'PUT', token: doctorA, body: { ...body, version: draft.version } });
await request('/settings/modules', 204, { method: 'PUT', token: adminA, body: { enablePregnancy: false } });
await request('/pregnancies/patient/' + patient.id, 403, { token: doctorA });
await request('/settings/modules', 204, { method: 'PUT', token: adminA, body: { enablePregnancy: true } });
assert.equal((await request('/pregnancies/patient/' + patient.id, 200, { token: doctorA })).visits[0].completed, true);

const doctorId = (await request('/doctors', 200, { token: adminA }))[0].id;
const appointment = { doctorId, patientId: patient.id, startsAt: new Date(Date.now() + 3600000).toISOString(),
  type: 'Consultation', specialty: 'general' };
const booking = await request('/appointments', 201, { method: 'POST', token: adminA, body: appointment });
await request('/appointments', 409, { method: 'POST', token: adminA, body: appointment });
await request('/appointments', 404, { method: 'POST', token: adminB, body: { ...appointment, specialty: 'dental' } });
const scheduled = (await request('/appointments', 200, { token: doctorA })).find(row => row.id === booking.id);
assert.ok(scheduled);
await request('/appointments/' + booking.id, 404, { method: 'PUT', token: adminB, body: {
  status: 'Cancelled', version: scheduled.version,
} });
await request('/appointments/' + booking.id, 204, { method: 'PUT', token: adminA, body: {
  status: 'Cancelled', version: scheduled.version,
} });
await request('/appointments', 201, { method: 'POST', token: adminA, body: appointment });
assert.ok((await request('/follow-ups', 200, { token: doctorA })).some(item => item.dueOn === nextDate));
assert.equal((await request('/appointments', 200, { token: doctorB })).length, 0);
assert.equal((await request('/dashboard', 200, { token: doctorA })).activePregnancies, 1);
assert.equal((await request('/dashboard', 200, { token: doctorB })).activePregnancies, undefined);

const dentalPatient = await request('/patients', 201, { method: 'POST', token: adminB, body: {
  firstName: 'Fictional', lastName: 'Dental-' + suffix, dateOfBirth: '1994-08-12', gender: 'Unspecified',
  mobile: '0000000002',
} });
const chart = '/dental/chart/' + dentalPatient.id;
assert.ok((await request('/dental/chart/catalog', 200, { token: doctorB })).surfaces.includes('Mesial'));
await request(chart, 403, { token: adminB });
await request(chart, 403, { token: doctorA });
await request('/dental/chart/' + patient.id, 404, { token: doctorB });
const finding = { tooth: 16, surface: 'Mesial', condition: 'Caries', notes: 'Fictional' };
await request(chart, 400, { token: doctorB, method: 'POST', body: { dentition: 'Primary', findings: [finding] } });
await request(chart, 201, { token: doctorB, method: 'POST', body: { dentition: 'Adult', findings: [finding] } });
await request(chart, 201, { token: doctorB, method: 'POST', body: { dentition: 'Mixed', findings: [{...finding, tooth: 55}] } });
assert.equal((await request(chart, 200, { token: doctorB })).snapshots.length, 2);
await request('/settings/modules', 204, { token: adminB, method: 'PUT', body: { enablePregnancy: false, enableDental: false } });
await request(chart, 403, { token: doctorB });
await request('/settings/modules', 204, { token: adminB, method: 'PUT', body: { enablePregnancy: false, enableDental: true } });
assert.equal((await request(chart, 200, { token: doctorB })).snapshots.length, 2);

const planPath = '/dental/treatment-plans/' + dentalPatient.id;
const plan = await request(planPath, 201, { token: doctorB, method: 'POST', body: {
  startsOn: '2026-12-01', expectedCompletion: '2027-01-01', items: [
    { tooth: 16, procedure: 'Fictional procedure', plannedSessions: 2, estimate: 500.25 },
  ],
} });
const sessionPath = '/dental/treatment-plans/' + plan.id + '/sessions';
const sessionBody = { startsAt: '2026-12-15T15:30:00+05:30', status: 'Scheduled', notes: 'Fictional session' };
await request(sessionPath, 201, { token: doctorB, method: 'POST', body: sessionBody });
await request(sessionPath, 409, { token: doctorB, method: 'POST', body: sessionBody });
assert.equal((await request(planPath, 200, { token: doctorB }))[0].sessions.length, 1);

const visitPath = '/visits/' + patient.id;
const visitInput = { date, complaints: 'Fictional consultation', examination: '', diagnosis: 'Fictional diagnosis',
  plan: '', followUp: null, completed: false, bloodPressure: '120/80', temperature: '36.6', weight: '62.5', pulse: '72' };
await request(visitPath, 403, { token: adminA });
await request(visitPath, 404, { token: doctorB });
const missingDiagnosis = await request(visitPath, 400, { token: doctorA, method: 'POST', body: { ...visitInput, diagnosis: '', completed: true } });
assert.match(missingDiagnosis.error, /Diagnosis is required/);
const missingComplaints = await request(visitPath, 400, { token: doctorA, method: 'POST', body: { ...visitInput, complaints: '', completed: true } });
assert.match(missingComplaints.error, /Chief complaints are required/);
const malformedBloodPressure = await request(visitPath, 400, { token: doctorA, method: 'POST', body: { ...visitInput, bloodPressure: '3344' } });
assert.match(malformedBloodPressure.error, /systolic\/diastolic format/);
await request(visitPath, 400, { token: doctorA, method: 'POST', body: { ...visitInput, temperature: '3e4' } });
const consultation = await request(visitPath, 201, { token: doctorA, method: 'POST', body: visitInput });
const finalize = { ...visitInput, version: consultation.version, completed: true };
await request(visitPath + '/' + consultation.id, 200, { token: doctorA, method: 'PUT', body: finalize });
await request(visitPath + '/' + consultation.id, 409, { token: doctorA, method: 'PUT', body: finalize });
const savedVisit = (await request(visitPath, 200, { token: doctorA }))[0];
assert.equal(savedVisit.completed, true);
assert.equal(savedVisit.bloodPressure, '120/80');
assert.equal(savedVisit.weight, '62.5');
assert.ok(savedVisit.doctorName);
const prescriptionPath = '/prescriptions/' + patient.id;
await request(prescriptionPath, 201, { token: doctorA, method: 'POST', body: { items: [
  { medicine: 'Fictional medicine', strength: '', dosage: 'Fixture', frequency: 'Fixture', duration: 'Fixture', instructions: '' },
] } });
assert.equal((await request(prescriptionPath, 200, { token: doctorA }))[0].items.length, 1);
await request(prescriptionPath, 404, { token: doctorB });

const billPath = '/billing/' + patient.id;
await request(billPath, 403, { token: doctorA });
await request(billPath, 404, { token: adminB });
const bill = await request(billPath, 201, { token: adminA, method: 'POST', body: {
  items: [{ description: 'Fictional charge', amount: 100.25 }],
} });
const paymentPath = '/billing/' + bill.id + '/payments';
await request(paymentPath, 404, { token: adminB, method: 'POST', body: { amount: 25.25, method: 'Cash' } });
await request(paymentPath, 201, { token: adminA, method: 'POST', body: { amount: 25.25, method: 'Cash' } });
await request(paymentPath, 400, { token: adminA, method: 'POST', body: { amount: 76, method: 'Cash' } });
const report = await request('/reports/collections', 200, { token: adminA });
assert.equal(report.collected, 25.25);
assert.equal(report.pending, 75);
assert.equal((await request('/dashboard', 200, { token: adminA })).monthly.at(-1).amount, 25.25);

const signIn = await request('/auth/login', 200, { method: 'POST', raw: true,
  body: { email: 'doctor-gyn-' + suffix + '@example.invalid', password } });
const originalCookie = signIn.headers.get('set-cookie').split(';')[0];
const refreshed = await request('/auth/refresh', 200, { method: 'POST', cookie: originalCookie, body: {}, raw: true });
const rotatedCookie = refreshed.headers.get('set-cookie').split(';')[0];
assert.notEqual(originalCookie, rotatedCookie);
await request('/auth/refresh', 401, { method: 'POST', cookie: originalCookie, body: {} });
await request('/auth/logout', 204, { method: 'POST', token: doctorA, body: {} });
await request('/patients', 401, { token: doctorA });
await request('/auth/refresh', 401, { method: 'POST', cookie: rotatedCookie, body: {} });
console.log('SQL integration passed: setup, login, role and tenant isolation, patient registration, appointment conflicts and cancellation, follow-ups, dashboard, ANC persistence and concurrency, module toggles, dental snapshots and treatment sessions, visits, prescriptions, billing, collection reports, refresh rotation and logout revocation.');






