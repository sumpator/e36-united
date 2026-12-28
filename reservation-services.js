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
  const el=(tag,cls='',text='')=>{
    const node=document.createElement(tag);node.className=cls;node.textContent=text;return node;
  };
  const button=(text,cls)=>{
    const node=el('button',cls,text);node.type='button';return node;
  };
  const dialog=el('dialog','reservation-meal-dialog meal-settings');
  dialog.setAttribute('aria-label','Nabídka stravování');
  const head=el('header'),exit=button('×','meal-dismiss'),switcher=el('div','meal-switch');
  exit.setAttribute('aria-label','Zavřít nabídku stravování');
  head.append(el('h2','','Nabídka stravování'),exit);
  const menu=el('section','meal-pane','Načítám nabídku…'),kitchen=el('section','meal-pane','Načítám porce…');
  const foot=el('footer'),status=el('span'),close=button('Zavřít');
  status.setAttribute('role','status');foot.append(status,close);
  switcher.setAttribute('role','group');switcher.setAttribute('aria-label','Stravování');
  const views=[[menu,button('Nabídka')],[kitchen,button('Porce pro kuchyň')]];
  for(const [pane,tab] of views){
    switcher.append(tab);
    tab.onclick=()=>{
      for(const [target,control] of views){
        target.hidden=target!==pane;control.setAttribute('aria-pressed',String(control===tab));
      }
      updateStatus();
    };
  }
  dialog.append(head,switcher,menu,kitchen,foot);
  const dirty=new Set(),saving=new Set();
  function updateStatus(){
    const rows=menu.querySelectorAll('form');
    status.textContent=saving.size?'Ukládám…':dirty.size?'Neuložené změny · '+dirty.size:
      rows.length&&!menu.hidden?'V nabídce · '+menu.querySelectorAll('[data-available=true]').length+' z '+rows.length:'';
  }
  views[0][1].click();
  function canLeave(){
    return !saving.size&&(!dirty.size||confirm('Zahodit neuložené změny ve stravování?'));
  }
  function dismiss(){if(canLeave())dialog.close()}
  kitchen.addEventListener('click',e=>{
    if(e.target.closest('a')&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!canLeave())e.preventDefault();
  });
  exit.onclick=close.onclick=dismiss;
  dialog.oncancel=e=>{e.preventDefault();dismiss()};
  dialog.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation()});
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  document.body.append(dialog);dialog.showModal();

  const order=['breakfast','lunch','dinner'];
  const date=new Intl.DateTimeFormat('cs-CZ',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'});
  function groups(pane,items,render){
    const days=new Map();
    for(const item of [...items].sort((a,b)=>a.day.localeCompare(b.day)||order.indexOf(a.kind)-order.indexOf(b.kind))){
      if(!days.has(item.day)){
        const day=el('section','meal-day'),label=date.format(new Date(item.day+'T00:00:00Z'));
        day.append(el('h3','',label[0].toUpperCase()+label.slice(1)));pane.append(day);days.set(item.day,day);
        if(pane===menu){
          const columns=el('div','meal-columns');columns.setAttribute('aria-hidden','true');
          for(const label of ['Jídlo','Nabízet','Kč / porce','Uzávěrka'])columns.append(el('span','',label));
          day.append(columns);
        }
      }
      days.get(item.day).append(render(item));
    }
  }
  function editor(slot){
    const form=el('form'),name=el('strong','meal-kind',mealLabels[slot.kind]);
    form.setAttribute('aria-label',slot.day+' · '+name.textContent);form.append(name);
    function field(text,type,cls){
      const label=el('label',cls),input=el('input');input.type=type;
      label.append(el('span','',text),input);form.append(label);return input;
    }
    const active=field('Nabízet','checkbox','meal-offer'),price=field('Kč / porce','number','meal-price'),cutoff=field('Uzávěrka','datetime-local','meal-deadline');
    active.checked=!!slot.available;price.min=0;price.max=10000;price.required=true;price.value=slot.price_czk;
    if(slot.closes_at){
      const d=new Date(slot.closes_at);
      cutoff.value=new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
    }
    let initialCutoff=cutoff.value;
    const save=el('button','meal-save','Uložit'),note=el('span','meal-note');
    save.type='submit';note.setAttribute('role','status');form.append(save,note);
    function sync(){
      const changed=active.checked!==!!slot.available||price.valueAsNumber!==slot.price_czk||cutoff.value!==initialCutoff;
      if(changed)dirty.add(form);else dirty.delete(form);
      form.dataset.available=String(active.checked);
      save.disabled=!changed||saving.has(form);
      updateStatus();
    }
    form.oninput=()=>{note.textContent='';sync()};form.onchange=form.oninput;form.dataset.available=String(active.checked);save.disabled=true;
    form.onsubmit=async e=>{
      e.preventDefault();if(!dirty.has(form)||saving.has(form))return;
      // Preserve the original precision and offset when only price or availability changes.
      const closesAt=cutoff.value===initialCutoff?slot.closes_at:cutoff.value?new Date(cutoff.value).toISOString():null;
      const body={day:slot.day,kind:slot.kind,price:price.valueAsNumber,available:active.checked,closesAt,previous:{...slot}};
      saving.add(form);note.textContent='';save.textContent='Ukládám…';
      for(const input of [active,price,cutoff])input.disabled=true;
      sync();
      try{
        await api(path+'/menu',{method:'PUT',body});
        Object.assign(slot,{price_czk:body.price,available:Number(body.available),closes_at:body.closesAt});
        initialCutoff=cutoff.value;note.dataset.error='false';note.textContent='Uloženo';
      }catch(error){note.dataset.error='true';note.textContent=error.message||'Uložení se nezdařilo.'}
      finally{
        saving.delete(form);save.textContent='Uložit';
        for(const input of [active,price,cutoff])input.disabled=false;
        sync();
      }
    };
    return form;
  }
  function portions(row){
    const item=el('div','meal-portions'),links=el('details');
    links.append(el('summary','','Rezervace'));
    for(const id of row.reservations.split(',')){
      const link=el('a','',id);
      link.href='admin.html?section=reservations&event='+encodeURIComponent(eventId)+'&reservation='+encodeURIComponent(id);
      links.append(link);
    }
    item.append(el('strong','',mealLabels[row.kind]),el('b','',row.quantity+'×'),links);return item;
  }
  async function load(pane,endpoint,render){
    try{
      const data=await api(path+endpoint);
      if(!dialog.open)return;
      pane.replaceChildren();render(data);
    }catch(error){
      if(!dialog.open)return;
      const retry=button('Načíst znovu');
      retry.onclick=()=>{pane.textContent='Načítám…';void load(pane,endpoint,render)};
      pane.replaceChildren(el('p','',error.message||'Načtení se nezdařilo.'),retry);
    }
  }
  await Promise.all([
    load(menu,'/menu',({menu:items})=>{
      if(!items.length){menu.textContent='Pro tento ročník není připravená nabídka.';return}
      menu.append(el('p','meal-hint','Uzávěrky jsou v místním čase zařízení. Každé jídlo se ukládá zvlášť.'));
      groups(menu,items,editor);updateStatus();
    }),
    load(kitchen,'/kitchen',({rows})=>{
      if(!rows.length){kitchen.textContent='Žádné objednané porce.';return}
      kitchen.append(el('p','meal-hint','Celkem porcí ze schválených rezervací · '+rows.reduce((n,r)=>n+Number(r.quantity),0)));
      groups(kitchen,rows,portions);
    })
  ]);
}
