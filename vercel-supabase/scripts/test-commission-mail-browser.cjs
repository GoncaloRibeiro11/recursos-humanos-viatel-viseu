const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

module.exports=async function testCommissionMail(page,report,context,output){
 const {default:PostalMime}=await import('postal-mime');
 const viewport=page.viewportSize();
 const download=async selector=>{
  const pending=page.waitForEvent('download',{timeout:8000});await report.locator(selector).click();let file;
  try{file=await pending;}catch(error){throw new Error(error.message+' '+await report.locator('#mailForm').evaluate(form=>JSON.stringify({status:document.getElementById('mailStatus').textContent,invalid:[...form.elements].filter(el=>el.validity&&!el.validity.valid).map(el=>el.id)})));}
  return {name:file.suggestedFilename(),data:fs.readFileSync(await file.path())};
 };
 const map=await download('#exportTeam');await report.locator('#mailDialog').waitFor({state:'visible'});
 const frame=page.frames().find(f=>f!==page.mainFrame());
 await frame.waitForFunction(()=>document.getElementById('mailFrom').value==='admin@example.test');
 const month=await page.evaluate(()=>new Intl.DateTimeFormat('pt-PT',{month:'long',year:'numeric',timeZone:'Europe/Lisbon'}).format(new Date()).replace(' de ',' '));
 assert.equal(await report.locator('#mailSubject').inputValue(),'Mapa de Pagamentos - '+month[0].toUpperCase()+month.slice(1)+' - Chefe teste');
 assert.match(await report.locator('#mailBody').inputValue(),/Novembro 2026/);
 await report.locator('#mailTo').fill('ce@example.test');await report.locator('#mailRemember').check();
 for(const width of [1440,390,320]){
  await page.setViewportSize({width,height:1000});
  assert.equal(await report.locator('#mailDialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  assert.equal(await report.locator('#mailDialog').evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1;}),true);
  await page.screenshot({path:path.join(output,'email-outlook-'+width+'.png')});
 }
 const draft=await download('#mailDownload'),parsed=await PostalMime.parse(draft.data);
 assert.match(draft.name,/\.eml$/);assert.equal(parsed.to[0].address,'ce@example.test');assert.equal(parsed.from.address,'admin@example.test');
 assert.equal(parsed.attachments.length,1);assert.equal(parsed.attachments[0].filename,map.name);
 assert.deepEqual(Buffer.from(parsed.attachments[0].content),map.data);
 assert.equal(parsed.headers.find(h=>h.key==='x-unsent').value,'1');
 await page.waitForFunction(()=>Object.keys(localStorage).some(key=>key.startsWith('rh-commission-mail:v1:')&&localStorage.getItem(key).includes('ce@example.test')));
 await download('#exportTeam');await report.locator('#mailDialog').waitFor({state:'visible'});
 await frame.waitForFunction(()=>document.getElementById('mailTo').value==='ce@example.test');
 await report.locator('#mailCancel').click();
 await download('#exportPerson');await report.locator('#mailDialog').waitFor({state:'visible'});
 await frame.waitForFunction(()=>document.getElementById('mailFrom').value==='admin@example.test');
 assert.equal(await report.locator('#mailTo').inputValue(),'','the seller does not inherit the CE recipient');await report.locator('#mailCancel').click();
 const prefs=await page.evaluate(()=>JSON.stringify(localStorage));
 await page.evaluate(()=>window.postMessage({type:'commission-mail-save',id:'p100000099',from:'x@example.test',to:'other@example.test'},location.origin));
 assert.equal(await page.evaluate(()=>JSON.stringify(localStorage)),prefs,'messages outside the current report frame cannot change recipients');
 const originalUrl=page.url();await page.goto(new URL('/comissoes.html?as=chief',originalUrl).href);
 const otherReport=page.frameLocator('#reportFrame');await otherReport.locator('#total').filter({hasText:'30,00'}).waitFor();
 const pending=page.waitForEvent('download');await otherReport.locator('#exportTeam').click();await pending;
 const otherFrame=page.frames().find(f=>f!==page.mainFrame());await otherFrame.waitForFunction(()=>document.getElementById('mailFrom').value==='chief@example.test');
 assert.equal(await otherReport.locator('#mailTo').inputValue(),'','saved recipients are isolated by user');
 await page.goto(originalUrl);await page.frameLocator('#reportFrame').locator('#total').filter({hasText:'30,00'}).waitFor();
 await page.setViewportSize(viewport);
 console.log(JSON.stringify({outlookDraftWithAttachment:true,subjectCurrentLisbonMonth:true,noEmailSent:true,rememberRecipientOptIn:true,recipientPerPerson:true,preferencesPerUser:true,untrustedMessagesIgnored:true,emailMobile320:true}));
};
