import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID, randomInt } from 'node:crypto';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import { once } from 'node:events';

// Run from the repository root after migrating the dedicated test database.
const directory = await mkdtemp(join(tmpdir(),'clinic-upi-test-'));
const base = 'http://127.0.0.1:5186';
const secret = randomBytes(32).toString('hex');
const password = 'Test!9' + randomUUID();
const config = { Upi: { Platform: { Name:'Test Platform', Vpa:'software@fiction', Mcc:'5734', Enabled:true }, MonthlyPrice:500 } };
const configPath = join(directory,'appsettings.json');
await writeFile(configPath, JSON.stringify(config));
const child = spawn('dotnet',[fileURLToPath(new URL('../ClinicManagementSystem.API/bin/Release/net10.0/ClinicManagementSystem.API.dll',import.meta.url)),
  '--contentRoot',directory,'--webroot',resolve('dist/clinic-management/browser'),'--urls',base],{
  windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,ASPNETCORE_ENVIRONMENT:'Production',
    Authentication__SigningKey:secret,Authentication__SetupKey:secret,
    ConnectionStrings__Clinic:'Server=localhost;Database=ClinicManagementSystemDB_UpiWorkflowTest;Integrated Security=true;Encrypt=true;TrustServerCertificate=true'}});
let logs='';
child.stdout.on('data',x=>logs=(logs+x).slice(-14000)); child.stderr.on('data',x=>logs=(logs+x).slice(-14000));
async function call(path, status, user, body, method = body===undefined?'GET':'POST') {
  const res=await fetch(base+'/api'+path,{method,headers:{'Content-Type':'application/json',...(user?{Authorization:'Bearer '+user}:{})},body:JSON.stringify(body)});
  const content=await res.text();
  assert.equal(res.status,status,method+' '+path+' '+content.slice(0,180));
  return content?JSON.parse(content):null;
}
const testEmails = new Map();
async function admin(name) {
  const email=randomUUID()+'@example.invalid';
  testEmails.set(name,email);
  await call('/auth/setup',200,null,{setupKey:secret,clinicName:name,displayName:name,email,password,specialties:['general']});
  return (await call('/auth/login',200,null,{email,password})).accessToken;
}
const ref=()=>String(randomInt(100000000000,999999999999));
let browser;
try {
  let online=false;
  for(let i=0;i<100;i++) {
    if(child.exitCode!==null) throw Error('Test server exited during startup.');
    try {online=(await fetch(base+'/api/upi/settings')).status===401;}catch{}
    if(online) break; await wait(200);
  }
  assert.ok(online);
  const a=await admin('Test clinic'), b=await admin('Platform test reviewer');
  config.Upi.PlatformReviewerIds=[JSON.parse(Buffer.from(b.split('.')[1],'base64url')).sub];
  await writeFile(configPath,JSON.stringify(config));
  const merchant={name:'Test Clinic & Co',vpa:'clinic@fiction',mcc:'8011',enabled:true};
  await call('/upi/settings',204,a,merchant,'PUT');
  const patient=await call('/patients',201,a,{firstName:'Test',lastName:'Patient',dateOfBirth:'1994-08-12',gender:'Female',mobile:'0000000001'});
  const bill=(await call('/billing/'+patient.id,201,a,{items:[{description:'Test charge',amount:200}]})).id;
  const create=(amount,billId=bill)=>call('/upi/orders',200,a,{billId,amount,requestId:randomUUID()});
  const link=async o=>(await call('/upi/orders/'+o.id+'/link',200,a)).token;
  const balance=async()=>(await call('/billing/'+patient.id,200,a))[0].paid;
  const review=(o,data,status=200,who=a)=>call('/upi/orders/'+o.id+'/review',status,who,data);
  const credit=(o,utr)=>({status:'Verified',statementVpa:o.vpa,statementUtr:utr,statementAmount:o.amount,note:'Matched fictional receiving-account statement row'});
  const input={billId:bill,requestId:randomUUID(),amount:65.25};
  const o=await call('/upi/orders',200,a,input);
  assert.equal((await call('/upi/orders',200,a,input)).id,o.id);
  await call('/upi/orders/'+o.id+'/link',404,b);
  await call('/billing/'+bill+'/payments',400,a,{amount:1,method:'UPI'});
  const token=await link(o);
  const page=await call('/upi/checkout',200,null,{token});
  assert.deepEqual(page.items,[{description:'Test charge',amount:200}]);
  assert.equal(new URL(page.intent).searchParams.get('pn'),merchant.name);
  assert.equal(new URL(page.intent).searchParams.get('am'),'65.25');
  assert.ok(page.qr.startsWith('data:image/png;base64,iVBOR'));
  await call('/upi/checkout',404,null,{token:'invalid'});
  await call('/upi/settings',204,a,{...merchant,enabled:false},'PUT');
  assert.equal((await call('/upi/checkout',200,null,{token})).intent,null);
  await call('/upi/settings',204,a,merchant,'PUT');
  const utr=ref();
  if(process.env.PLAYWRIGHT_CORE) {
    const {chromium}=await import('node:module').then(({createRequire})=>createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE));
    browser=await chromium.launch({channel:'chrome',headless:true});
    const tab=await browser.newPage();
    await tab.goto(base+'/#pay/'+token);
    await tab.setViewportSize({width:390,height:844});
    await tab.getByText('Test charge',{exact:true}).waitFor();
    assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    await tab.getByRole('heading',{name:'UPI payment'}).waitFor();
    await tab.getByLabel(/Already paid/).fill(utr);
    await tab.getByRole('button',{name:'Submit for verification'}).click();
    await tab.getByText('Pending Verification',{exact:true}).waitFor();
    await tab.getByText('Confirm credit in the receiving bank account',{exact:true}).waitFor();
  } else { await call('/upi/checkout',200,null,{token,utr}); }
  assert.equal(await balance(),0);
  const other=await create(50), otherToken=await link(other);
  await call('/upi/checkout',409,null,{token:otherToken,utr});
  await review(o,{...credit(o,utr),statementAmount:65},400);
  await review(o,credit(o,utr),404,b);
  const raced=await Promise.all([1,2].map(()=>fetch(base+'/api/upi/orders/'+o.id+'/review',{method:'POST',
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+a},body:JSON.stringify(credit(o,utr))})));
  assert.deepEqual(raced.map(x=>x.status).sort(),[200,409]);
  assert.equal(await balance(),65.25);
  assert.equal((await call('/upi/checkout',200,null,{token})).utr,utr);
  if (browser) {
    const receipt = await browser.newPage();
    await receipt.goto(base+'/#pay/'+token,{waitUntil:'domcontentloaded',timeout:120000});
    await receipt.getByRole('heading',{name:'UPI payment receipt'}).waitFor();
    await receipt.getByText('Bank reference', {exact:false}).filter({hasText:utr}).waitFor();
    const download = receipt.waitForEvent('download');
    await receipt.getByRole('button',{name:'Download receipt PDF',exact:true}).click();
    assert.match((await download).suggestedFilename(), /\.pdf$/);
  }
  const second=ref();
  await call('/upi/checkout',200,null,{token:otherToken,utr:second});
  await review(other,credit(other,second));
  assert.equal(await balance(),115.25);
  await review(o,{...credit(o,second),status:'Refunded'},409);
  assert.equal(await balance(),115.25);
  await review(o,{...credit(o,ref()),status:'Refunded'});
  assert.equal(await balance(),50);
  const failed=await create(2);
  await review(failed,{status:'Failed',note:'Test cancelled'});
  const rejected=await create(4);
  await call('/upi/checkout',200,null,{token:await link(rejected),utr:ref()});
  await review(rejected,{status:'Rejected',note:'No matching credit'});
  assert.equal((await call('/upi/orders/'+o.id+'/audit',200,a)).length,4);
  let firstUntil;
  for(let i=0;i<2;i++) {
    const sub=await create(500,null), sref=ref();
    assert.equal(sub.vpa,config.Upi.Platform.Vpa);
    await call('/upi/checkout',200,null,{token:await link(sub),utr:sref});
    await review(sub,credit(sub,sref),403);
    await review(sub,credit(sub,sref),200,b);
    const {until}=await call('/upi/subscriptions',200,a);
    if(i) assert.ok(new Date(until)>new Date(firstUntil)); else firstUntil=until;
  }
  assert.equal(await balance(),50);
  await call('/upi/platform-queue',403,a);
  if(browser) {
    const staff=await browser.newPage();
    await staff.goto(base);
    await staff.getByLabel('Email',{exact:true}).fill(testEmails.get('Test clinic'));
    await staff.getByLabel('Password',{exact:true}).fill(password);
    await staff.getByRole('button',{name:'Sign in',exact:true}).click();
    await (await import('./directory-ui.mjs')).checkDirectories(staff,call,a,password);
    await staff.getByRole('button',{name:'Reports',exact:true}).click();
    const from=staff.locator('input[name=from]');
    await from.click();
    await staff.locator('.flatpickr-calendar.open .flatpickr-day:not(.flatpickr-disabled)').nth(9).click();
    assert.match(await from.inputValue(),/^\d{4}-\d{2}-\d{2}$/);
    await staff.getByRole('button',{name:'Billing',exact:true}).click();
    await staff.getByRole('row').filter({hasText:bill.slice(0,8).toUpperCase()}).getByLabel('More actions').click();
    await staff.getByRole('button',{name:'Pay via UPI',exact:true}).click();
    await staff.getByLabel('UPI payment amount').fill('1');
    await staff.getByRole('button',{name:'Create payment link'}).click();
    const popup=staff.getByRole('dialog',{name:'UPI checkout'});
    await popup.getByRole('img').waitFor();
    const popupRef=ref();
    await popup.getByLabel(/Already paid/).fill(popupRef);
    await popup.getByRole('button',{name:'Submit for verification'}).click();
    await popup.getByText('Pending Verification',{exact:true}).waitFor();
    await popup.getByRole('button',{name:'Close checkout'}).click();
    const row=staff.locator('p').filter({hasText:/₹1 · Pending Verification/});
    await row.getByRole('button',{name:'Review bank record'}).click();
    await staff.getByLabel('Bank credit or refund reference').fill(popupRef);
    await staff.getByLabel('Statement amount').fill('1');
    await staff.getByLabel('Receiving merchant UPI ID').fill(merchant.vpa);
    await staff.getByLabel('Statement entry locator').fill('Isolated test statement row');
    await staff.getByRole('button',{name:'Record bank review'}).click();
    await staff.locator('p').filter({hasText:/₹1 · Verified/}).getByRole('button',{name:'View receipt'}).click();
    await popup.getByRole('button',{name:'Print receipt'}).waitFor();
    assert.equal(await balance(),51);
    console.log('Passed calendar selection and billing popup from QR through verified receipt.');
  }
  console.log('Passed clinic checkout, tenant isolation, UTR uniqueness, concurrent verification, multiple payments, refund, audit, platform purchase and renewal.');
} catch(e) { console.error(logs.replace(/Bearer\s+\S+/gi,'[token]')); throw e; }
finally {
  await browser?.close();
  if(child.exitCode===null && child.signalCode===null) {const ended=once(child,'exit'); child.kill(); await ended;}
  await rm(configPath,{force:true}); await rm(directory,{recursive:true,force:true});
}

