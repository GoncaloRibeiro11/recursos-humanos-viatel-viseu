const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {unzipSync,strFromU8}=require('fflate');
const testCommissionMail=require('./test-commission-mail-browser.cjs');

module.exports=async function testCommissionExports(page,report,context,output){
 const readHistory=html=>page.evaluate(source=>JSON.parse(new DOMParser().parseFromString(source,'text/html').getElementById('report-data').textContent),html);
 const download=async selector=>{
  const pending=page.waitForEvent('download');await report.locator(selector).click();
  const result=await pending;if(await report.locator('#mailDialog').isVisible())await report.locator('#mailCancel').click();return {name:result.suggestedFilename(),bytes:fs.readFileSync(await result.path())};
 };
 const checkSingle=async(html,id,months)=>{
  assert.equal(/<script[^>]+src=/.test(html),false);
  const history=await readHistory(html);
  assert.equal(history.personId,id);assert.equal(history.teamId,null);
  assert.deepEqual(Object.keys(history.years),['2026']);assert.deepEqual(Object.keys(history.years['2026'].months),months);
  assert.equal(history.years['2026'].annual,undefined);
  for(const month of Object.values(history.years['2026'].months)){
   assert.deepEqual(month.people.map(p=>p.id),[id]);
   for(const field of ['records','productionVdd','productionChe','adjustments','checks'])assert.ok(month[field].every(r=>r.owner===id));
  }
  return history;
 };
 const originalViewport=page.viewportSize();
 await report.locator('#year').selectOption('2026');await report.locator('#period').selectOption('11');
 await report.locator('#person').selectOption('all');
 assert.match(await report.locator('#annualTotal').innerText(),/60,00/);
 assert.equal(await report.locator('#exportPerson').isDisabled(),true);
 assert.equal(await report.locator('#exportTeam').isVisible(),true);
 assert.equal(await report.locator('#exportTeam svg').count(),1);
 for(const width of [1440,390,320]){
  await page.setViewportSize({width,height:1000});
  assert.equal(await report.locator('body').evaluate(el=>el.scrollWidth<=innerWidth+1),true);
  assert.equal(await report.locator('#exportTeam').evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1;}),true);
  await page.screenshot({path:path.join(output,'exportacoes-'+width+'.png')});
 }
 await page.setViewportSize(originalViewport);
 await report.locator('#person').selectOption('p100000001');
 assert.match(await report.locator('#annualTotal').innerText(),/50,00/);
 const individual=await download('#exportPerson');
 assert.equal(individual.name,'Comissoes_Comercial_teste_2026-11.html');
 await checkSingle(individual.bytes.toString('utf8'),'p100000001',['11']);
 const zipped=await download('#exportTeam');
 assert.match(zipped.name,/Equipa_Chefe_teste_2026-11\.zip$/);
 const files=unzipSync(zipped.bytes),names=Object.keys(files);
 assert.equal(names.length,3,'package exports the complete team even if one person is selected');
 const chiefName=names.find(name=>name.startsWith('CE/')),sellerName=names.find(name=>name.startsWith('Vendedores/'));
 assert.ok(chiefName);assert.ok(sellerName);assert.ok(names.includes('Resumo_Equipa_2026-11.html'));
 const chiefHtml=strFromU8(files[chiefName]),sellerHtml=strFromU8(files[sellerName]);
 await checkSingle(chiefHtml,'p100000010',['11']);await checkSingle(sellerHtml,'p100000001',['11']);
 assert.equal(chiefHtml.includes('p100000001'),false);assert.equal(sellerHtml.includes('p100000010'),false);
 const summary=await readHistory(strFromU8(files['Resumo_Equipa_2026-11.html']));
 assert.deepEqual(summary.years['2026'].months['11'].people.map(p=>p.id).sort(),['p100000001','p100000010']);
 const offline=await context.newPage(),requests=[];
 await offline.route('**/*',route=>{requests.push(route.request().url());return route.abort();});
 await offline.setContent(sellerHtml);await offline.locator('#total').filter({hasText:'20,00'}).waitFor();
 assert.match(await offline.locator('#annualTotal').innerText(),/50,00/);
 assert.equal(await offline.locator('#year option').count(),1);assert.equal(await offline.locator('#exportTeam').isVisible(),false);
 assert.equal(await offline.locator('#period').inputValue(),'11');
 await offline.emulateMedia({media:'print'});assert.equal(await offline.locator('#exportPerson').isVisible(),false);
 await offline.emulateMedia({media:'screen'});
 await offline.setContent(chiefHtml);await offline.locator('#total').filter({hasText:'10,00'}).waitFor();
 assert.match(await offline.locator('#heading').innerText(),/Chefe teste/);
 assert.equal(await offline.locator('#exportTeam').isVisible(),false);
 await offline.setContent(strFromU8(files['Resumo_Equipa_2026-11.html']));await offline.locator('#total').filter({hasText:'30,00'}).waitFor();
 assert.equal(await offline.locator('#person option').count(),3);
 assert.deepEqual(requests,[],'downloaded reports open offline without contacting the portal or authentication service');
 await offline.close();
 await report.locator('#period').selectOption('all');
 const annual=unzipSync((await download('#exportTeam')).bytes);
 assert.ok(annual['Resumo_Equipa_2026_Acumulado.html']);
 const annualSeller=strFromU8(annual[Object.keys(annual).find(name=>name.startsWith('Vendedores/'))]);
 const annualHistory=await checkSingle(annualSeller,'p100000001',['10','11']);
 assert.equal(annualHistory.initialPeriod,'all');
 const annualPage=await context.newPage();await annualPage.setContent(annualSeller);await annualPage.locator('#total').filter({hasText:'50,00'}).waitFor();
 assert.equal(await annualPage.locator('#period').inputValue(),'all');await annualPage.close();
 await report.locator('#period').selectOption('10');
 const noChief=unzipSync((await download('#exportTeam')).bytes);
 assert.equal(Object.keys(noChief).some(name=>name.startsWith('CE/')),false);
 assert.match(await report.locator('#exportStatus').textContent(),/Sem pagamento próprio do CE/);
 await report.locator('#period').selectOption('11');await report.locator('#person').selectOption('p100000010');
 const chiefIndividual=await download('#exportPerson');
 await checkSingle(chiefIndividual.bytes.toString('utf8'),'p100000010',['11']);
 await report.locator('#person').selectOption('p100000001');
 await testCommissionMail(page,report,context,output);
 console.log(JSON.stringify({teamZip:true,ownChiefFile:true,oneFilePerSeller:true,selectedMonthOnly:true,selectedYearOnly:true,annualExport:true,offlineReports:true,individualPrivacy:true,noInventedChiefPayment:true,mobile320:true}));
};
