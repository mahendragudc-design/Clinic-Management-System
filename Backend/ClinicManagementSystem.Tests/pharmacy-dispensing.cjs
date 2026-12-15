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
  await mkdir(artifactDir,{recursive:true});
  const admin = await clinic('Fictional Dispensing Demo');
  const doctorEmail=crypto.randomUUID()+'@example.invalid', pharmacistEmail=crypto.randomUUID()+'@example.invalid';
  await api('/users',201,admin.token,{email:doctorEmail,password,displayName:'Fictional doctor',role:'Doctor'});
  await api('/users',201,admin.token,{email:pharmacistEmail,password,displayName:'Fictional pharmacist',role:'Pharmacist'});
  const browser=await chromium.launch({channel:'chrome'});
  const contexts=[];
  const failures=[];
  async function signIn(email) {
    const context=await browser.newContext({viewport:{width:1920,height:1080},
      ...(process.env.CLINIC_RECORD_VIDEO ? {recordVideo:{dir:artifactDir,size:{width:1280,height:720}}} : {})});
    contexts.push(context);
    const page=await context.newPage();
    page.on('pageerror',error=>failures.push(error.message));
    await page.goto(webOrigin,{waitUntil:'domcontentloaded'});
    await page.getByLabel('Email',{exact:true}).fill(email);
    await page.getByLabel('Password',{exact:true}).fill(password);
    const login = page.waitForResponse(r=>r.url().endsWith('/api/auth/login')&&r.request().method()==='POST');
    await page.getByRole('button',{name:'Sign in',exact:true}).click();
    assert.equal((await login).status(),200);
    await page.locator('aside').waitFor();
    return page;
  }
  const btn=(page,name)=>page.getByRole('button',{name,exact:true});
  const modal=page=>page.locator('dialog.crud-dialog[open]');
  async function fill(page,key,value){await modal(page).locator('[name='+key+']').fill(value);}
  async function photo(page,name){await page.screenshot({path:join(artifactDir,name+'.png')});}
  async function pdf(page,name,action){const result=page.waitForEvent('download');await action();await (await result).saveAs(join(artifactDir,name+'.pdf'));}
  try {
    const desk=await signIn(admin.email);
    await btn(desk,'Pharmacy & Inventory').click();
    await btn(desk,'Suppliers').click();
    await btn(desk,'+ New supplier').click();
    await fill(desk,'name','Fictional Supplier');
    await fill(desk,'contact','Fictional Contact');
    await btn(desk,'Save supplier').click();
    await desk.getByRole('row').filter({hasText:'Fictional Supplier'}).waitFor();
    await photo(desk,'Supplier-directory');
    await btn(desk,'Stock directory').click();
    await btn(desk,'+ New medicine').click();
    await fill(desk,'name','Fictional Medicine');
    await fill(desk,'strength','100 mg');
    await fill(desk,'minimumStock','95');
    await btn(desk,'Save medicine').click();
    const stock=desk.getByRole('row').filter({hasText:'Fictional Medicine'});
    for(const [quantity, days] of [[6,12],[94,25]]) {
      await stock.getByRole('button',{name:'Receive stock'}).click();
      await modal(desk).locator('[name=supplierId]').selectOption({label:'Fictional Supplier'});
      for(const [key,val] of Object.entries({batch:'DEMO-'+days,
        expiry:new Date(Date.now()+days*86400000).toISOString().slice(0,10),quantity:String(quantity),unitCost:'10'})) await fill(desk,key,val);
      await btn(desk,'Confirm stock receipt').click();
      await modal(desk).waitFor({state:'hidden'});
    }
    await stock.getByText('100',{exact:true}).waitFor();
    await photo(desk,'Stock-100');
    await btn(desk,'Patients').click();
    await btn(desk,'+ New Registration').click();
    for(const [key,val] of Object.entries({firstName:'Fictional',lastName:'Dispense Patient',dateOfBirth:'1995-01-01',mobile:'9000000000'})) await fill(desk,key,val);
    await modal(desk).locator('[name=gender]').selectOption('Female');
    await btn(desk,'Register Patient').click();
    await desk.getByRole('row').filter({hasText:'Fictional Dispense Patient'}).waitFor();

    const clinician=await signIn(doctorEmail);
    await clinician.locator('aside').getByRole('button',{name:'Prescriptions',exact:true}).click();
    await btn(clinician,'Fictional Dispense Patient').click();
    await photo(clinician,'Prescription-entry');
    await clinician.getByRole('button',{name:/New prescription/i}).first().click();
    await clinician.getByRole('searchbox',{name:'Find clinic stock'}).fill('Fictional Medicine');
    await clinician.getByRole('searchbox',{name:'Find clinic stock'}).press('Tab');
    await clinician.getByLabel('Clinic stock medicine',{exact:true}).selectOption({label:'Fictional Medicine · 100 mg · 100 available'});
    for(const [key,val] of Object.entries({dosage:'Fictional',frequency:'Fictional',duration:'Fictional',quantity:'10',unitPrice:'25'})) await fill(clinician,key,val);
    await btn(clinician,'Add medicine').click();await btn(clinician,'Issue prescription').click();await btn(clinician,'Confirm').click();
    await clinician.getByText('Prescription issued.',{exact:true}).waitFor();

    const pharmacist=await signIn(pharmacistEmail);
    await btn(pharmacist,'Dispense Medicines').click();
    assert.equal(await btn(pharmacist,'+ New medicine').count(),0);
    assert.equal(await pharmacist.locator('aside').getByRole('button',{name:'Billing',exact:true}).count(),0);
    const queue=pharmacist.getByRole('row').filter({hasText:'Fictional Dispense Patient'});
    for(const amount of [4,6]){
      await queue.getByRole('button',{name:'Dispense',exact:true}).click();
      await fill(pharmacist,'quantity',String(amount));
      await btn(pharmacist,'Confirm dispensing').click();
      await modal(pharmacist).waitFor({state:'hidden'});
      await pharmacist.getByText('Dispensing confirmed. Stock updated.',{exact:true}).waitFor();
    }
    await queue.getByText('Completed',{exact:true}).waitFor();
    await photo(pharmacist,'Dispensing-completed');
    await btn(pharmacist,'Stock directory').click();
    await pharmacist.getByRole('row').filter({hasText:'Fictional Medicine'}).getByText('90',{exact:true}).waitFor();
    await photo(pharmacist,'Stock-90');
    for(const [width,height] of [[1920,1080],[1366,768],[768,1024],[390,844]]) {
      await pharmacist.setViewportSize({width,height});
      assert.equal(await pharmacist.evaluate(()=>document.documentElement.scrollWidth),width);
      await photo(pharmacist,'Pharmacy-'+width);
    }
    await btn(desk,'Billing').click();
    await btn(desk,'+ Create Invoice').click();
    await modal(desk).locator('.search-select-trigger').click();
    await modal(desk).getByRole('searchbox').fill('Fictional Dispense Patient');
    await modal(desk).getByRole('button',{name:/Fictional Dispense Patient/}).click();
    await btn(desk,'Create Invoice').click();
    await modal(desk).waitFor({state:'hidden'});
    const invoice=desk.getByRole('row').filter({hasText:'Fictional Dispense Patient'});
    await invoice.getByText('₹250',{exact:true}).first().waitFor();
    const action=async name=>{await invoice.getByLabel('More actions').click();await btn(desk,name).click();};
    await action('Record payment');
    await fill(desk,'amount','250');
    await modal(desk).getByRole('button',{name:'Record payment',exact:true}).click();
    await invoice.getByText('Paid',{exact:true}).waitFor();
    await pdf(desk,'Dispensed-medicine-invoice',()=>action('Download invoice'));
    await action('Payment history');
    await pdf(desk,'Dispensed-medicine-payment-receipt',()=>btn(desk,'Download receipt PDF').click());
    await photo(desk,'Payment-history');
    assert.deepEqual(failures,[]);
    console.log('Chrome passed stock 100, prescription of 10, partial dispensing 4 + 6, FEFO across two batches, stock 90, Pharmacist UI, invoice 250, cash payment, PDFs, and four responsive widths.');
  } finally {
    for (const context of contexts) await context.close();
    await browser.close();
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
