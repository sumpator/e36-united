import {apiRequest} from '../../api.js?v=20260930-arrivals2';
import {adminState} from '../../state.js?v=20260930-arrivals2';
import {$,escapeHtml as esc,toast} from '../../ui.js?v=20260924-merch2';

const base='/api/admin/mailing/transactional';
const labels={skipped:'Vynecháno',queued:'Ve frontě',sending:'Zpracovává se',sent:'Přijato SMTP2GO',delivered:'Doručeno',failed:'Selhalo',uncertain:'K ověření',superseded:'Nahrazeno',blocked:'Blokováno'};
const areas={event:'Sraz',account:'Účet',payments:'Platby',merch:'Merch',invitations:'Pozvánky'};
const icons={
  history:'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l3 2',
  templates:'M4 3h16v18H4zM4 9h16M10 9v12',
  settings:'M3 7h3m5 0h10M3 17h10m5 0h3M6 4h5v6H6zM13 14h5v6h-5z',
  queued:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  delivered:'M2 13l4 4L16 6M10 15l3 3L22 8',
  failed:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9l6 6m0-6-6 6',
  uncertain:'M12 3 2 21h20L12 3zM12 10v4m0 3v.1',
  event:'M3 6h18v15H3zM3 11h18M8 3v5m8-5v5',
  account:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',
  payments:'M2 5h20v14H2zM2 10h20M6 15h4',
  merch:'M4 8h16l1 13H3L4 8zM8 11V7a4 4 0 0 1 8 0v4',
  mail:'M3 5h18v14H3zM3 6l9 7 9-7',
  arrow:'M5 12h14m-6-6 6 6-6 6',
};
const icon=key=>`<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[key]||icons.mail}"/></svg>`;
const dateFormat=new Intl.DateTimeFormat('cs-CZ',{timeZone:'Europe/Prague',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
function time(value){
  const date=new Date(String(value).replace(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)$/,'$1T$2Z'));
  return Number.isNaN(date.getTime())?'—':dateFormat.format(date);
}
let generation=0,reading=0,page=1,initialized=false,allTemplates=[],control=null,queueCounts={};
let area='',view='history',opener=null;
const filters=()=>$('[data-transactional-filters]');
const badge=m=>`<span class="tx-badge" data-status="${esc(m.status)}">${esc(labels[m.status]||m.statusLabel)}</span>`;
const fold=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();

function closeReader(restore=false){
  reading++;
  $('.tx-reader').hidden=true;
  const frame=$('[data-transactional-preview]'),detail=$('[data-transactional-detail]');
  frame.hidden=true;frame.removeAttribute('srcdoc');
  detail.replaceChildren();delete detail.dataset.messageId;
  if(restore&&opener?.isConnected)opener.focus();
  opener=null;
}
function setView(next){
  closeReader();
  view=next;
  document.querySelectorAll('[data-tx-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.txView===view)));
  document.querySelectorAll('[data-tx-pane]').forEach(panel=>panel.hidden=panel.dataset.txPane!==view);
}
export function resetTransactionalEmails(){
  generation++;page=1;control=null;queueCounts={};allTemplates=[];area='';
  if(!filters())return;
  setView('history');
  filters().reset();
  $('[data-tx-search]').value='';
  $('[data-transactional-control]').reset();
  $('[data-transactional-toggle]').disabled=true;
  for(const name of ['list','types','counts','control-status','page','transport'])$('[data-transactional-'+name+']').replaceChildren();
}
function renderTemplates(){
  const query=fold($('[data-tx-search]').value.trim());
  const subset=allTemplates.filter(t=>(!area||t.area===area)&&fold([t.title,t.trigger,areas[t.area]].join(' ')).includes(query));
  $('[data-tx-total]').textContent=allTemplates.length;
  const groups=$('[data-tx-groups]');
  if(!groups.childElementCount)groups.innerHTML=Object.entries({'':'Vše',...areas}).map(([key,title])=>
    `<button type="button" data-tx-group="${key}">${title}</button>`).join('');
  for(const button of groups.children)button.setAttribute('aria-pressed',String(button.dataset.txGroup===area));
  $('[data-transactional-types]').innerHTML=subset.map(t=>`
    <button type="button" class="tx-template" data-transactional-template="${esc(t.kind)}">
      <span class="tx-area">${icon(t.area)}${esc(areas[t.area])}${t.available?'':' · Firebase'}</span>
      <strong>${esc(t.title)}</strong><span>${esc(t.trigger)}</span>
      <span class="tx-link">${t.available?'Náhled':'Ukázka obsahu'} ${icon('arrow')}</span>
    </button>`).join('')||'<p class="tx-empty">Žádná šablona neodpovídá hledání.</p>';
}
function renderTransport(transport){
  control=transport;
  const toggle=$('[data-transactional-toggle]'),state=$('[data-transactional-transport]');
  toggle.textContent=control?.enabled?'Pozastavit automatické e-maily':'Zapnout automatické e-maily';
  toggle.disabled=!control||control.phase==='unavailable';
  state.dataset.active=String(!!control?.enabled);
  state.textContent=control?.enabled?'Odesílání je zapnuté':control?.phase==='not_activated'?'Odesílání je vypnuté — dosud neaktivováno':control?.phase==='paused'?'Odesílání je pozastavené':'Odesílání není dostupné';
  $('[data-tx-explanation]').textContent=control?.enabled?'Pozastavení zastaví frontu. Přijatou zprávu už nelze odvolat.':
    control?.phase==='paused'?'Čekající zprávy zůstaly ve frontě. Po obnovení se ověří jejich aktuálnost.':
    control?.phase==='not_activated'?'Starší vynechané zprávy se po zapnutí znovu nezařadí.':'Zkontroluj nastavení odesílání na serveru.';
}
function renderKinds(){
  const {kind,area}=filters().elements,selected=kind.value;
  kind.innerHTML='<option value="">Všechny typy</option>'+allTemplates.filter(t=>!area.value||t.area===area.value)
    .map(t=>`<option value="${esc(t.kind)}">${esc(t.title)}</option>`).join('');
  kind.value=selected;
  if(kind.selectedIndex===-1)kind.selectedIndex=0;
}
function renderHistory(history){
  renderTransport(history.transport);
  queueCounts=history.counts||{};
  const form=filters(),status=form.elements.status.value;
  $('[data-tx-reset]').hidden=![...new FormData(form).values()].some(Boolean);
  $('[data-transactional-counts]').innerHTML=['queued','delivered','failed','uncertain'].map(key=>`
    <button type="button" data-tx-status="${key}" data-status="${key}" aria-pressed="${key===status}">
      <span>${icon(key)}</span><strong>${Number(queueCounts[key]||0)}</strong><small>${labels[key]}</small>
    </button>`).join('');
  $('[data-tx-results]').textContent=String(history.total);
  $('[data-transactional-list]').innerHTML=history.messages.map(m=>`
    <article class="tx-row">
      <div><strong>${esc(m.subject)}</strong><span>${esc(m.recipient)}</span></div>
      ${badge(m)}<time>${time(m.createdAt)}</time>
      <button type="button" data-transactional-message="${esc(m.id)}">Detail zprávy ${icon('arrow')}</button>
    </article>`).join('')||'<p class="tx-empty">Žádné zprávy k zobrazení.</p>';
  $('[data-transactional-page]').textContent='Strana '+page+' z '+Math.max(1,Math.ceil(history.total/25));
  $('[data-transactional-next]').disabled=!history.hasMore;
  $('[data-transactional-prev]').disabled=page===1;
  $('.tx-page').hidden=page===1&&!history.hasMore;
}
export async function loadTransactionalEmails({signal,isCurrent=()=>true,resetPage=false}={}){
  if(resetPage)page=1;
  const g=++generation,uid=adminState.currentUser?.uid,query=new URLSearchParams(new FormData(filters()));
  query.set('page',String(page));
  const live=()=>g===generation&&uid===adminState.currentUser?.uid&&isCurrent();
  const list=$('[data-transactional-list]');
  list.setAttribute('aria-busy','true');
  try{
    const [history,templates]=await Promise.all([apiRequest(base+'?'+query,{signal}),apiRequest(base+'/templates',{signal})]);
    if(!live())return;
    allTemplates=templates.templates;
    renderKinds();renderTemplates();renderHistory(history);
  }catch(error){
    if(!live()||signal?.aborted)return;
    list.textContent='Historii se nepodařilo načíst. Zkus to znovu.';
    renderTransport(null);
    throw error;
  }finally{if(g===generation)list.removeAttribute('aria-busy')}
}

function messageDetail(m){
  const uncertain=m.status==='uncertain';
  return `<div>${badge(m)}<h4>${esc(m.subject)}</h4><p>${esc(m.recipient)} · ${time(m.createdAt)}</p>
    ${m.error?`<p role="alert">${esc(m.errorMessage||m.error)}</p>`:''}
    ${m.acceptedAt?`<p>Přijato poskytovatelem ${time(m.acceptedAt)}</p>`:''}
    ${m.deliveredAt?`<p>Doručeno ${time(m.deliveredAt)}</p>`:''}
    <details><summary>Technické údaje</summary>${esc(m.entityType)} / ${esc(m.entityId)}</details></div>
    ${['failed','skipped','uncertain'].includes(m.status)?`<form data-transactional-action>
      <label>Důvod operace<input name="reason" required minlength="10" maxlength="1000"></label>
      ${uncertain?`<p>Nejprve ověř zprávu v SMTP2GO. Přijetí nepotvrzuje doručení ani přečtení.</p>
        <label>Výsledek kontroly poskytovatele<input name="evidence" required minlength="10" maxlength="1000"></label>
        <label><input type="checkbox" name="verified" required> Ověřil jsem, že poskytovatel zprávu nepřijal</label>
        <button type="submit" data-action="resolve">Zapsat ověření neodeslání</button>`:
        '<button type="submit" data-action="retry">Výslovně zařadit nové odeslání</button>'}
    </form>`:''}`;
}
async function openReader(button){
  const id=button.dataset.transactionalMessage,kind=button.dataset.transactionalTemplate;
  const reader=$('.tx-reader'),host=$('[data-transactional-detail]'),frame=$('[data-transactional-preview]');
  const template=allTemplates.find(item=>item.kind===kind);
  closeReader();
  opener=button;
  const ticket=reading,uid=adminState.currentUser?.uid;
  const live=()=>ticket===reading&&uid===adminState.currentUser?.uid;
  const show=()=>{
    reader.hidden=false;
    reader.focus({preventScroll:true});
    reader.scrollIntoView({block:'start'});
  };
  if(template){
    host.innerHTML=`<div><span class="tx-area">${icon(template.area)}${esc(areas[template.area])} · Ukázka</span>
      <h4>${esc(template.title)}</h4><p>${esc(template.trigger)}</p></div>`;
  }
  try{
    const payload=await apiRequest(base+(id?'/'+encodeURIComponent(id):'/templates/'+encodeURIComponent(kind)));
    if(!live())return;
    if(id){host.dataset.messageId=id;host.innerHTML=messageDetail(payload.message)}
    if(payload.preview?.html){
      frame.srcdoc=payload.preview.html.replace(/<head>/i,`<head><meta http-equiv="Content-Security-Policy" content="script-src 'none'; object-src 'none'; base-uri 'none'">`);
      frame.hidden=false;
    }
    else host.insertAdjacentHTML('beforeend','<p>Obsah zprávy už není aktuální nebo dostupný.</p>');
    show();
  }catch(error){if(live())toast(error.message)}
}
function reload(resetPage=true){
  closeReader();
  return loadTransactionalEmails({resetPage}).catch(e=>toast(e.message));
}
async function submitOperation(event){
  const form=event.target,button=event.submitter,uid=adminState.currentUser?.uid;
  if(!button||button.disabled)return;
  const settings=form.matches('[data-transactional-control]');
  let path,body;
  if(settings){
    if(!control)return;
    const enabled=!control.enabled;
    body={enabled,revision:control.revision,expectedQueued:queueCounts.queued||0,
      expectedUncertain:(queueCounts.sending||0)+(queueCounts.uncertain||0),reason:form.elements.reason.value};
    if(!confirm((enabled?'Zapnout':'Pozastavit')+' automatické e-maily? Čeká '+body.expectedQueued+' zpráv, nejasných či běžících '+body.expectedUncertain+'. Staré vynechané zprávy se neodešlou.'))return;
    path='/control';
  }else{
    const action=button.dataset.action,id=$('[data-transactional-detail]').dataset.messageId;
    if(!id||!['retry','resolve'].includes(action))return;
    if(!confirm(action==='retry'?'Zařadit nové odeslání? Obsah se znovu ověří podle aktuálního stavu.':'Potvrdit doložené neodeslání? Tato operace sama další e-mail neodešle.'))return;
    const data=new FormData(form);
    body={reason:data.get('reason'),evidence:data.get('evidence'),confirmedNotSent:data.get('verified')==='on'};
    path='/'+encodeURIComponent(id)+'/'+action;
  }
  button.disabled=true;
  const ticket=reading;
  try{
    await apiRequest(base+path,{method:'POST',body});
    if(uid!==adminState.currentUser?.uid)return;
    if(settings){
      form.reset();
      $('[data-transactional-control-status]').textContent='Nastavení je uložené.';
    }else{
      if(ticket===reading)closeReader(true);
      toast(button.dataset.action==='retry'?'Nové odeslání je ve frontě.':'Ověření je uložené.');
    }
    await loadTransactionalEmails();
  }catch(error){
    if(uid!==adminState.currentUser?.uid)return;
    if(settings)$('[data-transactional-control-status]').textContent=error.message;
    else toast(error.message);
    if(button.isConnected)button.disabled=false;
  }
}
export function initializeTransactionalEmails(){
  if(initialized)return;
  initialized=true;
  const root=$('[data-mailing-area=transactional]'),form=filters();
  const reader=$('.tx-reader');
  // Place the reader before long results so it never opens below 25 rows.
  root.insertBefore(reader,$('[data-tx-pane=history]'));
  for(const button of root.querySelectorAll('[data-tx-view]'))button.insertAdjacentHTML('afterbegin',icon(button.dataset.txView));
  for(const button of document.querySelectorAll('[data-mailing-tab]')){
    button.insertAdjacentHTML('afterbegin',icon(({contacts:'account',transactional:'settings',overview:'templates'})[button.dataset.mailingTab]));
    button.addEventListener('click',()=>closeReader());
  }
  form.elements.status.innerHTML='<option value="">Všechny stavy</option>'+Object.entries(labels).map(([key,label])=>`<option value="${key}">${esc(label)}</option>`).join('');
  form.elements.area.addEventListener('change',()=>{form.elements.kind.value='';renderKinds();reload()});
  $('[data-tx-search]').addEventListener('input',()=>{closeReader();renderTemplates()});
  reader.addEventListener('keydown',event=>{if(event.key==='Escape')closeReader(true)});
  root.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button||button.disabled)return;
    const d=button.dataset;
    if(d.txView)setView(d.txView);
    if('txGroup' in d){area=d.txGroup;closeReader();renderTemplates()}
    if('txClose' in d)closeReader(true);
    if('txReset' in d){form.reset();renderKinds();reload()}
    if(d.txStatus){
      const selected=form.elements.status.value;
      form.reset();renderKinds();
      form.elements.status.value=selected===d.txStatus?'':d.txStatus;
      form.elements.status.dispatchEvent(new Event('change',{bubbles:true}));
      reload();
    }
    if(d.transactionalTemplate||d.transactionalMessage)openReader(button);
    if('transactionalNext' in d||'transactionalPrev' in d){
      page=Math.max(1,page+('transactionalNext' in d?1:-1));reload(false);
      form.scrollIntoView({block:'start'});
    }
  });
  root.addEventListener('submit',event=>{
    event.preventDefault();
    if(event.target===form)reload();
    else if(event.target.matches('[data-transactional-control],[data-transactional-action]'))submitOperation(event);
  });
}
