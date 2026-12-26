import {esc,addressFields,readAddress,linesMarkup,orderMarkup,bindOrder} from './order-view.js?v=20261226-shop1';
import {money} from './catalog.js?v=20260924-merch2';

const explain=error=>({api_network_error:'Spojení se přerušilo.',api_auth_required:'Přihlas se prosím znovu.'})[error?.message]||error?.message||'Odpověď obchodu se nepodařilo načíst.';
const documents={terms:'Obchodní podmínky',shipping:'Doprava a platba',returns:'Reklamace a odstoupení',privacy:'Osobní údaje'};
export function documentLinks(values){
 return Object.entries(documents).filter(([id])=>values?.[id]).map(([id,title])=>
  `<details><summary>${title}</summary><pre class="merch-document">${esc(values[id])}</pre></details>`).join('');
}
export function cartLogin(mode='login'){
 return 'member.html?intent=return&mode='+mode+'&returnTo='+encodeURIComponent('/merch.html?cart=1#drop');
}
export function createCheckout({basket,getCart,clearCart,getIdentity,request,onCart,getSettings}){
 let quote=null,pending=null,generation=0,busy=false;
 const contact=basket.querySelector('[data-checkout]'),review=basket.querySelector('[data-order-review]');
 const error=basket.querySelector('[data-cart-error]');
 const status=message=>{error.textContent=message};
 const steps=basket.querySelector('[data-shop-steps]');
 function reset(){
  generation++;quote=null;pending=null;busy=false;
  contact.replaceChildren();review.replaceChildren();contact.hidden=true;review.hidden=true;
  steps.hidden=false;
  for(const item of steps.children){
   if(item.dataset.step==='cart')item.setAttribute('aria-current','step');
   else item.removeAttribute('aria-current');
  }
  status('');
 }
 function stage(target){
  basket.querySelectorAll(':scope > [data-cart-body],:scope > .shop-cart-total,:scope > [data-checkout-open],:scope > [data-cart-close]').forEach(n=>n.hidden=true);
  contact.hidden=target!=='contact';review.hidden=target==='contact';
  steps.hidden=target==='order';
  for(const item of steps.children){
   if(item.dataset.step===target)item.setAttribute('aria-current','step');
   else item.removeAttribute('aria-current');
  }
  status('');basket.scrollTop=0;
 }
 function showOrder(order,recovered=false){
  stage('order');contact.replaceChildren();quote=null;
  review.innerHTML=`<p class="shop-notice">${recovered?'Našli jsme tvoji předchozí objednávku. Nový výběr zůstal v košíku.':'Objednávka je uložená.'}</p>
   <a class="shop-button" href="member.html?section=merch&amp;order=${encodeURIComponent(order.id)}">Moje objednávka</a>`+orderMarkup(order);
  bindOrder(review,order,{request,onChange:updated=>showOrder(updated,recovered)});
 }
 async function open(){
  if(!getIdentity()){
   error.innerHTML=`Přihlas se pro dokončení objednávky. <a href="${cartLogin()}">Přihlásit se</a> · <a href="${cartLogin('register')}">Vytvořit účet</a>`;
   error.scrollIntoView({block:'nearest'});return;
  }
  const current=++generation;stage('contact');contact.textContent='Načítám údaje…';
  try{
   const result=await request('/api/merch/address');if(current!==generation)return;
   const user=getIdentity(),a=result.address||{name:user.displayName,email:user.email};
   const settings=getSettings();
   contact.innerHTML=`<form data-server-checkout><label>Předání<select name="shipping"><option value="pickup">Osobní převzetí · zdarma</option><option value="address">Doručení po ČR · ${money(settings.shippingMinor)}</option></select></label>
    <small data-delivery></small>${addressFields(a)}
    <label class="shop-consent"><input type="checkbox" name="saveAddress">Uložit výchozí adresu</label>
    <button class="shop-button shop-primary">Zkontrolovat objednávku</button>
    <button class="shop-button" type="button" data-return-cart>← Košík</button></form>`;
   const form=contact.querySelector('form'),fields=form.elements;
   const postal=()=>{
    const required=fields.shipping.value==='address';
    for(const k of ['street','city','postalCode','phone']){
     fields[k].required=required;fields[k].disabled=!required;fields[k].closest('label').hidden=!required;
    }
    form.querySelector('input[readonly]').closest('label').hidden=!required;
    fields.saveAddress.closest('label').hidden=!required;
    form.querySelector('[data-delivery]').textContent=required?settings.deliveryInformation||'':settings.pickupInstructions||'';
   };
   postal();fields.shipping.onchange=postal;
   contact.querySelector('[data-return-cart]').onclick=onCart;
   form.onsubmit=async e=>{
    e.preventDefault();if(busy)return;
    const button=e.submitter||form.querySelector('button');busy=true;button.disabled=true;status('');
    try{
     const input={lines:getCart(),shipping:fields.shipping.value,address:readAddress(form)};
     const saveAddress=fields.saveAddress.checked&&input.shipping==='address';
     const response=await request('/api/merch/quote',{method:'POST',body:input});
     if(current!==generation)return;
     if(!response?.quote?.lines?.length||!response.hash)throw new Error('Zkontroluj prosím objednávku znovu.');
     quote={...response,input,saveAddress};renderReview();
    }catch(error){if(current===generation){status(explain(error));basket.scrollTop=0;}}
    finally{if(current===generation){busy=false;button.disabled=false}}
   };
  }catch(error){
   if(current!==generation)return;
   status(explain(error));
   contact.innerHTML='<button class="shop-button" type="button" data-retry-address>Zkusit znovu</button> <button class="shop-button" type="button" data-return-cart>← Košík</button>';
   contact.querySelector('[data-retry-address]').onclick=open;
   contact.querySelector('[data-return-cart]').onclick=onCart;
  }
 }
 function renderReview(){
  stage('review');const s=quote.quote,a=s.address;
  review.innerHTML=`<h3>Rekapitulace</h3>${linesMarkup(s)}
   <div class="shop-review-contact"><p>${esc(a.name)} · ${esc(a.email)}</p>
   <p>${s.shipping==='address'?esc(`${a.street}, ${a.postalCode} ${a.city} · ${a.phone}`):esc(s.pickupInstructions)}</p>
   ${a.note?`<p>${esc(a.note)}</p>`:''}<p>${esc(s.deliveryInformation)}</p></div>
   <p>Bankovní převod nebo QR platba do ${s.activeHours} hodin.</p>
   <div class="shop-documents">${documentLinks(s.documents)}</div>
   <small>${esc(s.seller.name)} · IČO ${esc(s.seller.ico)} · ${esc(s.seller.email)}</small>
   <label class="shop-consent"><input type="checkbox" data-accept-terms>Souhlasím s obchodními podmínkami ${esc(s.termsVersion)}.</label>
   <button type="button" class="shop-button shop-primary" data-confirm-order>Objednávka zavazující k platbě</button>
   <button type="button" class="shop-button" data-back-contact>Upravit údaje</button><p role="status" data-create-status></p>`;
  const back=review.querySelector('[data-back-contact]'),button=review.querySelector('[data-confirm-order]');
  const check=review.querySelector('[data-accept-terms]'),message=review.querySelector('[data-create-status]');
  back.onclick=()=>stage('contact');
  button.onclick=async()=>{
   if(busy)return;
   if(!check.checked){message.textContent='Potvrď obchodní podmínky.';check.focus();return;}
   const user=getIdentity();if(!user)return;
   const g=generation,submission=quote;
   busy=button.disabled=back.disabled=check.disabled=true;message.textContent='Ověřuji objednávku…';
   const storageKey='e36MerchPending:'+user.uid;
   const remove=()=>{try{sessionStorage.removeItem(storageKey)}catch{}};
   const finish=async(order,same)=>{
    if(!order?.id||!order?.snapshot?.lines?.length||!order.state||!order.payment)throw new Error('Server nepotvrdil výsledek.');
    showOrder(order,!same);
    remove();pending=null;
    if(!same)return;
    clearCart();
    if(submission.saveAddress)try{await request('/api/merch/address',{method:'PUT',body:submission.input.address})}
    catch{if(g===generation)status('Objednávka je uložená. Výchozí adresu se nepodařilo aktualizovat.')}
   };
   try{
    let stored=pending;try{stored=stored||JSON.parse(sessionStorage.getItem(storageKey)||'null')}catch{}
    if(stored?.key){
     const previous=await request('/api/merch/requests/'+encodeURIComponent(stored.key));
     if(g!==generation)return;
     if(!previous||!Object.hasOwn(previous,'order'))throw new Error('Předchozí pokus zatím nelze ověřit.');
     if(previous.order){await finish(previous.order,stored.hash===submission.hash);return}
    }
    // A lost response must reuse the original request key, even after reloading the page.
    pending=stored?.key&&stored.hash===submission.hash?stored:{key:crypto.randomUUID(),hash:submission.hash};
    try{sessionStorage.setItem(storageKey,JSON.stringify(pending))}catch{}
    const result=await request('/api/merch/orders',{method:'POST',body:{...submission.input,requestKey:pending.key,quoteHash:submission.hash,termsAccepted:true,termsVersion:s.termsVersion}});
    if(g!==generation)return;
    await finish(result?.order,true);
   }catch(error){
    if(g===generation)message.textContent=explain(error)+' Košík zůstal uložený. Při dalším pokusu ověříme předchozí objednávku.';
   }finally{if(g===generation)busy=button.disabled=back.disabled=check.disabled=false}
  };
 }
 return {open,reset};
}
