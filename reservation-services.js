export const organizer={name:'United Classic Cars, z.s.',ico:'30216761',phones:['+420 605 561 912','+420 774 163 000']};
export const contactMarkup=()=>`<p>${organizer.name} · IČO ${organizer.ico}<br>${organizer.phones.map(p=>`<a href="tel:${p.replaceAll(' ','')}">${p}</a>`).join(' · ')}</p>`;
export function campCharge(people,nights){
  const copy='Stan pro 2 osoby stojí 420 Kč za noc včetně místních poplatků. Platí se na místě po příjezdu.';
  return people===2 ? copy+' Na místě v kempu: '+(420*nights)+' Kč.' : copy+' Cenu pro jiný počet osob potvrdí kemp.';
}
export const mealLabels={breakfast:'Snídaně',lunch:'Oběd',dinner:'Večeře'};
export async function openMealDialog(api,path,onSaved){
  const dialog=document.createElement('dialog');
  const heading=document.createElement('h2'),form=document.createElement('form'),summary=document.createElement('p'),status=document.createElement('p');
  dialog.className='reservation-meal-dialog';dialog.setAttribute('aria-label','Stravování');heading.textContent='Stravování';status.setAttribute('role','status');
  const controls=document.createElement('div'),save=document.createElement('button'),cancel=document.createElement('button');
  save.textContent='Uložit stravování';save.disabled=true;cancel.type='button';cancel.textContent='Zavřít';cancel.onclick=()=>dialog.close();
  form.append(controls,summary,save,cancel,status);dialog.append(heading,form);document.body.append(dialog);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
  try{
    const data=await api(path);
    if(!dialog.open)return;
    if(data.dayVisit)controls.append('Pro jednodenní návštěvu vyber jídla v jednom dni.');
    const inputs=data.menu.map(slot=>{
      const label=document.createElement('label'),input=document.createElement('input');
      input.type='number';input.min=0;input.max=data.crew;input.required=true;
      input.value=data.items.find(i=>i.kind===slot.kind&&i.day===slot.day)?.quantity||0;
      label.textContent=slot.day+' · '+mealLabels[slot.kind]+' · '+slot.price+' Kč ';
      label.append(input);controls.append(label,document.createElement('br'));return {slot,input};
    });
    const locked=data.items.filter(i=>!data.menu.some(s=>s.kind===i.kind&&s.day===i.day));
    for(const i of locked){const p=document.createElement('p');p.textContent=i.day+' · '+mealLabels[i.kind]+' · '+i.quantity+' × '+i.price+' Kč (uzavřeno)';controls.append(p)}
    const total=()=>inputs.reduce((s,{slot,input})=>s+slot.price*Number(input.value),locked.reduce((s,i)=>s+i.price*i.quantity,0));
    const refresh=()=>{const due=data.amountDue-data.mealTotal+total();summary.textContent='Strava '+total()+' Kč · Celkem '+due+' Kč · Zbývá '+Math.max(0,due-data.paid)+' Kč';};
    controls.oninput=refresh;refresh();save.disabled=!inputs.length;
    if(!inputs.length)status.textContent='Pro tento termín není otevřená nabídka jídel.';
    form.onsubmit=async e=>{e.preventDefault();if(save.disabled)return;save.disabled=true;
      try{await api(path,{method:'PUT',body:{revision:data.revision,total:total(),items:inputs.map(({slot,input})=>({...slot,quantity:Number(input.value)}))}});dialog.close();await onSaved();}
      catch(error){status.textContent=error.message;save.disabled=false;}
    };
  }catch(error){status.textContent=error.message}
}

export async function openMenuSettings(api,eventId){
  const path='/api/admin/events/'+encodeURIComponent(eventId);
  const dialog=document.createElement('dialog'),title=document.createElement('h2'),content=document.createElement('div'),status=document.createElement('p'),close=document.createElement('button');
  dialog.className='reservation-meal-dialog';dialog.setAttribute('aria-label','Nabídka stravování');title.textContent='Nabídka stravování';close.textContent='Zavřít';close.onclick=()=>dialog.close();status.setAttribute('role','status');
  dialog.append(title,content,status,close);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
  try{
    const [{menu},{rows}]=await Promise.all([api(path+'/menu'),api(path+'/kitchen')]);
    for(const slot of menu){
      const form=document.createElement('form'),legend=document.createElement('strong');
      legend.textContent=slot.day+' · '+mealLabels[slot.kind];form.append(legend);
      function field(label,type){
        const el=document.createElement('label'),input=document.createElement('input');el.textContent=label;input.type=type;el.append(input);form.append(el);return input;
      }
      const active=field(' Nabízet ','checkbox'),price=field(' Kč / porce ','number'),cutoff=field(' Uzávěrka (místní čas tohoto zařízení) ','datetime-local');
      active.checked=!!slot.available;price.min=0;price.max=10000;price.required=true;price.value=slot.price_czk;
      if(slot.closes_at){const d=new Date(slot.closes_at);cutoff.value=new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}
      const save=document.createElement('button');save.textContent='Uložit';form.append(save);content.append(form);
      form.onsubmit=async e=>{
        e.preventDefault();save.disabled=true;
        const body={day:slot.day,kind:slot.kind,price:Number(price.value),available:active.checked,closesAt:cutoff.value?new Date(cutoff.value).toISOString():null,previous:{...slot}};
        try{await api(path+'/menu',{method:'PUT',body});Object.assign(slot,{price_czk:body.price,available:Number(body.available),closes_at:body.closesAt});status.textContent='Nabídka uložena.'}
        catch(error){status.textContent=error.message}finally{save.disabled=false}
      };
    }
    const heading=document.createElement('h3');heading.textContent='Porce pro kuchyň';content.append(heading);
    if(!rows.length)content.append('Žádné objednané porce.');
    for(const row of rows){
      const p=document.createElement('p');p.append(row.day+' · '+mealLabels[row.kind]+' × '+row.quantity+' ');
      for(const id of row.reservations.split(',')){const link=document.createElement('a');link.textContent=id;link.href='admin.html?section=reservations&event='+encodeURIComponent(eventId)+'&reservation='+encodeURIComponent(id);p.append(link,' ')}
      content.append(p);
    }
  }catch(error){status.textContent=error.message}
}
