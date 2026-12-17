const {test}=require('node:test'),assert=require('node:assert/strict');
const {validateImport,buildHistory,annualData,annualPayments,vpTotal,personalHistory,reportOptions,paymentMetrics,aggregatePayments,exportHistory,teamExport,fileStem}=require('../public/commission-model.js');
const row=()=>({period:'2026-11-01',owner_nif:'100000001',chief_nif:null,source_name:'Pessoa <teste>',total:20,payload:{period:'Novembro 2026',people:[{id:'p100000001',total:20,rubrics:[{label:'Comissão',amount:20}]}],records:[],productionVdd:[],productionChe:[],adjustments:[],checks:[]}});
const data=()=>({version:1,identities:[{nif:'100000001',source_name:'Pessoa'}],rows:[row()]});
test('public report template contains no embedded payment history or identifiers',()=>{
 const fs=require('node:fs'),path=require('node:path'),html=fs.readFileSync(path.join(__dirname,'../public/commission-report.html'),'utf8');
 assert.match(html,/<script id="report-data" type="application\/json">\{\}<\/script>/);
 assert.equal(/(?<!\d)\d{9}(?!\d)/.test(html),false);
 assert.equal(/<script[^>]*src="https?:/.test(html),false);
});
test('import rejects cross-person detail, conflicting totals and duplicate payments',()=>{
 assert.equal(validateImport(data()).rows.length,1);
 for(const field of ['records','productionVdd','productionChe','adjustments','checks']){
  const d=data();d.rows[0].payload[field].push({owner:'p999999999'});assert.throws(()=>validateImport(d),/outra pessoa/);
 }
 const a=data();a.rows[0].total=99;assert.throws(()=>validateImport(a));
 const b=data();b.rows.push(row());assert.throws(()=>validateImport(b),/repetido/);
});
test('VP deduplicates original lines and preserves negative, zero and missing credits',()=>{
 const base={period:'Novembro 2026'};
 assert.equal(vpTotal([{...base,line:1,credits:2},{...base,line:1,credits:2},{...base,line:2,credits:-.5}]),1.5);
 assert.equal(vpTotal([{...base,line:1,credits:0}]),0);assert.equal(vpTotal([{...base,line:1}]),null);
});
test('CB and payment withholding are separate and actual source rates are used',()=>{
 const person={total:0,rubrics:[{label:'Comissões',amount:1000},{label:'Retenção CB (mínimo 10%)',amount:-150},{label:'Retenção Pagam',amount:-850}]},before=JSON.stringify(person);
 assert.deepEqual(paymentMetrics(person),{afterCB:850,cbRetention:-150,paymentRetention:-850,final:0,beforeCB:1000});assert.equal(JSON.stringify(person),before);
 const different={total:0,rubrics:[{label:'Comissões e prémios',amount:1000},{label:'Retenção CB',amount:-230},{label:'Retenção de Pagamento',amount:-770}]};assert.equal(paymentMetrics(different).afterCB,770);
 const release={total:112,rubrics:[{label:'Comissão',amount:100},{label:'Retenção CB',amount:-8},{label:'Retenção Pagam',amount:20}]};assert.equal(paymentMetrics(release).afterCB,92);assert.equal(paymentMetrics(release).beforeCB,100);
});
test('annual and team retention indicators reconcile, including negative, zero and missing payments',()=>{
 const a=row();a.total=0;a.payload.people[0]={id:'p100000001',name:'Escolhida',total:0,rubrics:[{label:'Comissão',amount:1000},{label:'Retenção CB',amount:-150},{label:'Retenção Pagam',amount:-850}]};
 const b=structuredClone(a);b.period='2026-12-01';b.payload.period='Dezembro 2026';b.total=-50;b.payload.people[0].total=-50;b.payload.people[0].rubrics=[{label:'Acerto',amount:-50}];
 const h=buildHistory([a,b],{kind:'person',key:a.owner_nif,label:'Escolhida'}),annual=annualData(h.years['2026'],'2026');
 assert.deepEqual(paymentMetrics(annual.people[0]),{afterCB:800,cbRetention:-150,paymentRetention:-850,final:-50,beforeCB:950});
 assert.equal(aggregatePayments([a.payload.people[0],b.payload.people[0]]).afterCB,800);assert.equal(paymentMetrics(b.payload.people[0]).afterCB,-50);
 assert.equal(paymentMetrics({total:0,rubrics:[]}).afterCB,0);assert.equal(paymentMetrics(undefined),null);assert.equal(aggregatePayments([]),null);assert.equal(paymentMetrics({total:NaN,rubrics:[]}),null);assert.equal(paymentMetrics({total:0,rubrics:[{amount:'0'}]}),null);
});
test('history follows the monthly chief and annual totals never count production twice',()=>{
 const a=row();a.chief_nif='100000010';a.payload.people[0].name='Comercial';a.payload.people[0].team='Equipa antiga';a.payload.productionVdd=[{owner:'p100000001',metrics:[{label:'Indicador',value:999}]}];
 const b=structuredClone(a);b.period='2026-12-01';b.chief_nif='100000011';b.payload.period='Dezembro 2026';b.payload.people[0].team='Equipa nova';
 const before=JSON.stringify([a,b]);const history=buildHistory([a,b],{kind:'person',key:a.owner_nif,label:'Comercial'});
 assert.equal(annualData(history.years['2026'],'2026').people[0].total,40);
 assert.equal(history.years['2026'].months['11'].people[0].team,'Equipa antiga');assert.equal(history.years['2026'].months['12'].people[0].team,'Equipa nova');
 const old=buildHistory([a,b],{kind:'team',key:a.chief_nif,label:'Antiga'});assert.deepEqual(Object.keys(old.years['2026'].months),['11']);assert.equal(JSON.stringify([a,b]),before);
 assert.equal(buildHistory([a],{kind:'person',key:'999999999',label:'Sem acesso'}),null);assert.equal(reportOptions([a,b]).filter(v=>v.kind==='team').length,2);
});
test('personal export retains only the chosen person in every year and every detail array',()=>{
 const a=row(),b=row();b.owner_nif='100000002';b.payload.people[0]={...b.payload.people[0],id:'p100000002',name:'Outra pessoa'};a.payload.people[0].name='Pessoa escolhida';
 const h=buildHistory([a,b],{kind:'team',key:null,label:'Equipa'});h.years['2026'].annual=annualData(h.years['2026'],'2026');const one=personalHistory(h,'p100000001');
 for(const year of Object.values(one.years))for(const m of Object.values(year.months)){assert.equal(m.people.length,1);assert.equal(m.people[0].id,'p100000001');}
 assert.equal(JSON.stringify(one).includes('Outra pessoa'),false);assert.throws(()=>personalHistory(h,'p999999999'),/Seleciona/);
});
test('rubrics require finite numeric amounts before totals are compared',()=>{
 for(const amount of [undefined,null,'20','',NaN,Infinity,-Infinity]){
  const d=data();d.rows[0].payload.people[0].rubrics=[{label:'Comissão',amount}];assert.throws(()=>validateImport(d),/numérico/);
 }
 const missing=data();missing.rows[0].payload.people[0].rubrics=[{label:'Sem valor'}];assert.throws(()=>validateImport(missing),/numérico/);
 const empty=data();empty.rows[0].payload.people[0].rubrics=[null];assert.throws(()=>validateImport(empty),/numérico/);
 const overflow=data();overflow.rows[0].payload.people[0].rubrics=[{amount:Number.MAX_VALUE},{amount:Number.MAX_VALUE}];assert.throws(()=>validateImport(overflow),/total/);
 const valid=data();valid.rows[0].payload.people[0].rubrics=[{label:'Positivo',amount:25},{label:'Acerto',amount:-5},{label:'Zero',amount:0}];assert.equal(validateImport(valid),valid);
 const decimals=data();decimals.rows[0].payload.people[0].rubrics=[{amount:19.9},{amount:.1}];assert.equal(validateImport(decimals),decimals);
});

function exportFixture(){
 const a=row();a.chief_nif='100000010';a.source_name='Pessoa escolhida';a.payload.people[0].name='Pessoa escolhida';
 for(const field of ['records','productionVdd','productionChe','adjustments','checks'])a.payload[field]=[{owner:'p100000001',name:'Detalhe pessoal'}];
 const chief=structuredClone(a);chief.owner_nif='100000010';chief.source_name='Chefe teste';chief.payload.people[0]={...chief.payload.people[0],id:'p100000010',name:'Chefe teste'};
 for(const field of ['records','productionVdd','productionChe','adjustments','checks'])chief.payload[field]=[{owner:'p100000010',name:'Detalhe do CE'}];
 const october=structuredClone(a);october.period='2026-10-01';october.payload.period='Outubro 2026';
 const old=structuredClone(a);old.period='2025-12-01';old.payload.period='Dezembro 2025';
 const moved=structuredClone(a);moved.period='2026-12-01';moved.payload.period='Dezembro 2026';moved.chief_nif='100000011';
 const history=buildHistory([a,chief,october,old,moved],{kind:'team',key:'100000010',label:'Equipa Chefe teste'});
 for(const year of Object.values(history.years))year.annual=annualData(year,'cached');
 return history;
}
test('individual export contains only the chosen month, year and person, never a cached annual/team payload',()=>{
 const h=exportFixture(),before=JSON.stringify(h),one=exportHistory(h,'2026','11','p100000001');
 assert.deepEqual(Object.keys(one.years),['2026']);assert.deepEqual(Object.keys(one.years['2026'].months),['11']);
 assert.equal(one.teamId,null);assert.equal(one.initialPeriod,'11');assert.equal(one.years['2026'].annual,undefined);
 assert.equal(JSON.stringify(one).includes('p100000010'),false);assert.equal(JSON.stringify(one).includes('Detalhe do CE'),false);
 assert.equal(one.years['2026'].months['11'].people[0].total,20);assert.equal(JSON.stringify(h),before);
 const annual=exportHistory(h,'2026','all','p100000001');
 assert.deepEqual(Object.keys(annual.years['2026'].months),['10','11']);assert.equal(annual.initialPeriod,'all');
 assert.equal(annualData(annual.years['2026'],'2026').people[0].total,40);
 assert.throws(()=>exportHistory(h,'2026','12'),/período/);assert.throws(()=>exportHistory(h,'2024','all'),/período/);
});
test('CE package contains a team summary, the own CE report and one isolated file per seller, respecting historical teams',()=>{
 const h=exportFixture(),before=JSON.stringify(h),pack=teamExport(h,'2026','11');
 assert.equal(pack.people,2);assert.equal(pack.hasChief,true);assert.equal(pack.reports.length,3);assert.match(pack.name,/2026-11\.zip$/);
 assert.equal(pack.reports.filter(r=>r.path.startsWith('CE/')).length,1);assert.equal(pack.reports.filter(r=>r.path.startsWith('Vendedores/')).length,1);
 for(const report of pack.reports){
  assert.deepEqual(Object.keys(report.history.years),['2026']);assert.deepEqual(Object.keys(report.history.years['2026'].months),['11']);
  if(report.history.personId){
   const month=report.history.years['2026'].months['11'];assert.equal(month.people.length,1);
   for(const field of ['records','productionVdd','productionChe','adjustments','checks'])assert.ok(month[field].every(r=>r.owner===report.history.personId));
  }
 }
 const noChief=teamExport(h,'2026','10');assert.equal(noChief.hasChief,false);assert.equal(noChief.reports.length,2);assert.equal(noChief.reports.some(r=>r.path.startsWith('CE/')),false);
 assert.equal(teamExport(h,'2026','all').reports[1].history.initialPeriod,'all');
 assert.throws(()=>teamExport(personalHistory(h,'p100000001'),'2026','11'),/equipa/);
 assert.equal(JSON.stringify(h),before);
});
test('ZIP filenames are safe and unique even for duplicate names; archive roundtrip keeps UTF-8 data and no outside files',async()=>{
 const h=exportFixture(),duplicate=structuredClone(h.years['2026'].months['11'].people[0]);
 duplicate.id='p100000002';h.years['2026'].months['11'].people.push(duplicate);
 for(const p of h.years['2026'].months['11'].people)if(p.id!=='p100000010')p.name='../../João : <teste>';
 assert.equal(fileStem('../../João : <teste>'),'Joao_teste');
 const pack=teamExport(h,'2026','11');assert.equal(new Set(pack.reports.map(r=>r.path)).size,4);
 const {archive}=await import('../src/commission-export.mjs'),{unzipSync,strFromU8}=require('fflate');
 const encoded=archive(pack.reports,history=>JSON.stringify(history)),files=unzipSync(encoded);
 assert.equal(encoded[0],0x50);assert.equal(encoded[1],0x4b);assert.equal(Object.keys(files).length,4);
 for(const report of pack.reports){assert.deepEqual(JSON.parse(strFromU8(files[report.path])),JSON.parse(JSON.stringify(report.history)));assert.equal(report.path.includes('..'),false);}
 assert.throws(()=>archive([{path:'../private.html',history:{}}],JSON.stringify),/filename/);
 assert.throws(()=>archive([pack.reports[0],pack.reports[0]],JSON.stringify),/filename/);
});
test('annual totals stay visible in monthly exports without leaking other people or old-year details',()=>{
 const h=exportFixture(),one=exportHistory(h,'2026','11','p100000001');
 assert.equal(annualPayments(h,'2026').afterCB,60);assert.equal(annualPayments(h,'2026','p100000001').afterCB,40);
 assert.equal(annualPayments(one,'2026','p100000001').afterCB,40);assert.equal(one.years['2026'].months['11'].people[0].total,20);
 assert.equal(annualPayments(one,'2026','p100000010'),null);assert.equal(annualPayments(one,'2025'),null);
 assert.equal(JSON.stringify(one).includes('p100000010'),false);assert.equal(one.annualSummary.people.length,1);
 assert.equal(annualPayments(exportHistory(one,'2026','11','p100000001'),'2026').afterCB,40);
});
test('coordination and partner management have distinct report groups derived from the latest source role, without duplicate identities',()=>{
 const coord={...row(),source_name:'Coordenador teste',role:'Coordenador'},partner={...row(),owner_nif:'100000002',source_name:'Gestora teste',role:'GESTORA_DE_PARCEIROS'};
 const old={...coord,period:'2025-11-01',role:'Vendedor'};
 const options=reportOptions([old,partner,coord]);assert.equal(options.length,2);
 assert.equal(options.find(o=>o.key===coord.owner_nif).group,'coordination');assert.equal(options.find(o=>o.key===partner.owner_nif).group,'partners');
});
test('Outlook drafts preserve UTF-8, recipients and exact attachments; draft headers never send or accept header injection',async()=>{
 const {emailDraft,emailSubject}=await import('../src/commission-export.mjs'),{default:PostalMime}=await import('postal-mime');
 const subject=emailSubject('Álvaro Pedro',new Date('2026-12-17T12:00:00Z'));assert.equal(subject,'Mapa de Pagamentos - Dezembro 2026 - Álvaro Pedro');
 for(const attachment of [{name:'Comissoes_Pessoa_2026-11.html',type:'text/html',data:'<html>Comissões e retenção CB</html>'},{name:'Comissoes_Equipa_2026-11.zip',type:'application/zip',data:new Uint8Array([0x50,0x4b,0,255,1])}]){
  const raw=emailDraft({from:'admin@example.test',to:'ce@example.test',subject,body:'Olá, segue o mapa de Novembro 2026.',attachment}),parsed=await PostalMime.parse(raw);
  assert.equal(parsed.to[0].address,'ce@example.test');assert.equal(parsed.from.address,'admin@example.test');assert.equal(parsed.subject,subject);assert.match(parsed.text,/Olá/);
  assert.equal(parsed.headers.find(h=>h.key==='x-unsent').value,'1');assert.equal(parsed.attachments.length,1);assert.equal(parsed.attachments[0].filename,attachment.name);
  assert.deepEqual(Buffer.from(parsed.attachments[0].content),typeof attachment.data==='string'?Buffer.from(attachment.data):Buffer.from(attachment.data));
  assert.ok(raw.split('\r\n').every(line=>line.length<998));
 }
 assert.throws(()=>emailDraft({from:'admin@example.test',to:'ce@example.test\r\nBcc: other@example.test',subject,attachment:{}}),/emails/);
 assert.throws(()=>emailDraft({from:'admin@example.test',to:'ce@example.test',subject:'subject\r\nBcc: other@example.test',attachment:{}}),/Assunto/);
});
