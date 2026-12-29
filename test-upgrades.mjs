import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import vm from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import {createApp} from './server.mjs';

const pubOrigin='https://pub.example';
const localOrigin='http://127.0.0.1:4173';
const evilOrigin='https://evil.example';
const dir=await mkdtemp(join(tmpdir(),'breathe-upgrades-'));
const dbPath=join(dir,'workspace.sqlite');
const backupPath=join(dir,'nested','backup.sqlite');

const app=createApp({
  dbPath,
  origin:pubOrigin,
  allowedOrigins:[pubOrigin,localOrigin],
  publicConfig:{spotifyClientId:'a'.repeat(32),googleClientId:'12345.apps.googleusercontent.com'}
});

const send=(path,method='GET',body,cookie='',user='',targetOrigin=pubOrigin,headerOrigin=targetOrigin)=>
  app.handle(new Request(targetOrigin+path,{
    method,
    body:body!==undefined?JSON.stringify(body):undefined,
    headers:{
      ...(cookie?{cookie}:{}),
      ...(user?{'X-Breathe-User':user}:{}),
      ...(method!=='GET'?{origin:headerOrigin,'Content-Type':'application/json'}:{})
    }
  }));

try{
  // 1. Health & public config
  const health=await send('/api/health');
  assert.equal(health.status,200);
  assert.deepEqual(await health.json(),{ok:true,status:'healthy'});

  const cfg=await send('/api/config');
  assert.equal(cfg.status,200);
  assert.deepEqual(await cfg.json(),{
    spotifyClientId:'a'.repeat(32),
    googleClientId:'12345.apps.googleusercontent.com'
  });

  // 2. Multi-origin allowlist & Secure cookie behavior
  assert.equal((await send('/api/health','GET',undefined,'','',evilOrigin)).status,403);
  assert.equal((await send('/api/health','GET',undefined,'','',localOrigin)).status,200);
  assert.equal(
    app.resolveOrigin({headers:{host:'pub.example','x-forwarded-proto':'https'}}),
    pubOrigin
  );
  assert.equal(
    app.resolveOrigin({headers:{host:'127.0.0.1:4173'}}),
    localOrigin
  );
  assert.equal(
    app.resolveOrigin({headers:{host:'evil.example','x-forwarded-proto':'https'}}),
    null
  );

  // Register on HTTPS -> Secure cookie
  const pw1=randomUUID();
  const pw2=randomUUID();
  const pw3=randomUUID();
  const regRes=await send('/api/register','POST',{invite:app.invite(),username:'alice',password:pw1});
  assert.equal(regRes.status,200);
  const regCookieHeader=regRes.headers.get('set-cookie');
  assert.match(regCookieHeader,/HttpOnly/);
  assert.match(regCookieHeader,/Secure/);
  const alice=await regRes.json();
  const cookieHttps=regCookieHeader.split(';')[0];

  // Login on loopback HTTP -> NO Secure flag
  const localLogin=await send('/api/login','POST',{username:'alice',password:pw1},'','',localOrigin);
  assert.equal(localLogin.status,200);
  const localCookieHeader=localLogin.headers.get('set-cookie');
  assert.match(localCookieHeader,/HttpOnly/);
  assert.doesNotMatch(localCookieHeader,/Secure/);
  const cookieLocal=localCookieHeader.split(';')[0];

  // 3. 409 conflict includes latest revision & data snapshot
  const snap1={
    planner:{tasks:[{id:'t1',title:'Task A',done:false}],goals:[],vision:[],habits:[],moods:{}},
    flow:{minutes:25,left:1500,until:0,task:'t1',log:[{id:'l1',day:'2026-12-29',seconds:300,task:'t1'}]}
  };
  assert.equal((await send('/api/data','PUT',{revision:0,data:snap1},cookieHttps,alice.id)).status,200);

  const conflictRes=await send('/api/data','PUT',{revision:0,data:{planner:{tasks:[],goals:[],vision:[],habits:[],moods:{}},flow:{minutes:25,left:1500,until:0,task:'',log:[]}}},cookieLocal,alice.id,localOrigin);
  assert.equal(conflictRes.status,409);
  const conflictBody=await conflictRes.json();
  assert.equal(conflictBody.revision,1);
  assert.deepEqual(conflictBody.data,snap1);

  // 4. Export JSON backup
  const expRes=await send('/api/export','GET',undefined,cookieHttps);
  assert.equal(expRes.status,200);
  assert.match(expRes.headers.get('content-disposition')||'',/attachment; filename="breathe-backup-alice\.json"/);
  const expJson=await expRes.json();
  assert.equal(expJson.username,'alice');
  assert.equal(expJson.revision,1);
  assert.deepEqual(expJson.data,snap1);

  // 5. listUsers never leaks secrets
  const users=app.listUsers();
  assert.equal(users.length,1);
  assert.equal(users[0].username,'alice');
  assert.equal(users[0].active_sessions,2);
  assert.equal('password_hash' in users[0],false);
  assert.equal('password_salt' in users[0],false);

  // 6. change-password rotates session & revokes other sessions
  const chRes=await send('/api/change-password','POST',{currentPassword:pw1,newPassword:pw2},cookieHttps,alice.id);
  assert.equal(chRes.status,200);
  const chCookie=chRes.headers.get('set-cookie').split(';')[0];
  assert.equal((await send('/api/me','GET',undefined,cookieLocal,'',localOrigin)).status,401);
  assert.equal((await send('/api/me','GET',undefined,chCookie)).status,200);
  assert.equal((await send('/api/login','POST',{username:'alice',password:pw1})).status,401);

  // 7. reset-password invalidates old sessions, creates fresh session, single-use token
  const resetInfo=app.createResetToken('alice');
  assert.equal(resetInfo.username,'alice');
  const rstRes=await send('/api/reset-password','POST',{username:'alice',token:resetInfo.token,newPassword:pw3});
  assert.equal(rstRes.status,200);
  const rstCookie=rstRes.headers.get('set-cookie').split(';')[0];
  assert.equal((await send('/api/me','GET',undefined,chCookie)).status,401);
  assert.equal((await send('/api/me','GET',undefined,rstCookie)).status,200);
  assert.equal((await send('/api/reset-password','POST',{username:'alice',token:resetInfo.token,newPassword:pw1})).status,400);

  // 8. logout-all clears remaining sessions
  assert.equal((await send('/api/logout-all','POST',{},rstCookie,alice.id)).status,200);
  assert.equal((await send('/api/me','GET',undefined,rstCookie)).status,401);

  // 9. Backup via VACUUM INTO & verify integrity
  const savedBackup=app.backup(backupPath);
  assert.equal(savedBackup,backupPath);
  const bdb=new DatabaseSync(backupPath);
  const brow=bdb.prepare('SELECT username, revision FROM users WHERE username = ?').get('alice');
  assert.equal(brow.username,'alice');
  assert.equal(brow.revision,1);
  bdb.close();

  // 10. revokeUser (revoke sessions, then delete account)
  const relog=await send('/api/login','POST',{username:'alice',password:pw3});
  assert.equal(relog.status,200);
  const relogCookie=relog.headers.get('set-cookie').split(';')[0];
  const rev1=app.revokeUser('alice');
  assert.equal(rev1.sessionsRevoked,1);
  assert.equal(rev1.deleted,false);
  assert.equal((await send('/api/me','GET',undefined,relogCookie)).status,401);
  const rev2=app.revokeUser('alice',{deleteAccount:true});
  assert.equal(rev2.deleted,true);
  assert.equal(app.listUsers().length,0);

  // 11. Test mergeWorkspace from public/tide.js
  const tideSrc=await readFile(new URL('./public/tide.js',import.meta.url),'utf8');
  const tideCtx={
    document:{documentElement:{dataset:{server:'yes'}}},
    structuredClone,
    console,
    Date,
    JSON,
    Math,
    Map,
    Set,
    Array,
    Object,
    String,
    Number
  };
  vm.createContext(tideCtx);
  vm.runInContext(tideSrc,tideCtx);

  const base={
    planner:{
      tasks:[
        {id:'t1',title:'Keep',done:false},
        {id:'t2',title:'DeleteLocal',done:false},
        {id:'t3',title:'EditRemote',done:false}
      ],
      goals:[{id:'g1',title:'Goal 1',steps:[{id:'s1',title:'S1',done:false},{id:'s2',title:'S2',done:false}]}],
      vision:[],
      habits:[{id:'h1',title:'Read',dates:{'2026-12-28':true}}],
      moods:{'2026-12-28':'Bình yên'},
      displayName:'Alice'
    },
    flow:{minutes:25,left:1500,until:0,task:'t1',log:[{id:'l1',day:'2026-12-28',seconds:600,task:'t1'}],appointments:[{id:'a1',title:'Call',at:100}]}
  };
  const remote={
    planner:{
      tasks:[
        {id:'t1',title:'Keep',done:false},
        {id:'t2',title:'DeleteLocal',done:false},
        {id:'t3',title:'EditRemote (updated)',done:true},
        {id:'t4',title:'AddedRemote',done:false}
      ],
      goals:[{id:'g1',title:'Goal 1',steps:[{id:'s1',title:'S1',done:true},{id:'s2',title:'S2',done:false}]}],
      vision:[],
      habits:[{id:'h1',title:'Read',dates:{'2026-12-28':true,'2026-12-29':true}}],
      moods:{'2026-12-28':'Bình yên','2026-12-29':'Nhiều năng lượng'},
      displayName:'Alice Remote'
    },
    flow:{minutes:25,left:1200,until:0,task:'t1',log:[{id:'l1',day:'2026-12-28',seconds:600,task:'t1'},{id:'l2',day:'2026-12-29',seconds:900,task:'t3'}],appointments:[{id:'a1',title:'Call',at:100}]}
  };
  const local={
    planner:{
      tasks:[
        {id:'t1',title:'Keep',done:false},
        {id:'t3',title:'EditRemote',done:false},
        {id:'t5',title:'AddedLocal',done:false}
      ],
      goals:[{id:'g1',title:'Goal 1',steps:[{id:'s1',title:'S1',done:false},{id:'s2',title:'S2',done:true}]}],
      vision:[],
      habits:[{id:'h1',title:'Read',dates:{'2026-12-28':true,'2026-12-30':true}}],
      moods:{'2026-12-28':'Bình thường'},
      displayName:'Alice'
    },
    flow:{minutes:25,left:1500,until:0,task:'t5',log:[{id:'l1',day:'2026-12-28',seconds:600,task:'t1'},{id:'l3',day:'2026-12-30',seconds:450,task:'t5'}],appointments:[{id:'a1',title:'Call',at:100},{id:'a2',title:'Meet',at:200}]}
  };

  const merged=tideCtx.mergeWorkspace(base,remote,local);
  const taskIds=merged.planner.tasks.map(t=>t.id);
  assert.equal(taskIds.includes('t2'),false,'deleted local task stays deleted');
  assert.equal(taskIds.includes('t4'),true,'remote addition preserved');
  assert.equal(taskIds.includes('t5'),true,'local addition preserved');
  assert.equal(merged.planner.tasks.find(t=>t.id==='t3').title,'EditRemote (updated)');
  assert.equal(merged.planner.displayName,'Alice Remote');
  assert.equal(merged.planner.goals[0].steps.find(s=>s.id==='s1').done,true);
  assert.equal(merged.planner.goals[0].steps.find(s=>s.id==='s2').done,true);
  assert.deepEqual([...Object.keys(merged.planner.habits[0].dates)].sort(),['2026-12-28','2026-12-29','2026-12-30']);
  assert.equal(merged.planner.moods['2026-12-28'],'Bình thường');
  assert.equal(merged.planner.moods['2026-12-29'],'Nhiều năng lượng');
  assert.deepEqual([...merged.flow.log.map(l=>l.id)].sort(),['l1','l2','l3']);
  assert.equal(merged.flow.appointments.length,2);
  assert.equal(merged.flow.task,'t5');
  assert.equal(merged.flow.left,1200);

  // 12. Test cross-week & cross-year habitStreak from public/app.js
  const appSrc=await readFile(new URL('./public/app.js',import.meta.url),'utf8');
  const helperFns=appSrc.slice(appSrc.indexOf('function dateKey('),appSrc.indexOf('function plannerDate('))
    +'\n'+appSrc.slice(appSrc.indexOf('function habitStreak('),appSrc.indexOf('function gardenView('));
  const appCtx={Date,String,Number};
  vm.createContext(appCtx);
  vm.runInContext(helperFns,appCtx);

  const habit={dates:{
    '2026-12-29':true,
    '2026-12-30':true,
    '2026-12-31':true,
    '2027-01-01':true,
    '2027-01-02':true
  }};
  assert.equal(appCtx.habitStreak(habit,['2027-01-01','2027-01-02','2027-01-03']),5);
  assert.equal(appCtx.habitStreak({dates:{'2026-12-20':true}},['2027-01-01','2027-01-02']),0);

  // 13. Static SEO & PWA assets served with correct MIME types
  for(const [assetPath,expectedMime] of [
    ['/favicon.svg','image/svg+xml'],
    ['/robots.txt','text/plain'],
    ['/sitemap.xml','application/xml'],
    ['/manifest.webmanifest','application/manifest+json'],
    ['/map.css','text/css'],
    ['/map.js','text/javascript']
  ]){
    const r=await send(assetPath,'GET');
    assert.equal(r.status,200,`Expected 200 for ${assetPath}`);
    assert.ok((r.headers.get('content-type')||'').includes(expectedMime),`Unexpected MIME for ${assetPath}: ${r.headers.get('content-type')}`);
  }

  // 14. HTML pages load map.css, map.js, #map nav link & preserve strict CSP
  for(const htmlFile of ['preview.html','index.html']){
    const html=await readFile(new URL('./public/'+htmlFile,import.meta.url),'utf8');
    assert.match(html,/href="map\.css"/,`${htmlFile} should link map.css`);
    assert.match(html,/src="map\.js"/,`${htmlFile} should load map.js`);
    assert.match(html,/<a href="#map">Bản đồ<\/a>/,`${htmlFile} should have #map nav link`);
    const csp=html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/);
    assert.ok(csp,`${htmlFile} should keep CSP meta tag`);
    const scriptSrc=(csp[1].match(/script-src[^;]*/)||[''])[0];
    assert.equal(scriptSrc.includes("'unsafe-inline'"),false,`${htmlFile} script-src must not allow unsafe-inline`);
  }

  // 15. Unit test public/map.js buildBreatheMapTree mapper
  const mapSrc=await readFile(new URL('./public/map.js',import.meta.url),'utf8');
  const mapCtx={window:undefined,document:undefined,localStorage:{getItem:()=>null,setItem:()=>{}},console};
  vm.createContext(mapCtx);
  vm.runInContext(mapSrc,mapCtx);

  const emptyPlanner={goals:[],tasks:[],habits:[],moods:{},vision:[]};
  const emptyTree=mapCtx.buildBreatheMapTree(emptyPlanner,{log:[]},{
    lifeAreas:['Sự nghiệp','Tài chính','Sức khỏe thể chất','Mối quan hệ','Phát triển bản thân','Sức khỏe tinh thần'],
    areaColors:['#88b89c','#dec090','#f1a6a2','#92c9c7','#829bd3','#c0aedc'],
    areaFor:g=>g.area||'Sự nghiệp',
    completedGoal:g=>g.steps.length>0&&g.steps.every(s=>s.done),
    weekKeys:()=>['2027-01-01','2027-01-02','2027-01-03'],
    habitStreak:()=>0,
    habitStage:()=> 'seed',
    localDay:()=> '2027-01-01'
  });
  assert.equal(emptyTree.isEmpty,true);
  assert.equal(emptyTree.children.length,4);
  assert.equal(emptyTree.rollup.goalsCount,0);

  const samplePlanner={
    displayName:'Hoàng',
    goals:[
      {id:'g1',title:'Ship App',area:'Sự nghiệp',due:'2027-06-01',steps:[{id:'s1',title:'Build',done:true},{id:'s2',title:'Launch',done:false}]},
      {id:'g2',title:'Run 5km',area:'Sức khỏe thể chất',steps:[{id:'s3',title:'3km',done:true}]}
    ],
    tasks:[
      {id:'t1',title:'Linked task',date:'2027-01-01',goalId:'g1',done:false},
      {id:'t2',title:'Standalone task',date:'2027-01-02',goalId:'',done:false}
    ],
    habits:[
      {id:'h1',title:'Breathe 5m',dates:{'2027-01-01':true,'2027-01-02':true,'2027-01-03':true}}
    ],
    moods:{'2027-01-01':'Bình yên'}
  };
  const sampleFlow={log:[{id:'l1',day:'2027-01-01',seconds:1200}]};
  const sampleTree=mapCtx.buildBreatheMapTree(samplePlanner,sampleFlow,{
    lifeAreas:['Sự nghiệp','Tài chính','Sức khỏe thể chất','Mối quan hệ','Phát triển bản thân','Sức khỏe tinh thần'],
    areaColors:['#88b89c','#dec090','#f1a6a2','#92c9c7','#829bd3','#c0aedc'],
    areaFor:g=>g.area||'Sự nghiệp',
    completedGoal:g=>g.steps.length>0&&g.steps.every(s=>s.done),
    weekKeys:()=>['2027-01-01','2027-01-02','2027-01-03'],
    habitStreak:()=>3,
    habitStage:c=>c>=3?'bud':'seed',
    stageLabels:{seed:'Hạt giống',sprout:'Mầm non',bud:'Nụ hoa',bloom:'Nở rộ'},
    localDay:()=> '2027-01-01'
  });
  assert.equal(sampleTree.isEmpty,false);
  assert.equal(sampleTree.title,'Hoàng · 2027');
  assert.equal(sampleTree.rollup.goalsCount,2);
  assert.equal(sampleTree.rollup.completedGoals,1);
  assert.equal(sampleTree.rollup.tasksTotal,2);
  assert.equal(sampleTree.rollup.maxStreak,3);
  assert.equal(sampleTree.children.length,4); // career, health, unlinked tasks, habits
  const career=sampleTree.children.find(a=>a.id==='area-0');
  assert.equal(career.children.length,1);
  assert.equal(career.children[0].children.length,3); // 2 steps + 1 linked task
  assert.equal(career.children[0].progress.done,1);
  assert.equal(career.children[0].progress.total,2);
  const unlinked=sampleTree.children.find(a=>a.id==='area-unlinked');
  assert.equal(unlinked.children.length,1);
  assert.equal(unlinked.children[0].title,'Standalone task');
  const habitsArea=sampleTree.children.find(a=>a.id==='area-habits');
  assert.equal(habitsArea.children.length,1);
  assert.equal(habitsArea.children[0].streak,3);
  assert.equal(habitsArea.children[0].weekCount,3);

  console.log('PASS · health, config, multi-origin, HSTS/Secure cookie, 409 conflict payload, export, reset/change password, logout-all, revoke/delete, VACUUM backup, 3-way mergeWorkspace, cross-week/cross-year habitStreak, SEO/PWA MIME types, map assets/CSP/tree mapper');
}finally{
  app.close();
  await rm(dir,{recursive:true,force:true});
}
