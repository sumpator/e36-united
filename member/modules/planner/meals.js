import {mealLabels} from '../../../reservation-services.js?v=20261203-services1';

const icons={
  breakfast:'<path d="M3 9h14v5a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6zM17 10h1a3 3 0 0 1 0 6h-1M7 3v2m4-2v2m4-2v2"/>',
  half:'<path d="M2 17h20M4 17a8 8 0 0 1 16 0M3 20h18M10 6h4m-2 0v3M5 4v4M3 6h4"/>',
  full:'<circle cx="12" cy="12" r="6"/><path d="M2 3v6a1.5 1.5 0 0 0 3 0V3m-1.5 8v10m18-18c-2 1-2.5 4-2.5 8h2.5m0-8v18"/>',
  custom:'<path d="M3 7h3m4 0h11M3 17h11m4 0h3"/><circle cx="8" cy="7" r="2"/><circle cx="16" cy="17" r="2"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
};
const icon=name=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const money=amount=>amount.toLocaleString('cs-CZ')+' Kč';
const key=item=>item.day+'/'+item.kind;
const dayName=day=>new Date(day+'T12:00:00Z').toLocaleDateString('cs-CZ',{weekday:'long',day:'numeric',month:'numeric',timeZone:'UTC'});
const portions=(n)=>n===1?'1 osoba':n+' '+(n<5?'osoby':'osob');
const plans=[
  {id:'breakfast',title:'Snídaně',kinds:['breakfast']},
  {id:'half',title:'Polopenze',kinds:['breakfast','dinner']},
  {id:'full',title:'Plná penze',kinds:['breakfast','lunch','dinner']}
];

// Average over dates with ordered meals. The crew may share only some portions.
export function mealDailyRate(items,crew){
  const meals=items.filter(i=>i.quantity>0);
  const days=new Set(meals.map(i=>i.day)).size;
  if(!days||!Number.isInteger(crew)||crew<1)return '';
  const total=meals.reduce((sum,i)=>sum+i.price*i.quantity,0),denominator=days*crew;
  const price=(total/denominator).toLocaleString('cs-CZ',{maximumFractionDigits:2});
  return 'Průměr '+price+' Kč / osoba / den';
}
export function mealLabel(r){
  if(r.eventId!=='united-2027'||r.status!=='approved'||r.changePending||r.cancellationPending||r.request?.status==='pending')return '';
  return (r.mealItems?.length||r.mealTotalCzk?'Upravit':'Přidat')+' stravování';
}

export async function openMealDialog(api,path,onSaved){
  const dialog=document.createElement('dialog');
  dialog.className='meal-picker';
  dialog.setAttribute('aria-labelledby','meal-title');
  dialog.innerHTML=`<header><div><h2 id="meal-title">Stravování</h2><p data-meal-crew></p></div>
    <button aria-label="Zavřít" type="button" data-meal-close>${icon('close')}</button></header>
    <form><div data-meal-options></div><footer><p role="status">Načítám nabídku…</p>
    <div data-meal-summary aria-live="polite" aria-atomic="true"></div>
    <button type="submit" disabled>Uložit stravování</button></footer></form>`;
  document.body.append(dialog);
  const close=dialog.querySelector('[data-meal-close]'),form=dialog.querySelector('form');
  const status=form.querySelector('[role=status]'),save=form.querySelector('[type=submit]');
  const options=form.querySelector('[data-meal-options]'),summary=form.querySelector('[data-meal-summary]');
  close.onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  dialog.showModal();
  let data;
  try{data=await api(path)}
  catch(error){status.textContent=error.message||'Nabídku se nepodařilo načíst.';return}
  if(!dialog.open)return;
  status.textContent='';
  const {menu,items,crew,dayVisit}=data;
  const booked=new Map(items.map(item=>[key(item),item.quantity]));
  const locked=items.filter(item=>!menu.some(slot=>key(slot)===key(item)));
  const fixed=locked.reduce((sum,item)=>sum+item.price*item.quantity,0);
  const days=[...new Set(menu.map(slot=>slot.day))];
  let day=items[0]?.day||days[0],saving=false;
  const order=menu.map(slot=>({...slot,quantity:booked.get(key(slot))||0}));
  const total=()=>order.reduce((sum,item)=>sum+item.price*item.quantity,fixed);
  const visible=()=>order.filter(item=>!dayVisit||day===item.day);
  dialog.querySelector('[data-meal-crew]').textContent='Celá posádka · '+portions(crew);
  if(dayVisit&&days.length>1&&!locked.length){
    const select=document.createElement('select');
    select.setAttribute('aria-label','Den návštěvy');
    for(const date of days)select.add(new Option(dayName(date),date,false,day===date));
    select.onchange=()=>{
      day=select.value;
      for(const item of order)item.quantity=0;
      render();
    };
    form.prepend(select);
  }

  function render(){
    const slots=visible();
    const available=plans.filter(plan=>plan.kinds.every(kind=>slots.some(slot=>slot.kind===kind)));
    const chosen=available.find(plan=>slots.every(i=>i.quantity===(plan.kinds.includes(i.kind)?crew:0)));
    const expanded=slots.length&&(!available.length||(!chosen&&slots.some(i=>i.quantity)));
    const packageCards=available.map(({id,title,kinds})=>{
      const meals=slots.filter(i=>kinds.includes(i.kind));
      const price=fixed+crew*meals.reduce((sum,i)=>sum+i.price,0);
      const rate=mealDailyRate([...locked,...meals.map(i=>({...i,quantity:crew}))],crew);
      const contents=kinds.map(kind=>{
        const days=meals.filter(i=>i.kind===kind).map(i=>new Date(i.day+'T12:00:00Z').toLocaleDateString('cs-CZ',{weekday:'short',timeZone:'UTC'}));
        return mealLabels[kind].toLowerCase()+(days.length>1?' ('+days.join(' + ')+')':'');
      }).join(' · ');
      return `<button type="button" data-plan="${id}" aria-pressed="${chosen?.id===id}">
        <i>${icon(id)}</i><b>${title}</b><small>${contents}</small><strong>${money(price)}</strong><small class="meal-rate">${rate}</small></button>`;
    }).join('');
    const dates=[...new Set(slots.map(i=>i.day))];
    const fields=dates.map(date=>`<fieldset><legend>${dayName(date)}</legend>
      ${slots.map((item,index)=>{
        if(item.day!==date)return '';
        const name=mealLabels[item.kind],id='meal-'+index;
        return `<div class="meal-line"><label for="${id}">${name}<small>${money(item.price)} / porce</small></label>
          <div class="meal-stepper"><button type="button" data-step="-1" aria-label="Ubrat porci · ${name}">−</button>
          <input type="number" inputmode="numeric" id="${id}" min="0" max="${crew}" required value="${item.quantity}">
          <button type="button" data-step="1" aria-label="Přidat porci · ${name}">+</button></div></div>`;
      }).join('')}</fieldset>`).join('');
    options.innerHTML=`${locked.length?`<div class="meal-fixed"><b>Uzavřené porce v ceně</b>
      ${locked.map(i=>`<p>${dayName(i.day)} · ${mealLabels[i.kind]} · ${i.quantity} × ${money(i.price)}</p>`).join('')}</div>`:''}
      ${available.length?`<div class="meal-plans">${packageCards}</div>`:''}
      ${slots.length?`<details ${expanded?'open':''}><summary>${icon('custom')}Vlastní výběr</summary>${fields}</details>
        <button type="button" data-clear-meals>${locked.length?'Odebrat otevřené porce':'Bez stravování'}</button>`:''}`;
    status.textContent='';
    if(!slots.length)status.textContent='Pro tento termín není otevřená nabídka jídel.';
    const inputs=[...options.querySelectorAll('input')];
    const cards=[...options.querySelectorAll('[data-plan]')];
    const details=options.querySelector('details'),clear=options.querySelector('[data-clear-meals]');
    function refresh(){
      const valid=inputs.every(input=>input.validity.valid);
      const changed=order.some(item=>item.quantity!==(booked.get(key(item))||0));
      save.disabled=saving||!valid||!changed||!slots.length;
      save.hidden=!slots.length;
      if(clear)clear.hidden=!slots.some(item=>item.quantity);
      for(const card of cards){
        const {kinds}=plans.find(plan=>plan.id===card.dataset.plan);
        card.setAttribute('aria-pressed',String(valid&&slots.every(i=>i.quantity===(kinds.includes(i.kind)?crew:0))));
      }
      inputs.forEach((input,index)=>{
        input.previousElementSibling.disabled=slots[index].quantity<=0;
        input.nextElementSibling.disabled=slots[index].quantity>=crew;
      });
      if(!valid){summary.textContent='Zadej 0 až '+crew+' porcí.';return}
      const meals=total(),due=data.amountDue-data.mealTotal+meals,balance=due-data.paid;
      const rate=mealDailyRate([...locked,...order],crew);
      summary.innerHTML=`<span>Strava <b>${money(meals)}</b></span><span>Celkem <b>${money(due)}</b></span>
        <span>${balance<0?'Přeplatek':'Zbývá'} <b>${money(Math.abs(balance))}</b></span>${rate?`<small class="meal-rate">${rate}</small>`:''}`;
    }
    function choose(kinds){
      inputs.forEach((input,index)=>{
        const slot=slots[index];
        slot.quantity=kinds.includes(slot.kind)?crew:0;
        input.value=slot.quantity;
      });
      details.open=false;
      refresh();
    }
    for(const card of cards)card.onclick=()=>choose(plans.find(plan=>plan.id===card.dataset.plan).kinds);
    if(clear)clear.onclick=()=>{choose([]);(cards[0]||details.querySelector('summary')).focus()};
    inputs.forEach((input,index)=>{
      input.oninput=()=>{slots[index].quantity=input.validity.valid?input.valueAsNumber:0;refresh()};
      for(const button of input.parentElement.querySelectorAll('button')){
        button.onclick=()=>{
          input.value=Math.max(0,Math.min(crew,slots[index].quantity+Number(button.dataset.step)));
          input.oninput();
        };
      }
    });
    refresh();
  }
  render();
  dialog.oncancel=event=>{if(saving)event.preventDefault()};
  form.onsubmit=async event=>{
    event.preventDefault();
    if(save.disabled||saving)return;
    saving=true;save.disabled=true;close.disabled=true;options.inert=true;
    const select=form.querySelector('select');if(select)select.disabled=true;
    status.textContent='Ukládám…';
    try{
      await api(path,{method:'PUT',body:{revision:data.revision,total:total(),items:order}});
    }catch(error){
      saving=false;save.disabled=false;close.disabled=false;options.inert=false;
      if(select)select.disabled=false;
      status.textContent=error.message||'Stravování se nepodařilo uložit.';
      return;
    }
    dialog.close();
    await onSaved();
  };
}
