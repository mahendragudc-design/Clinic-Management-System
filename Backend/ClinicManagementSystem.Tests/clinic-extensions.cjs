const assert = require('node:assert/strict');
const { mkdir } = require('node:fs/promises');
const { join } = require('node:path');

const apiOrigin = process.env.CLINIC_EXTENSIONS_TEST_URL;
const webOrigin = process.env.CLINIC_EXTENSIONS_WEB_URL;
const setupKey = process.env.Authentication__SetupKey;
const artifactDir = process.env.CLINIC_UI_CAPTURES;
if (!apiOrigin || !webOrigin || !setupKey || !artifactDir) {
  throw new Error('Set the isolated API URL, web URL, setup key and screenshot output folder.');
}
const { chromium } = require(process.env.CLINIC_PLAYWRIGHT_MODULE || 'playwright-core');
const password = 'Test!' + crypto.randomUUID();

async function api(path, status, token, body, method = body ? 'POST' : 'GET') {
  const response = await fetch(apiOrigin + '/api' + path, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  assert.equal(response.status, status, method + ' ' + path);
  return response.status === 204 ? null : response.json().catch(() => null);
}

async function clinic(name) {
  const email = crypto.randomUUID() + '@example.invalid';
  await api('/auth/setup', 200, null, { setupKey, clinicName: name,
    displayName: 'Fictional administrator', email, password, specialties: ['general'] });
  return { email, token: (await api('/auth/login', 200, null, { email, password })).accessToken };
}

async function run() {
  await mkdir(artifactDir, { recursive: true });
  const admin = await clinic('Fictional Pharmacy Demo');
  const outsider = await clinic('Fictional Separate Clinic');
  const doctorEmail = crypto.randomUUID() + '@example.invalid';
  await api('/users', 201, admin.token, { email: doctorEmail, password, displayName: 'Demo doctor', role: 'Doctor' });
  const doctorToken = (await api('/auth/login', 200, null, { email: doctorEmail, password })).accessToken;
  await api('/pharmacy/medicines', 403, doctorToken);
  const patient = await api('/patients', 201, admin.token, {
    firstName: 'Demo', lastName: 'Patient', mobile: '9000000000', dateOfBirth: '1995-01-01', gender: 'Unspecified',
  });
  const [doctor] = await api('/doctors', 200, admin.token);
  const appointment = await api('/appointments', 201, admin.token, {
    doctorId: doctor.id, patientId: patient.id, startsAt: new Date(Date.now() + 86400000).toISOString(),
    specialty: 'general', type: 'Demo appointment',
  });
  const messagePath = '/communications/appointments/' + appointment.id;
  const unavailable = [];
  for (const [index, status] of ['Completed', 'Cancelled'].entries()) {
    const record = await api('/appointments', 201, admin.token, {
      doctorId: doctor.id, patientId: patient.id, startsAt: new Date(Date.now() + (index + 2) * 86400000).toISOString(),
      specialty: 'general', type: 'Demo ' + status,
    });
    const existing = (await api('/appointments', 200, admin.token)).find(row => row.id === record.id);
    await api('/appointments/' + record.id, 204, admin.token, { status, version: existing.version }, 'PUT');
    unavailable.push(record.id);
  }
  await api('/communications/appointments/' + unavailable[0] + '?kind=rescheduled', 404, admin.token);
  const preview = await api(messagePath, 200, admin.token);
  assert.equal(preview.mobile, '919000000000');
  await api(messagePath, 404, outsider.token);
  await api(messagePath + '/opened', 400, admin.token, { kind: 'confirmation', consent: false, preview });
  await api(messagePath + '/opened', 409, admin.token, { kind: 'confirmation', consent: true, preview: { ...preview, text: 'stale' } });
  const { id } = await api('/pharmacy/medicines', 201, admin.token, { name: 'Demo medicine', strength: '100 mg', minimumStock: 10 });
  await api('/pharmacy/medicines', 409, admin.token, { name: 'Demo medicine', strength: '100 mg', minimumStock: 10 });
  assert.equal((await api('/pharmacy/medicines', 200, outsider.token)).count, 0);
  const stock = { requestId: crypto.randomUUID(), medicineId: id, batch: 'DEMO-01', supplier: 'Fictional supplier',
    quantity: 8, unitCost: 10.25, expiry: new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10) };
  await api('/pharmacy/receipts', 404, outsider.token, stock);
  await api('/pharmacy/receipts', 400, admin.token, { ...stock, expiry: '2000-01-01' });
  await api('/pharmacy/receipts', 201, admin.token, stock);
  await api('/pharmacy/receipts', 409, admin.token, stock);
  const low = await api('/pharmacy/medicines?filter=low', 200, admin.token);
  assert.equal(low.rows[0].available, 8);
  assert.equal(low.stats.expiring, 1);

  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 },
      ...(process.env.CLINIC_RECORD_VIDEO ? { recordVideo: { dir: artifactDir, size: { width: 1280, height: 720 } } } : {}) });
    const opened = [];
    // Intercept the destination before it reaches WhatsApp. No real message or network handoff is performed.
    await context.route('https://wa.me/**', async route => {
      opened.push(route.request().url());
      await route.fulfill({ status: 200, contentType: 'text/plain', body: 'Fictional WhatsApp destination intercepted' });
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(webOrigin, { waitUntil: 'domcontentloaded' });
    await page.getByLabel('Email', { exact: true }).fill(admin.email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.getByRole('button', { name: 'Pharmacy & Inventory', exact: true }).click();
    await page.getByRole('row').filter({ hasText: 'Demo medicine' }).waitFor();
    await page.getByRole('button', { name: /Low stock/ }).click();
    await page.getByRole('row').filter({ hasText: 'Demo medicine' }).waitFor();
    await page.screenshot({ path: join(artifactDir, 'Pharmacy-desktop.png') });
    await page.getByRole('button', { name: 'Receive stock', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.locator('[name=supplier]').fill('Fictional supplier');
    await dialog.locator('[name=batch]').fill('DEMO-02');
    await dialog.locator('[name=expiry]').fill(stock.expiry);
    await dialog.locator('[name=quantity]').fill('8');
    await dialog.locator('[name=unitCost]').fill('10.25');
    await dialog.getByRole('button', { name: 'Confirm stock receipt' }).click();
    await page.getByRole('status').filter({ hasText: 'Stock receipt recorded.' }).waitFor();
    await page.getByRole('button', { name: /Total medicines/ }).click();
    await page.getByRole('row').filter({ hasText: 'Demo medicine' }).getByText('16', { exact: true }).waitFor();
    const reportDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download stock PDF', exact: true }).click();
    await (await reportDownload).saveAs(join(artifactDir, 'Pharmacy-stock.pdf'));
    await page.locator('aside').getByRole('button',{name:'Communications',exact:true}).click();
    const appointmentSelect = page.getByLabel('Appointment', { exact: true });
    await appointmentSelect.selectOption(unavailable[1]);
    assert.equal(await appointmentSelect.locator('option[value="' + unavailable[0] + '"]').count(), 0);
    await page.getByText('Your appointment has been cancelled.', { exact: false }).waitFor();
    assert.equal(await page.getByLabel('Message template').inputValue(), 'cancellation');
    await appointmentSelect.selectOption(appointment.id);
    await page.getByText('Your appointment has been booked.',{exact:false}).waitFor();
    const open = page.getByRole('button',{name:'Open WhatsApp',exact:true});
    assert.ok(await open.isDisabled());
    await page.getByRole('checkbox',{name:/Patient agreed/}).check();
    const popup = page.waitForEvent('popup');
    await open.click();
    const tab = await popup;
    await tab.getByText('Fictional WhatsApp destination intercepted').waitFor();
    assert.equal(new URL(opened[0]).searchParams.get('text'), preview.text);
    await tab.close();
    await page.getByText('WhatsApp initiated',{exact:true}).waitFor();
    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button',{name:'Confirm sent',exact:true}).click();
    await page.getByText('Staff confirmed sent',{exact:true}).waitFor();
    for(const [width,height] of [[1920,1080],[1366,768],[768,1024],[390,844]]) {
      await page.setViewportSize({width,height});
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      await page.screenshot({path:join(artifactDir,'WhatsApp-history-'+width+'.png')});
    }
    await page.setViewportSize({width:1366,height:900});
    await page.locator('aside').getByRole('button',{name:'Settings',exact:true}).click();
    await page.getByRole('button',{name:'+ Add user',exact:true}).click();
    const staff = page.getByRole('dialog',{name:'Create clinic user'});
    await staff.getByLabel('Display name').fill('Fictional Staff Mobile Check');
    await staff.getByLabel('Email').fill(crypto.randomUUID()+'@example.invalid');
    await staff.getByLabel('Mobile number').fill('+919000000001');
    await staff.getByLabel('Initial password').fill(password);
    await staff.getByRole('button',{name:'Create user',exact:true}).click();
    await page.getByRole('row').filter({hasText:'Fictional Staff Mobile Check'}).getByText('+919000000001',{exact:true}).waitFor();
    await page.screenshot({path:join(artifactDir,'Clinic-staff-mobile.png')});
    assert.deepEqual(errors, []);
    console.log('Passed stock receipts, duplicate and expired receipt rejection, clinic and role isolation, appointment preview, consent, intercepted WhatsApp handoff, manual confirmation and mobile width.');
    await context.close();
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
