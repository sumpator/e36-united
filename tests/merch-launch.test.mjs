import test from 'node:test';
import assert from 'node:assert/strict';
import {merchRuntime} from './helpers/merch-runtime.mjs';
import {getCatalog,quotation,saveSettings} from '../worker/domains/merch/service.js';
import {publicMerch} from '../worker/domains/merch/index.js';
import {addToCart,priceCart} from '../merch/cart.js';
import {cartLogin} from '../merch/checkout.js';
import {resolveAccountIntent} from '../member/deep-links.js';

test('both account actions lead back to the same cart',()=>{
 for(const mode of ['login','register']){
  const url=new URL(cartLogin(mode),'https://e36united.cz/');
  assert.equal(url.searchParams.get('mode'),mode);
  assert.equal(resolveAccountIntent(url).destination,'https://e36united.cz/merch.html?cart=1#drop');
 }
});
test('public catalogue excludes private settings and paused drafts, existing orders survive pause',async t=>{
 const r=await merchRuntime();t.after(r.close);
 const order=await r.order(),current=await getCatalog(r.env,true);
 const catalog=async()=>{
  const response=await publicMerch(r.env,new URL('https://api.e36united.cz/api/merch/catalog'),'https://e36united.cz');
  assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'no-store');
  const data=await response.json();assert.equal('bank' in data.settings,false);assert.equal('missing' in data,false);return data;
 };
 const live=await catalog();assert.equal(live.ready,true);assert.equal(live.settings.documents.terms,current.settings.documents.terms);
 current.settings.documents.terms='[DOPLNIT]';current.settings.paused=true;current.settings.legalApproved=false;
 const paused=await saveSettings(r.env,'admin',current);
 assert.equal(paused.available,10);assert.equal(paused.settings.documents.terms,'[DOPLNIT]');
 const result=await catalog();assert.equal(result.ready,false);assert.equal(result.settings.documents,undefined);
 assert.equal(result.settings.seller,undefined);assert.equal(result.products.length,6);
 await assert.rejects(quotation(r.env,'member',r.input),/není aktivní/);
 assert.equal(JSON.parse(r.db.prepare('select snapshot from merch_orders where id=?').get(order.id).snapshot).documents.terms,live.settings.documents.terms);
});
test('activation needs real fulfilment instructions, valid discount and a sellable product',async t=>{
 const r=await merchRuntime();t.after(r.close);
 const c=await getCatalog(r.env,true);
 for(const invalid of [{pickupInstructions:''},{discountBasisPoints:10000},{seller:{...c.settings.seller,email:'bad'}}]){
  await assert.rejects(saveSettings(r.env,'admin',{...c,settings:{...c.settings,...invalid}}),/povinná/);
 }
 r.db.exec("UPDATE merch_products SET data=json_set(data,'$.status','draft')");
 assert.equal((await getCatalog(r.env)).ready,false);
 await assert.rejects(saveSettings(r.env,'admin',c),/variantu/);
});
test('keep line limit consistent when restoring or extending a cart',async t=>{
 const r=await merchRuntime();t.after(r.close);
 const data=(await getCatalog(r.env)).products;
 const lines=data.flatMap(p=>p.variants.flatMap(v=>v.sizes.map(size=>({variantId:v.id,size,quantity:1}))));
 const basket=lines.slice(0,30),one=lines[0],extra=lines[30];
 assert.equal(addToCart(basket,data,one.variantId,one.size,1)[0].quantity,2);
 assert.throws(()=>addToCart(basket,data,extra.variantId,extra.size,1),/30/);
 assert.match(priceCart([...basket,extra],data).errors.join(' '),/30/);
});

test('admin launch preflight is read-only and cannot enable a paused shop without transactional mail',async t=>{
 const r=await merchRuntime();t.after(r.close);
 const {routeMerch}=await import('../worker/domains/merch/index.js');
 const c=await getCatalog(r.env,true);
 c.settings.paused=true;
 const paused=await saveSettings(r.env,'admin',c);
 r.db.exec('UPDATE transactional_email_control SET enabled=0');
 const call=(path,body,admin=true)=>{
  const url=new URL('https://api.e36united.cz/api/'+(admin?'admin/':'')+'merch/'+path);
  return routeMerch({env:r.env,url,auth:{uid:admin?'admin':'member'},origin:'https://e36united.cz',
   request:new Request(url,body?{method:'PUT',body:JSON.stringify(body)}:{})},admin);
 };
 assert.equal((await (await call('launch-check')).json()).ready,false);
 assert.equal((await call('launch-check',null,false)).status,404);
 paused.settings.paused=false;
 assert.equal((await call('settings',paused)).status,409);
 assert.equal((await getCatalog(r.env,true)).settings.paused,true);
 assert.equal(r.db.prepare('select count(*) n from merch_orders').get().n,0);
 assert.equal(r.db.prepare('select count(*) n from merch_outbox').get().n,0);
});

test('activation requires verified sender and positive quota, stopping works offline',async t=>{
 const r=await merchRuntime();t.after(r.close);
 const {routeMerch}=await import('../worker/domains/merch/index.js');
 const {env,db}=r,calls=[];
 db.exec("UPDATE transactional_email_control SET enabled=1; UPDATE merch_config SET data=json_set(data,'$.paused',json('true'))");
 env.SMTP2GO_TRANSACTIONAL_API_KEY='fixture-only';
 let verified=false,remaining;
 t.mock.method(globalThis,'fetch',async url=>{
  const path=new URL(url).pathname;
  calls.push(path);
  if(path==='/v3/domain/view')return Response.json({data:{domains:[{domain:{fulldomain:'e36united.cz',dkim_verified:verified,rpath_verified:verified}}]}});
  if(path==='/v3/stats/email_cycle')return Response.json({data:{cycle_remaining:remaining,cycle_used:20,cycle_max:25}});
  throw Error('Unexpected request');
 });
 const call=body=>{
  const url=new URL('https://example.invalid/api/admin/merch/'+(body?'settings':'launch-check'));
  return routeMerch({env,url,origin:'https://e36united.cz',auth:{uid:'admin'},
   request:new Request(url,body?{method:'PUT',body:JSON.stringify(body)}:{})},true);
 };
 const data=await getCatalog(env,true);
 data.settings.paused=false;
 for(const [sender,quota,allowed] of [[false,5,false],[true,undefined,false],[true,0,false],[true,5,true]]){
  verified=sender;remaining=quota;
  const before=db.prepare('select total_changes() n').get().n;
  assert.equal((await (await call()).json()).ready,allowed);
  assert.equal(db.prepare('select total_changes() n').get().n,before);
  assert.equal((await call(data)).status,allowed?200:409);
  assert.equal((await getCatalog(env)).ready,allowed);
 }
 const latest=await getCatalog(env,true),count=calls.length;
 latest.settings.paused=true;verified=false;
 assert.equal((await call(latest)).status,200);
 assert.equal(calls.length,count);
 assert.equal((await getCatalog(env)).ready,false);
 assert.ok(calls.every(path=>['/v3/domain/view','/v3/stats/email_cycle'].includes(path)));
 assert.equal(db.prepare('select count(*) n from merch_orders').get().n,0);
});
