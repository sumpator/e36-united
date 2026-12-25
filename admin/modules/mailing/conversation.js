import {apiRequest} from '../../api.js?v=20260930-arrivals2';
import {adminState} from '../../state.js?v=20260930-arrivals2';
import {$} from '../../ui.js?v=20260924-merch2';
import {loadMailingSelectionConfig,segmentSummary} from './segments.js?v=20261225-review1';
import {eventFacts,interpret,localCopy,localEdit,makeDraft,safeText,scopeCommand} from '../../../mailing-compose.js?v=20261225-chat1';
import {fold} from '../../../mailing-intent.js?v=20261225-chat1';

const examples=[
  ['Členové s uloženým plánem na vybraný ročník bez odeslané registrace','Připomeň, že plán nedrží místo. Vyzvi je k dokončení registrace.'],
  ['Lidé, kteří dorazili na minulý ročník a letos nemají žádnou registraci','Pozvi je znovu do Zbraslavic a odkaž na Weekend Planner.'],
  ['Schválené registrace s chatkou na vybraný ročník','Požádej je o kontrolu počtu osob před příjezdem.'],
  ['Registrovaní v roce 2026 s polopenzí','Popros o kontrolu stravování.'],
  ['Všichni, kdo mají červené auto v garáži','Pozvi je na sraz.'],
  ['Členové s registrací','Připomeň kontrolu počtu osob.']
];
function detail(result){
  const extra=result.reviewCount||0,blocked=result.excluded-extra;
  const counts=extra?'Oslovit lze '+result.eligible+' se souhlasem · Dalších '+extra+' bez doloženého souhlasu lze zahrnout v kroku Kontrola a odeslání':'Oslovit lze '+result.eligible+' z '+result.matching;
  return segmentSummary(result.segment)+' · '+counts+(blocked?' · Vyloučeno '+blocked:'')+
    (result.warnings?.length?' · '+result.warnings.join(' '):'');
}

// Old Workers have no safe AI selection or garage/food filters. Never substitute a wider group.
async function ask(body){
  const config=await loadMailingSelectionConfig();
  if(config.assistantVersion===2){
    const result=await apiRequest('/api/admin/mailing/assistant',{method:'POST',retry:false,body:{version:2,...body}});
    if(!result.ok)throw Object.assign(Error(result.message||'Upřesni zadání.'),{payload:result});
    return result;
  }
  const {message,operation,eventId,prior,brief}=body;
  if(operation==='edit')return {value:localEdit(message,body.source,body.field),model:false};
  const parsed=interpret(message,brief,config.events,eventId,prior);
  for(const rule of [...parsed.segment.rules,...parsed.segment.exclusions]){
    for(const c of rule.conditions||[rule])if(c.field&&!config.fields?.[c.field])
      throw Error('Tento filtr vyžaduje novou verzi serveru United. Výběr jsem nerozšířil.');
  }
  const preview=await apiRequest('/api/admin/mailing/segments/preview',{method:'POST',retry:false,body:{segment:parsed.segment}});
  const result={segment:preview.definition,...preview.summary,model:false};
  if(operation==='audience'&&parsed.brief)throw Error('Příjemce a text uprav zvlášť.');
  if(operation==='audience')return result;
  if(!parsed.brief)return {...result,awaiting:'brief'};
  const event=config.events.find(e=>e.id===eventId),live=adminState.events.find(e=>e.id===eventId);
  const facts=eventFacts({...event,starts_on:live?.startsOn,ends_on:live?.endsOn,venue_name:live?.venueName},'');
  return {...result,draft:makeDraft(localCopy(parsed.brief,facts),facts,parsed.brief)};
}

function turn(list,who,text){
  const row=document.createElement('p'),label=document.createElement('strong');
  row.dataset.who=who;label.textContent=who==='admin'?'Ty':'United';
  row.append(label,document.createTextNode(text));list.append(row);
  while(list.childElementCount>8)list.firstElementChild.remove();
  list.scrollTop=list.scrollHeight;
}
function action(container,text,fn){
  const b=document.createElement('button');b.type='button';b.className='admin-button';b.textContent=text;
  b.addEventListener('click',fn);container.append(b);
}
const editField=text=>/predmet/.test(text)?'subject':/preheader/.test(text)?'preheader':/nadpis/.test(text)?'heading':'message';
const selectorFor={
  subject:'[name=subject]',preheader:'[name=preheader]',heading:'[data-block-field=heading]',
  message:'[data-block-type=rich_text] [data-block-field=text]'
};
const assign=(target,value)=>{target.value=value;target.dispatchEvent(new Event('input',{bubbles:true}))};

export function mountConversation({open,getSegment,replaceSegment,dirty}){
  const root=$('[data-ai-campaign]'),audience=$('[data-ai-audience]'),brief=$('[data-ai-brief]'),generate=$('[data-ai-generate]');
  const extra=$('[data-ai-extra]'),log=$('[data-ai-log]'),choices=$('[data-ai-options]'),status=$('[role=status]',root);
  const panel=$('[data-ai-refine]'),follow=$('[data-ai-follow]'),apply=$('[data-ai-apply]'),changes=$('[data-ai-changes]'),notice=$('[role=status]',panel);
  const pending=$('[data-ai-pending]'),undo=$('[data-ai-undo]'),again=$('[data-ai-again]');
  let epoch=0,prior=null,restore=null,contextId='';
  const invalidate=()=>{epoch++;generate.disabled=false;apply.disabled=false;pending.replaceChildren();notice.textContent='';status.textContent=''};
  function clearThread(){
    invalidate();contextId='';prior=null;restore=null;follow.value='';undo.hidden=true;
    again.hidden=true;choices.replaceChildren();log.replaceChildren();changes.replaceChildren();
    brief.value='';audience.value='';extra.open=false;extra.hidden=false;
    audience.placeholder='Např. Napiš členům s registrací na United 2027, ať si zkontrolují počet lidí v posádce.';
    generate.textContent='Připravit návrh →';panel.hidden=true;
  }
  function editor(opened,editable){
    invalidate();panel.hidden=!opened||!editable;
    changes.replaceChildren();follow.value='';restore=null;undo.hidden=true;
    contextId=adminState.selectedEventId;
  }
  function choose(a,b=''){
    clearThread();audience.value=a;brief.value=b;extra.open=!!b;
    (b?brief:audience).focus();
  }
  function showError(error){
    const p=error.payload||error;
    status.textContent=error.message||'Návrh se nepodařilo sestavit.';
    choices.replaceChildren();
    if(p.proposal){
      const recap=document.createElement('p');recap.textContent=p.proposal.audience+' · '+p.proposal.brief;choices.append(recap);
      action(choices,'Převzít do zadání',()=>choose(p.proposal.audience,p.proposal.brief));
    }
    if(p.options?.length&&!prior){
      const hint=document.createElement('small');hint.textContent='Začít znovu s tímto výběrem';choices.append(hint);
    }
    for(const option of p.options||[])action(choices,option,()=>{
      if(prior?.awaiting==='brief'){audience.value=option;audience.focus();choices.replaceChildren()}
      else choose(option,brief.value);
    });
  }
  const isLive=(id,el)=>epoch===id&&el.getClientRects().length>0;
  async function compose(){
    const message=audience.value.trim(),topic=extra.open&&!extra.hidden?brief.value.trim():'';
    if(!message){status.textContent=prior?'Doplň prosím zprávu.':'Napiš, koho chceš oslovit.';audience.focus();return}
    const id=++epoch,eventId=adminState.selectedEventId;
    generate.disabled=true;choices.replaceChildren();status.textContent='Kontroluji příjemce a připravuji návrh…';
    try{
      const result=await ask({message,brief:topic,eventId,prior:prior?{eventId:prior.eventId,awaiting:'brief',segment:prior.segment}:null,operation:'compose'});
      if(!isLive(id,root))return;
      if(result.awaiting){
        prior={segment:result.segment,eventId,awaiting:'brief',audience:[prior?.audience,message].filter(Boolean).join(' · ').slice(-1500)};
        turn(log,'admin',message);turn(log,'united',detail(result)+' · Co jim chceš říct?');
        extra.hidden=true;again.hidden=false;audience.value='';brief.value='';audience.placeholder='Např. Pozvi je na víkend nebo upřesni výběr slovy „jen schválené“.';
        generate.textContent='Vytvořit e-mail →';status.textContent='';audience.focus();return;
      }
      if(!open(result.draft,result.segment))return;
      const transcript=(prior?.audience?prior.audience+' · ':'')+message+(topic?' · '+topic:'');
      turn(changes,'admin',transcript);
      turn(changes,'united',result.model?'Návrh je připravený. Můžeš upravit text i skupinu.':'Použil jsem místní šablonu bez volání AI. Zkontroluj text.');
      $('[data-campaign-selection-summary]').textContent=detail(result);
      prior=null;again.hidden=true;extra.hidden=false;log.replaceChildren();generate.textContent='Připravit návrh →';
      audience.value='';brief.value='';extra.open=false;
      $('[data-mailing-editor-workspace]').scrollIntoView({block:'start'});
    }catch(error){if(isLive(id,root))showError(error)}
    finally{if(id===epoch)generate.disabled=false}
  }
  async function refine(){
    const message=follow.value.trim(),text=fold(message);
    if(!safeText(message,1100)){notice.textContent='Doplň pokyn bez osobních údajů a odkazů.';return}
    if(contextId!==adminState.selectedEventId){notice.textContent='Změnil se ročník. Otevři koncept znovu.';return}
    const id=++epoch,eventId=contextId,original=structuredClone(getSegment());
    const live=()=>isLive(id,panel)&&JSON.stringify(getSegment())===JSON.stringify(original);
    const field=editField(text);
    const recipients=scopeCommand(text);
    const targets=$('[data-mailing-campaign-form]').querySelectorAll(selectorFor[field]);
    if(!recipients&&targets.length>1){notice.textContent='Koncept obsahuje více takových bloků. Vyber konkrétní text v editoru.';return}
    const target=targets[0],source=target?.value;
    if(!recipients&&(!target||target.disabled||!safeText(source,field==='message'?2000:160))){
      notice.textContent='Vybraný text chybí, je příliš dlouhý nebo obsahuje osobní údaje či odkazy. Uprav ho v editoru.';return;
    }
    pending.replaceChildren();apply.disabled=true;notice.textContent=recipients?'Přepočítávám výběr…':'Připravuji úpravu…';
    try{
      const result=await ask(recipients?{message,eventId,operation:'audience',prior:{segment:original,eventId}}:
        {message,eventId,operation:'edit',field,source});
      if(!live())return;
      const commit=(record,reply)=>{
        restore=record;undo.hidden=false;turn(changes,'admin',message);turn(changes,'united',reply);
        pending.replaceChildren();follow.value='';notice.textContent='';
      };
      if(recipients){
        notice.textContent='Navržený výběr · '+detail(result);
        action(pending,'Použít nové příjemce',()=>{
          if(!live())return;
          const previous=$('[data-campaign-selection-summary]').textContent;
          replaceSegment(result.segment);$('[data-campaign-selection-summary]').textContent=detail(result);dirty();
          commit(()=>{if(JSON.stringify(getSegment())!==JSON.stringify(result.segment))return false;replaceSegment(original);$('[data-campaign-selection-summary]').textContent=previous;dirty()},'Výběr změněn. Text zůstal stejný.');
        });
        action(pending,'Ponechat původní',invalidate);
      }else{
        if(!target.isConnected||target.value!==source||target.disabled){notice.textContent='Mezitím se změnil text. Tvoji úpravu jsem zachoval.';return}
        if(!result.value||result.value===source){notice.textContent='Znění zůstalo stejné. Upřesni pokyn.';return}
        assign(target,result.value);
        commit(()=>{if(!target.isConnected||target.value!==result.value||target.disabled)return false;assign(target,source)},
          ({subject:'Nový předmět',preheader:'Nový preheader',heading:'Nový nadpis',message:'Upravený text'}[field])+' · '+result.value);
      }
    }catch(error){if(isLive(id,panel))notice.textContent=error.message}
    finally{if(epoch===id)apply.disabled=false}
  }
  clearThread();
  root.oninput=()=>{invalidate();choices.replaceChildren()};
  root.onclick=event=>{
    const sample=event.target.closest('[data-ai-example]');
    if(sample)choose(...examples[Number(sample.dataset.aiExample)]);
    if(event.target.closest('[data-ai-generate]'))void compose();
  };
  again.onclick=()=>{clearThread();audience.focus()};
  follow.oninput=invalidate;apply.onclick=refine;
  panel.addEventListener('click',event=>{
    const shortcut=event.target.closest('[data-ai-shortcut]');
    if(shortcut){invalidate();follow.value=shortcut.dataset.aiShortcut;follow.focus()}
  });
  undo.onclick=()=>{
    invalidate();
    if(restore?.()===false)notice.textContent='Koncept už byl ručně upravený. Nechávám ho beze změny.';
    else turn(changes,'united','Poslední úprava je zpět.');
    restore=null;undo.hidden=true;
  };
  for(const [input,button] of [[audience,generate],[brief,generate],[follow,apply]]){
    input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&!e.shiftKey){e.preventDefault();button.click()}};
  }
  window.addEventListener('admin:eventchanged',clearThread);
  window.addEventListener('admin:accesslost',clearThread);
  window.addEventListener('admin:viewchange',invalidate);
  document.addEventListener('click',e=>{if(e.target.closest('[data-mailing-tab],[data-campaign-selection],[data-mailing-save]')){invalidate();restore=null;undo.hidden=true}});
  return {reset:clearThread,editor};
}
