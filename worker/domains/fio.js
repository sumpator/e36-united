import {json} from '../http/responses.js';
import {readJsonObject} from '../http/request.js';

const day = date => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Prague'}).format(date);
const ibanOf = value => String(value||'').replace(/\s/g,'').toUpperCase();
const validAccount = e => e?.is_current===1 && e.payment_test_mode===0 && e.currency==='CZK' && /^CZ\d{2}2010\d{16}$/.test(ibanOf(e.payment_iban));
const configured = env => /^[a-zA-Z0-9_-]{20,128}$/.test(env.FIO_READ_TOKEN||'');
const issue = message => {throw Object.assign(new Error(message),{fio:true})};
const accountQuery = `SELECT e.id,e.year,e.payment_iban,e.currency,e.is_current,e.payment_test_mode,
  c.mode,c.iban,c.version,c.last_error,c.last_ok,c.checked_at,c.authorized_by FROM events e LEFT JOIN fio_control c ON c.event_id=e.id`;

export function readMovements(statement,iban){
  const info=statement?.info;
  if(ibanOf(info?.iban)!==iban || String(info?.bankId)!=='2010' || info.currency!=='CZK') issue('Účet ve výpisu nesouhlasí s účtem ročníku.');
  const rows=statement.transactionList?.transaction;
  if(rows===null)return [];
  if(!Array.isArray(rows))issue('Neúplný výpis Fio.');
  const movements=new Map();
  for(const row of rows){
    const value=n=>row['column'+n]?.value;
    const movement=String(value(22)), currency=value(14), vs=String(value(5)??'');
    const amount=Number(value(1)),minor=Math.round(amount*100);
    const raw=value(0), date=new Date(raw);
    const booked=typeof raw==='string' && /^\d{4}-\d{2}-\d{2}/.test(raw)?raw.slice(0,10):raw!=null&&Number.isFinite(+date)?day(date):'';
    if(!/^\d{1,15}$/.test(movement)||!booked||!Number.isSafeInteger(minor)||value(1)==null||Math.abs(minor-amount*100)>0.00001||!/^[A-Z]{3}$/.test(currency))issue('Nerozpoznaný formát pohybu Fio.');
    if(!/^\d{4}-\d{2}-\d{2}$/.test(booked)||!Number.isFinite(Date.parse(booked))||new Date(booked).toISOString().slice(0,10)!==booked)issue('Neplatné datum pohybu Fio.');
    const item={movement,booked,currency,minor,vs:/^\d{1,10}$/.test(vs)?vs:null};
    if(movements.has(movement)&&JSON.stringify(movements.get(movement))!==JSON.stringify(item))issue('Rozporné údaje o pohybu Fio.');
    movements.set(movement,item);
  }
  return [...movements.values()].filter(item=>item.minor>0);
}

// Recheck balance, active mandate, account, manual entries and pending changes atomically at INSERT time.
const eligible=`r.status='approved' AND r.amount_due_czk>r.amount_paid_czk
  AND e.payment_test_mode=0 AND e.is_current=1 AND e.currency='CZK'
  AND upper(replace(e.payment_iban,' ',''))=f.iban AND f.currency='CZK'
  AND f.amount_minor=(r.amount_due_czk-r.amount_paid_czk)*100 AND f.amount_minor%100=0
  AND f.vs=r.payment_vs AND length(f.vs)=10 AND substr(f.vs,1,4)=CAST(e.year AS TEXT)
  AND date(r.created_at)<=f.booked
  AND NOT EXISTS(SELECT 1 FROM reservation_requests q WHERE q.reservation_id=r.id AND q.status='pending')
  AND r.amount_paid_czk=COALESCE((SELECT SUM(p.amount_czk) FROM event_payments p WHERE p.reservation_id=r.id),0)
  AND NOT EXISTS(SELECT 1 FROM event_payments p WHERE p.reservation_id=r.id AND p.method='bank' AND p.id NOT LIKE 'fio:%' AND p.amount_czk=f.amount_minor/100)
  AND NOT EXISTS(SELECT 1 FROM merch_orders o WHERE o.payment_vs=f.vs)`;
function post(env,account,movement,actor,ingestId=null){
  const automatic=ingestId!==null;
  return env.DB.prepare(`INSERT INTO event_payments(id,event_id,reservation_id,amount_czk,method,actor_id,reason)
    SELECT 'fio:'||f.iban||':'||f.movement,e.id,r.id,f.amount_minor/100,'bank',a.id,?||f.movement
    FROM fio_movements f JOIN events e ON e.id=f.event_id JOIN reservations r ON r.event_id=e.id AND r.id=f.candidate
    JOIN fio_control c ON c.event_id=e.id AND c.iban=f.iban
    JOIN members a ON a.id=? AND a.role='admin' AND a.status='active'
    WHERE e.id=? AND f.movement=? AND c.version=? AND f.disposition='suggest' AND (? IS NULL OR f.ingest_id=?)
    AND ${automatic?"c.mode='auto' AND a.id=c.authorized_by":"c.mode IN ('suggest','auto')"} AND ${eligible}`)
    .bind(automatic?'Fio automaticky · povolil správce · pohyb ':'Fio ručně potvrzeno · pohyb ',actor,account.id,movement,account.version,ingestId,ingestId);
}
async function ingest(env,account,m,ambiguous){
  const {DB}=env, {id,iban,year}=account;
  const ingestId=crypto.randomUUID();
  const r=m.vs?await DB.prepare('SELECT id,status,amount_due_czk-amount_paid_czk balance FROM reservations WHERE event_id=? AND payment_vs=?').bind(id,m.vs).first():null;
  const reason=m.currency!=='CZK'?'Jiná měna':m.minor%100?'Platba s haléři':!m.vs?'Chybí VS':
    !r||!m.vs.startsWith(String(year))||m.vs.length!==10?'Neznámý VS':r.status!=='approved'?'Registrace není schválená':
    r.balance<=0?'Již uhrazeno':m.minor>100*r.balance?'Přeplatek':m.minor<100*r.balance?'Částečná úhrada':ambiguous?'Více stejných plateb se stejným VS':'';
  const insert=DB.prepare(`INSERT INTO fio_movements(iban,movement,event_id,booked,amount_minor,currency,vs,candidate,reason,ingest_id)
    SELECT ?,?,?,?,?,?,?,?,?,? FROM fio_control WHERE event_id=? AND version=? AND mode<>'off'
    ON CONFLICT(iban,movement) DO NOTHING`).bind(iban,m.movement,id,m.booked,m.minor,m.currency,m.vs,r?.id??null,reason||'Prověř změny a ruční platby',ingestId,id,account.version);
  const batch=[insert];
  if(!reason){
    batch.push(DB.prepare(`UPDATE fio_movements AS f SET disposition='suggest',reason='VS a zbývající částka souhlasí'
      WHERE f.ingest_id=? AND f.iban=? AND f.movement=? AND f.event_id=? AND f.disposition='review'
      AND EXISTS(SELECT 1 FROM reservations r JOIN events e ON e.id=r.event_id WHERE r.id=f.candidate AND e.id=f.event_id AND ${eligible})`).bind(ingestId,iban,m.movement,id));
    if(account.mode==='auto')batch.push(post(env,account,m.movement,account.authorized_by,ingestId));
  }
  await DB.batch(batch);
}

export async function syncFio(env,now=new Date(),fetcher=fetch,eventId=null){
  if(!configured(env))return;
  const account=await env.DB.prepare(accountQuery+` JOIN members a ON a.id=c.authorized_by AND a.role='admin' AND a.status='active'
    WHERE e.is_current=1 AND c.mode IN ('suggest','auto')`).first();
  if(!validAccount(account)||account.iban!==ibanOf(account.payment_iban)||eventId&&eventId!==account.id)return;
  const lock=await env.DB.prepare(`INSERT INTO fio_fetch_lock(id,attempted_at) VALUES(1,?)
      ON CONFLICT(id) DO UPDATE SET attempted_at=excluded.attempted_at WHERE attempted_at<=excluded.attempted_at-60000`).bind(+now).run();
  if(!lock.meta.changes)return 'busy';
  let error=null;
  try{
    const today=day(now),since=account.last_ok?Date.parse(account.last_ok):+now;
    if(+now-since>88*86400000)issue('Výpadek přesáhl 88 dní. Před obnovením zkontroluj výpis ručně.');
    const from=day(new Date(since-2*86400000));
    const url='https://fioapi.fio.cz/v1/rest/periods/'+env.FIO_READ_TOKEN+'/'+from+'/'+today+'/transactions.json';
    const response=await fetcher(url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(12000)});
    if(!response.ok)issue('Fio nevrátilo výpis (HTTP '+response.status+').');
    const rows=readMovements((await response.json()).accountStatement,account.iban);
    const key=m=>[m.vs,m.currency,m.minor].join('/');
    const counts=new Map();
    for(const m of rows){
      if(m.booked>today)issue('Výpis obsahuje budoucí datum.');
      counts.set(key(m),(counts.get(key(m))||0)+1);
    }
    // A period overlaps earlier imports. Skip them in a single indexed lookup,
    // including duplicates across editions, before querying any reservation.
    const known=await env.DB.prepare('SELECT movement FROM fio_movements WHERE iban=? AND movement IN (SELECT value FROM json_each(?))')
      .bind(account.iban,JSON.stringify(rows.map(m=>m.movement))).all();
    const seen=new Set(known.results.map(m=>m.movement));
    const pending=rows.filter(m=>!seen.has(m.movement));
    // Keep an unfinished window open for the next cron invocation.
    for(const m of pending.slice(0,20))await ingest(env,account,m,counts.get(key(m))>1);
    if(pending.length>20)issue('Část pohybů čeká na další kontrolu. Import bude pokračovat automaticky.');
  }catch(e){error=e.fio?e.message:'Načtení se nezdařilo. Další kontrola naváže na poslední úspěšný výpis.'}
  await env.DB.prepare('UPDATE fio_control SET checked_at=?,last_error=?,last_ok=COALESCE(?,last_ok) WHERE event_id=? AND version=?')
    .bind(now.toISOString(),error,error?null:now.toISOString(),account.id,account.version).run();
  return error?'error':'ok';
}

export async function routeFio({env,request,url,auth,origin}){
  const reply=(payload,status=200)=>json(payload,status,origin);
  const fail=(message,status=409)=>reply({ok:false,message},status);
  const eventId=url.searchParams.get('eventId');
  if(!eventId)return fail('Vyber ročník.',400);
  const account=await env.DB.prepare(accountQuery+' WHERE e.id=?').bind(eventId).first();
  if(!account)return fail('Ročník nebyl nalezen.',404);
  const ready=configured(env)&&validAccount(account);
  // last_ok is the import cursor. checked_at belongs to the current mandate:
  // a resumed preview must succeed before automatic posting can be enabled.
  const autoReady=Boolean(ready&&account.mode==='suggest'&&account.iban===ibanOf(account.payment_iban)&&
    account.last_ok&&account.checked_at===account.last_ok&&!account.last_error);
  if(request.method==='GET'){
    const page=Math.max(1,Math.min(10000,parseInt(url.searchParams.get('page'),10)||1));
    const only=url.searchParams.get('open')==='1'?" AND disposition IN ('review','suggest')":'';
    const {results}=await env.DB.prepare(`SELECT movement,booked,amount_minor,currency,vs,candidate,disposition,reason,decided_at
      FROM fio_movements WHERE event_id=? AND iban=?${only} ORDER BY booked DESC,movement DESC LIMIT 26 OFFSET ?`)
      .bind(eventId,account.iban||'',(page-1)*25).all();
    const counts=await env.DB.prepare(`SELECT COUNT(*) total, COALESCE(SUM(disposition='review'),0) review,COALESCE(SUM(disposition='suggest'),0) suggestions,
      COALESCE(SUM(disposition IN ('confirmed','auto')),0) posted FROM fio_movements WHERE event_id=? AND iban=?`).bind(eventId,account.iban||'').first();
    return reply({ready,autoReady,mode:account.mode||'off',version:account.version||'',lastOk:account.last_ok,error:account.last_error,
      status:!configured(env)?'Chybí přístup ke čtení účtu Fio.':!validAccount(account)?'Vyber aktuální ročník s ostrým účtem Fio v CZK.':
      account.iban&&account.iban!==ibanOf(account.payment_iban)?'Účet se změnil. Vypni párování a nastav je znovu.':'',
      rows:results.slice(0,25),more:results.length>25,counts});
  }
  if(request.method!=='POST')return fail('Nepodporovaná metoda.',405);
  const {body,response}=await readJsonObject(request,origin);if(response)return response;
  if(body.version!==(account.version||''))return fail('Nastavení se změnilo. Obnov přehled.');
  if(body.action==='mode'&&['off','suggest','auto'].includes(body.mode)){
    if(body.mode===account.mode)return fail('Režim se nezměnil.');
    if(body.mode!=='off'&&!ready)return fail('Nejprve připoj účet Fio.');
    if(body.mode==='auto'&&!autoReady)return fail('Nejdřív ověř návrhy v úspěšně načteném výpisu.');
    const version=crypto.randomUUID(),iban=body.mode==='off'?account.iban||'':ibanOf(account.payment_iban);
    const result=await env.DB.batch([
      env.DB.prepare(`INSERT INTO fio_control(event_id,iban,mode,authorized_by,version) VALUES(?,?,?,?,?)
        ON CONFLICT(event_id) DO UPDATE SET iban=excluded.iban,mode=excluded.mode,authorized_by=excluded.authorized_by,
        version=excluded.version,checked_at=NULL,last_error=NULL,
        last_ok=CASE WHEN fio_control.iban=excluded.iban THEN fio_control.last_ok END
        WHERE fio_control.version=? AND (excluded.mode<>'auto' OR
          (fio_control.mode='suggest' AND fio_control.iban=excluded.iban AND fio_control.last_error IS NULL
           AND fio_control.checked_at=fio_control.last_ok AND fio_control.last_ok=?))`).bind(eventId,iban,body.mode,auth.uid,version,body.version,account.last_ok),
      env.DB.prepare('INSERT INTO fio_audit(version,event_id,actor,mode) SELECT version,event_id,authorized_by,mode FROM fio_control WHERE version=?').bind(version)
    ]);
    if(!result[0].meta.changes)return fail('Nastavení se mezitím změnilo.');
  }else if(body.action==='sync'&&ready&&account.mode&&account.mode!=='off'){
    const status=await syncFio(env,new Date(),fetch,eventId);
    if(status==='busy')return fail('Kontrola již proběhla před méně než minutou.');
    if(!status)return fail('Ověř účet a oprávnění správce.');
  }else if(['ignore','confirm'].includes(body.action)&&/^\d{1,15}$/.test(body.movement)){
    const stmt=body.action==='ignore'?env.DB.prepare(`UPDATE fio_movements SET disposition='ignored',decided_at=CURRENT_TIMESTAMP,decision_by=?
      WHERE iban=? AND movement=? AND event_id=? AND disposition IN ('suggest','review')`).bind(auth.uid,account.iban,body.movement,eventId):
      post(env,account,body.movement,auth.uid);
    if(!(await stmt.run()).meta.changes)return fail('Stav se změnil nebo již nesouhlasí částka. Zkontroluj registraci.');
  }else return fail('Neplatná operace.',400);
  return reply({ok:true});
}
