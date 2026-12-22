import {adminState} from '../../state.js?v=20260930-arrivals2';
import {renderListPagination} from '../../lists.js?v=20261222-admin1';
import { apiRequest } from '../../api.js?v=20260930-arrivals2';
import { $, escapeHtml, formatDate, numeric, toast } from '../../ui.js?v=20260924-merch2';
import { allowMailingLeave, markMailingEditorDirty, activeMailingCampaignId, initializeMailingEditor, markMailingEditorSaved, openMailingEditorDraft, resetMailingEditor } from './editor.js?v=20261102-mailing2';
import { initializeMailingDelivery, openMailingDelivery, resetMailingDelivery } from './delivery.js?v=20261103-mobile1';
import {defaultMailingSegment,openMailingSelection,segmentSummary,loadMailingSelectionConfig} from './segments.js?v=20261222-admin1';

const statusLabels={draft:'Koncept',prepared:'Připravená',sent:'Odeslaná',archived:'Archiv'};
export let campaignPage=1;
let selectedSegment=defaultMailingSegment;
function selectSegment(segment){selectedSegment=structuredClone(segment||defaultMailingSegment);const target=$('[data-campaign-selection-summary]');if(target)target.textContent=segmentSummary(selectedSegment)}
let campaignSequence=0,campaignPagination=null;
let initialized=false,starter=null,campaigns=[],getSegment=()=>defaultMailingSegment,onSaved=()=>{};

function campaignCountLabel(count){return `${count} ${count===1?'koncept':count>1&&count<5?'koncepty':'konceptů'}`}

export function renderMailingCampaigns(payload={}){
  campaigns=Array.isArray(payload.campaigns)?payload.campaigns:[];
  if(payload.pagination)campaignPagination=payload.pagination;
  $('[data-mailing-campaign-count]').textContent=campaignCountLabel(campaignPagination?.total??campaigns.length);
  if(payload.pagination){campaignPage=payload.pagination.page;renderListPagination('campaigns',payload.pagination,page=>loadMailingCampaigns({page}))}
  const target=$('[data-mailing-campaign-list]');
  if(!campaigns.length){target.innerHTML='<div class="admin-empty">Zatím nemáš žádnou kampaň. Začni novým konceptem.</div>';return}
  target.innerHTML=campaigns.map(campaign=>`<article class="admin-mailing-campaign${campaign.id===activeMailingCampaignId()?' is-active':''}"><button data-mailing-campaign-open="${escapeHtml(campaign.id)}" type="button"><div><span class="admin-kicker">${escapeHtml(statusLabels[campaign.status]||campaign.status)}</span><h3>${escapeHtml(campaign.internalName)}</h3><p>${escapeHtml(campaign.subject||'Předmět zatím není vyplněný')}</p></div><dl><div><dt>Bloky</dt><dd>${numeric(campaign.content?.blocks?.length)}</dd></div><div><dt>Příjemci nyní</dt><dd>${numeric(campaign.recipientCount)}</dd></div><div><dt>Aktualizováno</dt><dd>${escapeHtml(formatDate(campaign.updatedAt))}</dd></div></dl></button></article>`).join('');
}

async function editorConfig(){
  if(starter)return starter;
  const [payload]=await Promise.all([apiRequest('/api/admin/mailing/editor-config'),loadMailingSelectionConfig()]);starter=payload.starter;return starter;
}

export async function loadMailingCampaigns({selectId,page=campaignPage}={}){
  const sequence=++campaignSequence;
  const [config,payload]=await Promise.all([editorConfig(),apiRequest('/api/admin/mailing/campaigns?page='+page)]);
  if(sequence!==campaignSequence)return payload;
  renderMailingCampaigns(payload);
  const chosen=selectId&&campaigns.find(campaign=>campaign.id===selectId);
  if(chosen){selectSegment(chosen.segment);openMailingEditorDraft(chosen,{campaignId:chosen.id});renderMailingCampaigns({campaigns})}
  return payload;
}

async function saveMailingCampaign(draft){
  const campaignId=activeMailingCampaignId();
  const current=campaigns.find(campaign=>campaign.id===campaignId);
  const body={...draft,segment:selectedSegment,status:'draft'};
  const payload=await apiRequest(campaignId?`/api/admin/mailing/campaigns/${encodeURIComponent(campaignId)}`:'/api/admin/mailing/campaigns',{method:campaignId?'PATCH':'POST',body});
  await loadMailingCampaigns({selectId:payload.campaign.id});markMailingEditorSaved();onSaved();toast(campaignId?'Koncept kampaně byl aktualizován.':'Koncept kampaně byl uložen.');
  return payload;
}

function showEditor(open){$('[data-mailing-editor-workspace]').hidden=!open;$('[data-mailing-campaign-overview]').hidden=open;if(open)$('[data-mailing-editor-workspace] input')?.focus();}
async function newDraft(){if(!allowMailingLeave())return;const draft=structuredClone(await editorConfig());for(const block of draft.content?.blocks||[])if(block.text==='V Mailing B jsou odpovědi pouze v náhledu. Bezpečné příjemcovské odkazy a uložení odpovědi přidá Mailing D.')block.text='Vyber odpověď, která je ti nejbližší.';selectSegment(getSegment());openMailingEditorDraft(draft);showEditor(true);renderMailingCampaigns({campaigns})}

export function initializeMailingCampaigns(options={}){
  if(initialized)return;initialized=true;getSegment=options.getSegment||getSegment;onSaved=options.onSaved||onSaved;
  initAssistant();
  initializeMailingDelivery({onChange:id=>loadMailingCampaigns({selectId:id})});
  initializeMailingEditor({onSave:saveMailingCampaign,onOpen:openMailingDelivery});
  $('[data-mailing-back]').onclick=()=>{if(allowMailingLeave()){markMailingEditorSaved();showEditor(false);$('[data-mailing-campaign-overview] button')?.focus();}};
  $('[data-mailing-workspace-tabs]').onclick=event=>{const button=event.target.closest('[data-mailing-workspace-tab]');if(!button)return;const name=button.dataset.mailingWorkspaceTab;$('[data-mailing-editor-workspace]').dataset.mobilePane=name;$('[data-mailing-workspace-tabs]').querySelectorAll('button').forEach(item=>item.setAttribute('aria-pressed',String(item===button)));};
  document.addEventListener('click',event=>{
    if(event.target.closest('[data-campaign-selection]')){const campaign=campaigns.find(c=>c.id===activeMailingCampaignId());if(campaign&&campaign.status!=='draft'){toast('Připravený obsah a příjemci jsou neměnní. Nejprve vrať kampaň do konceptu.');return}openMailingSelection({segment:selectedSegment,trigger:event.target.closest('button'),onApply:(value,summary)=>{selectSegment(value);$('[data-campaign-selection-summary]').textContent=summary.matching+' odpovídá · '+summary.eligible+' lze oslovit · '+summary.excluded+' vyloučeno';markMailingEditorDirty()}}).catch(e=>toast(e.message));return}

    if(event.target.closest('[data-mailing-campaign-new]')){newDraft().catch(error=>toast(error.message||'Nový koncept se nepodařilo připravit.'));return}
    const open=event.target.closest('[data-mailing-campaign-open]');if(!open)return;
    const campaign=campaigns.find(item=>item.id===open.dataset.mailingCampaignOpen);if(campaign&&allowMailingLeave()){selectSegment(campaign.segment);openMailingEditorDraft(campaign,{campaignId:campaign.id});showEditor(true);renderMailingCampaigns({campaigns});$('[data-mailing-editor]').scrollIntoView({behavior:'smooth',block:'start'})}
  });
}

export function resetMailingCampaigns(){resetAssistant();campaignSequence++;campaignPage=1;campaignPagination=null;starter=null;campaigns=[];resetMailingEditor();resetMailingDelivery();const list=$('[data-mailing-campaign-list]');if(list)list.innerHTML=''}

const examples=[
  ['Členové s uloženým plánem na vybraný ročník bez odeslané registrace','Připomeň, že plán nedrží místo. Vyzvi je k dokončení registrace.'],
  ['Lidé, kteří dorazili na minulý ročník a letos nemají žádnou registraci','Pozvi je znovu do Zbraslavic a odkaž na Weekend Planner.'],
  ['Schválené registrace s chatkou na vybraný ročník','Požádej je o kontrolu počtu osob před příjezdem.']
];
let aiEpoch=0;
function resetAssistant(){
  aiEpoch++;
  const root=$('[data-ai-campaign]');if(!root)return;
  for(const el of root.querySelectorAll('textarea'))el.value='';
  root.querySelector('[data-ai-generate]').disabled=false;
  root.querySelector('[role=status]').textContent='';
}
function initAssistant(){
  const root=$('[data-ai-campaign]'),audience=$('[data-ai-audience]'),brief=$('[data-ai-brief]'),generate=$('[data-ai-generate]'),status=$('[role=status]',root);
  const invalidate=()=>{aiEpoch++;generate.disabled=false;status.textContent=''};
  root.oninput=invalidate;
  root.onclick=async event=>{
    const sample=event.target.closest('[data-ai-example]');
    if(sample){invalidate();[audience.value,brief.value]=examples[Number(sample.dataset.aiExample)];brief.focus();return}
    if(!event.target.closest('[data-ai-generate]'))return;
    if(!audience.value.trim()||!brief.value.trim()){status.textContent='Vyplň obě pole.';return}
    const id=++aiEpoch;
    generate.disabled=true;status.textContent='Připravuji text a ověřuji výběr příjemců…';
    try{
      const [result]=await Promise.all([
        apiRequest('/api/admin/mailing/assistant',{method:'POST',retry:false,body:{audience:audience.value.trim(),brief:brief.value.trim(),eventId:adminState.selectedEventId}}),
        loadMailingSelectionConfig()
      ]);
      if(id!==aiEpoch||!root.getClientRects().length||!allowMailingLeave())return;
      selectSegment(result.segment);
      openMailingEditorDraft(result.draft);
      markMailingEditorDirty();
      $('[data-campaign-selection-summary]').textContent=segmentSummary(result.segment)+' · Oslovit lze '+result.eligible+' z '+result.matching+' · Vyloučeno '+result.excluded;
      showEditor(true);renderMailingCampaigns({campaigns});
      $('[data-mailing-workspace-tab]')?.click();
      $('[data-mailing-editor-workspace]').scrollIntoView({block:'start'});
      status.textContent='';
    }catch(error){if(id===aiEpoch)status.textContent=error.message||'Návrh se nepodařilo sestavit.'}
    finally{if(id===aiEpoch)generate.disabled=false}
  };
  window.addEventListener('admin:eventchanged',resetAssistant);
  window.addEventListener('admin:accesslost',resetAssistant);
  window.addEventListener('admin:viewchange',invalidate);
}
