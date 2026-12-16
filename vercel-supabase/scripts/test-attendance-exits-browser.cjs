const assert = require('node:assert/strict');
const path = require('node:path');

module.exports = async function testAttendanceExits(page, database, writes, fixture){
  const original = {
    people:database.rh_persons, records:database.rh_attendance_records,
    vacations:database.rh_vacations, profile:{...database.user_profiles[0]},
    enabled:fixture.enabled, rows:fixture.rows
  };
  const person = (id, fields = {}) => ({
    id, name:'Attendance ' + id, role_code:'vendedor', chefe_id:'attendance-ce-a',
    ativo:true, entrada:'2026-01-01', empresa:'Current Company', carga:'20h',
    ...fields, data:{color:'#0284c7'}
  });
  const reload = async () => {
    await page.reload();
    await page.waitForFunction(() => document.body.classList.contains('authenticated'));
    await page.evaluate(() => {
      currentMonth=11; assidPeriodMode='payroll';
      assidFilters={name:'Attendance ',role:[],chefe:[],empresa:[],carga:[]};
      switchTab('assid');
    });
  };
  const ids = () => page.evaluate(() => filteredAssidPersons().map(person => person.id).sort());
  const row = name => page.locator('#sheet tbody tr').filter({has:page.locator('.name-text > span:first-child', {hasText:new RegExp('^Attendance ' + name + '$')})});
  const cell = (name, date) => row(name).locator('td.day-cell').nth(Math.round((Date.parse(date)-Date.parse('2026-11-21'))/86400000));
  const offset = writes.length;
  try {
    database.rh_persons = [
      person('attendance-ce-a',{name:'Manager A',role_code:'chefe_equipa',chefe_id:'attendance-ce-a'}),
      person('attendance-ce-b',{name:'Manager B',role_code:'chefe_equipa',chefe_id:'attendance-ce-b'}),
      person('active'),
      person('departed',{ativo:false,entrada:'2026-11-25',saida:'2026-12-10',role_code:'gestor_parceiros',empresa:'Archived Company',carga:'30h'}),
      person('before',{ativo:false,saida:'2026-11-20'}),
      person('first-day',{ativo:false,saida:'2026-11-21'}),
      person('last-day',{ativo:false,entrada:'2026-12-20',saida:'2026-12-20'}),
      person('future',{entrada:'2026-12-21'}),
      person('unknown-exit',{ativo:false}),
      person('transfer',{ativo:false,saida:'2026-12-10',chefe_id:'attendance-ce-b'}),
      person('no-records',{ativo:false,saida:'2026-12-10',empresa:'Empty Company'}),
      person('outside-only',{ativo:false,entrada:'2026-11-25',saida:'2026-12-10'}),
      person('sick-only',{ativo:false,saida:'2026-12-10'}),
      person('absence-only',{ativo:false,saida:'2026-12-10'}),
      person('vacation-only',{ativo:false,saida:'2026-12-10'}),
      person('other-team-only',{ativo:false,saida:'2026-12-10',chefe_id:'attendance-ce-b'})
    ];
    database.rh_attendance_records = [
      ['departed','2026-11-24','P'], ['departed','2026-11-25','P'],
      ['departed','2026-12-09','FJ'], ['departed','2026-12-10','P'],
      ['departed','2026-12-11','FI'], ['transfer','2026-11-27','P'],
      ['transfer','2026-12-09','P'], ['transfer','2026-12-10','B'],
      ['transfer','2026-12-11','P'], ['sick-only','2026-12-09','B'],
      ['absence-only','2026-12-09','FI'], ['other-team-only','2026-11-27','P'],
      ['outside-only','2026-11-20','P'], ['outside-only','2026-12-11','P'],
      ['outside-only','2026-12-06','P'], ['outside-only','2026-12-08','P']
    ].map(([person_id,record_date,code]) => ({person_id,record_date,code}));
    database.rh_vacations = ['departed','vacation-only'].map(person_id => ({id:'attendance-vacation-'+person_id,person_id,start_date:'2026-12-02',end_date:'2026-12-02',data:{}}));
    Object.assign(database.user_profiles[0],{role:'admin',person_id:'attendance-ce-a'});
    fixture.enabled=false;
    const stored = JSON.stringify([database.rh_persons,database.rh_attendance_records,database.rh_vacations]);
    const expected = ['absence-only','active','departed','other-team-only','sick-only','transfer','vacation-only'];
    await reload();
    assert.deepEqual(await ids(),expected,'inactive staff need a real attendance or vacation day inside the employment and payroll period; blank active staff remain visible');
    assert.equal(await cell('departed','2026-11-24').getAttribute('onclick'),null);
    assert.match(await cell('departed','2026-11-24').getAttribute('title'),/Antes da entrada/);
    assert.equal(await cell('departed','2026-11-25').textContent(),'P');
    assert.equal(await cell('departed','2026-12-10').textContent(),'P');
    assert.ok(await cell('departed','2026-12-10').getAttribute('onclick'),'exit date is inclusive and editable for admin');
    assert.equal(await cell('departed','2026-12-11').getAttribute('onclick'),null);
    assert.match(await cell('departed','2026-12-11').getAttribute('title'),/Depois da saída/);
    assert.deepEqual(await row('departed').locator('.sum-cell').allTextContents(),['1','2','1','0','0','20%']);
    assert.equal(await page.locator('#assidStats .stat-value').nth(0).textContent(),'7');
    assert.equal(await page.locator('#assidStats .stat-value').nth(3).textContent(),'5');
    assert.equal(await page.locator('#assidStats .stat-value').nth(5).textContent(),'1');
    assert.equal(await cell('sick-only','2026-12-09').textContent(),'B');
    assert.equal(await cell('absence-only','2026-12-09').textContent(),'FI');
    assert.match(await cell('vacation-only','2026-12-02').textContent(),/F/);
    assert.ok(await page.locator('#assidFilters select').nth(0).locator('option[value="gestor_parceiros"]').count());
    assert.ok(await page.locator('#assidFilters select').nth(2).locator('option[value="Archived Company"]').count());
    assert.ok(await page.locator('#assidFilters select').nth(3).locator('option[value="30h"]').count());
    assert.equal(await page.locator('#assidFilters select').nth(2).locator('option[value="Empty Company"]').count(),0);
    await page.evaluate(() => {
      window.print=()=>{}; doPrintAssid();
      cellClick('departed','2026-12-11'); cellClick('departed','2026-11-24');
    });
    const printed = page.locator('#printArea tbody tr').filter({hasText:'Attendance departed'});
    assert.equal(await printed.count(),1);
    assert.equal(await printed.locator('td').filter({hasText:/^P$/}).count(),2);
    assert.equal(await printed.locator('td').filter({hasText:/^FI$/}).count(),0);
    assert.equal(await page.locator('#printArea tbody tr').filter({hasText:'Attendance no-records'}).count(),0);
    assert.equal(writes.length,offset,'viewing, printing and locked-day clicks never write data');
    await page.locator('#assidFilters select').nth(2).selectOption(['Archived Company']);
    assert.deepEqual(await ids(),['departed']);
    await page.evaluate(() => {clearAssidFilters(); assidFilters.name='Attendance '; setAssidPeriodMode('month');});
    assert.deepEqual(await ids(),['absence-only','active','departed','future','sick-only','transfer','vacation-only']);
    await page.evaluate(() => {currentMonth=10;renderAssidFilters();renderSheet();});
    assert.deepEqual(await ids(),['active','departed','other-team-only','transfer']);

    fixture.enabled=true;
    fixture.rows=database.rh_persons.map(person => ({
      id:'assignment-'+person.id, person_id:person.id, role_code:person.role_code,
      chefe_id:person.chefe_id, valid_from:'0001-01-01', valid_to:null,
      person_snapshot:{name:person.name,ativo:person.ativo,entrada:person.entrada,saida:person.saida,color:'#0284c7'}
    }));
    for (const id of ['transfer','other-team-only']){
      fixture.rows.find(row => row.person_id===id).valid_from='2026-12-01';
      fixture.rows.push({id:id+'-old',person_id:id,role_code:'vendedor',chefe_id:'attendance-ce-a',valid_from:'0001-01-01',valid_to:'2026-12-01',person_snapshot:{name:'Attendance '+id,ativo:false,entrada:'2026-01-01',saida:'2026-12-10',color:'#0284c7'}});
    }
    await reload();
    assert.deepEqual(await ids(),expected,'history-enabled selection has the same employment boundaries');
    await page.evaluate(() => {assidFilters={name:'Attendance ',role:[],chefe:['attendance-ce-a'],empresa:[],carga:[]};renderSheet();renderAssidStats();});
    assert.equal(await row('transfer').locator('.sum-cell').nth(1).textContent(),'1');
    assert.equal(await cell('transfer','2026-12-09').getAttribute('onclick'),null);
    await page.evaluate(() => {assidFilters.chefe=['attendance-ce-b'];renderSheet();renderAssidStats();});
    assert.deepEqual(await ids(),['transfer']);
    assert.equal(await row('transfer').locator('.sum-cell').nth(1).textContent(),'1');
    assert.equal(await row('transfer').locator('.sum-cell').nth(4).textContent(),'1');

    for (const manager of ['attendance-ce-a','attendance-ce-b']){
      Object.assign(database.user_profiles[0],{role:'gestor',person_id:manager});
      await reload();
      assert.equal((await ids()).includes('transfer'),true,'former manager can still see the departed seller during their assignment');
      assert.equal(await row('transfer').locator('.sum-cell').nth(1).textContent(),'1');
      const forbiddenDate=manager==='attendance-ce-a'?'2026-12-09':'2026-11-27';
      assert.equal(await cell('transfer',forbiddenDate).getAttribute('onclick'),null);
      if (manager==='attendance-ce-a') assert.equal((await ids()).includes('departed'),true);
      else assert.deepEqual(await ids(),['transfer']);
      assert.equal((await ids()).includes('other-team-only'),manager==='attendance-ce-a','marks in another team cannot reveal an empty row to the new manager');
    }
    Object.assign(database.user_profiles[0],{role:'admin',person_id:'attendance-ce-a'});
    await reload();
    for (const width of [1440,390]){
      await page.setViewportSize({width,height:900});
      assert.equal(await row('departed').count(),1);
      await row('departed').scrollIntoViewIfNeeded();
      await page.screenshot({path:path.resolve(__dirname,`../../../../recovery/attendance-exits-${width}.png`)});
    }
    assert.equal(JSON.stringify([database.rh_persons,database.rh_attendance_records,database.rh_vacations]),stored);
    assert.equal(writes.length,offset,'no historical staff, attendance or vacation records were changed');
    console.log(JSON.stringify({attendanceExitsVisible:true,emptyInactiveHidden:true,emptyActiveVisible:true,absenceAndVacationOnlyIncluded:true,inclusiveEmploymentDates:true,payrollAndCalendar:true,filtersIncludeFormerStaff:true,printIncludesFormerStaff:true,postExitLocked:true,managerHistoryScoped:true,recordsUnchanged:true}));
  } finally {
    database.rh_persons=original.people; database.rh_attendance_records=original.records;
    database.rh_vacations=original.vacations; Object.assign(database.user_profiles[0],original.profile);
    fixture.enabled=original.enabled;fixture.rows=original.rows;
    await page.setViewportSize({width:1440,height:900});
    await page.reload();await page.waitForFunction(() => document.body.classList.contains('authenticated'));
  }
};
