import { createImagePreviewController } from '../../image-upload.js?v=20260827-garage-photos';
import {preparePhoto,photoForUpload} from '../../photo-input.js?v=20261221-united1';
import { IMAGE_ERROR_MESSAGE } from '../media.js?v=20260928-flow1';
import { $, $$, esc, setButtonBusy, toast } from '../ui.js?v=20260924-merch2';

export function createMemberGarage({
  apiRequest,
  apiRequestForm,
  apiRequestBlob,
  getCurrentUser,
  getCars,
  setCars,
  refreshClub,
  renderReservationCarSelect,
  renderReservationCarPhoto,
  onCarDisplayChanged,
  onCarSaved,
  renderEditIcon,
  formatApiError,
}){
  const carPhotoObjectUrls=new Map(),carPhotoObjectUrlRequests=new Map();
  const carModal=$('[data-car-modal]'),carForm=$('[data-car-form]'),carPhotoInput=$('[data-car-photo-input]');
  let selectionVersion=0,preparing=false,carPhotoRequestGeneration=0,editingCarId='',selectedCarPhoto=null,returnToReservationAfterCar=false,returnToPlannerAfterCar=false,carPhotoPreview=null,bound=false;
  let carSelectionTarget=null;

  function clearCarPhotoObjectUrls(){carPhotoRequestGeneration+=1;for(const url of carPhotoObjectUrls.values())URL.revokeObjectURL(url);carPhotoObjectUrls.clear();carPhotoObjectUrlRequests.clear()}
  function pruneCarPhotoObjectUrls(){
    const activeIds=new Set(getCars().flatMap(car=>(car.photos||[]).map(photo=>String(photo.id))));
    for(const [id,url] of carPhotoObjectUrls){if(!activeIds.has(String(id))){URL.revokeObjectURL(url);carPhotoObjectUrls.delete(id)}}
    for(const id of carPhotoObjectUrlRequests.keys()){if(!activeIds.has(String(id)))carPhotoObjectUrlRequests.delete(id)}
  }
  async function getPrivateCarPhotoUrl(photoId){
    if(carPhotoObjectUrls.has(photoId))return carPhotoObjectUrls.get(photoId);
    if(carPhotoObjectUrlRequests.has(photoId))return await carPhotoObjectUrlRequests.get(photoId);
    const generation=carPhotoRequestGeneration,userId=getCurrentUser()?.uid;
    let request;request=apiRequestBlob(`/api/cars/media/${encodeURIComponent(photoId)}`).then(blob=>{
      if(generation!==carPhotoRequestGeneration||userId!==getCurrentUser()?.uid||!getCars().some(car=>(car.photos||[]).some(photo=>String(photo.id)===String(photoId))))throw new Error('stale_car_photo_request');
      const existing=carPhotoObjectUrls.get(photoId);if(existing)return existing;const url=URL.createObjectURL(blob);carPhotoObjectUrls.set(photoId,url);return url;
    }).finally(()=>{if(carPhotoObjectUrlRequests.get(photoId)===request)carPhotoObjectUrlRequests.delete(photoId)});
    carPhotoObjectUrlRequests.set(photoId,request);
    return await request;
  }
  function hasPrivateCarPhotoUrl(photoId){return carPhotoObjectUrls.has(photoId)}
  async function loadCarsFromApi(){
    const payload=await apiRequest('/api/cars');
    return Array.isArray(payload?.cars)?payload.cars:[];
  }

  function renderGarage(){
    const grid=$('[data-garage-grid]'),cars=getCars();
    if(!grid)return;
    pruneCarPhotoObjectUrls();
    if(!cars.length){grid.innerHTML='<div class="garage-empty"><div><b>Garáž je zatím prázdná.</b><br><small>Přidej svoje první E36. Fotku můžeš doplnit kdykoliv později.</small></div></div>';renderReservationCarSelect();renderReservationCarPhoto();return}
    grid.innerHTML=cars.map(c=>{const first=c.photos?.[0],name=c.nickname||c.model;return `<article class="car-card" data-car-card="${esc(c.id)}" ${c.primary?'data-primary-car-card':''}><div class="car-photo">${first?`<img data-car-photo-id="${esc(first.id)}" alt="${esc(name)}">`:'<div class="car-photo-placeholder">E36</div>'}${c.primary?'<span class="car-primary">HLAVNÍ AUTO</span>':''}<button aria-label="Upravit ${esc(name)}" class="car-edit" data-edit-car="${esc(c.id)}" title="Upravit auto" type="button">${renderEditIcon()}</button></div><div class="car-body"><small>${esc(c.body)} · ${esc(c.year||'')}</small><h3>${esc(name)}</h3><p>${esc(c.model)}${c.color?' · '+esc(c.color):''}</p><div class="car-actions"><button data-primary-car="${esc(c.id)}">${c.primary?'Hlavní':'Nastavit hlavní'}</button><button data-delete-car="${esc(c.id)}">Odebrat</button></div></div></article>`}).join('');
    $$('[data-edit-car]').forEach(button=>button.onclick=()=>{const car=getCars().find(item=>String(item.id)===String(button.dataset.editCar));if(car)openCarModal(car)});
    $$('[data-primary-car]').forEach(button=>button.onclick=async()=>{try{await apiRequest(`/api/cars/${encodeURIComponent(button.dataset.primaryCar)}/primary`,{method:'POST'});setCars(await loadCarsFromApi());renderGarage();onCarDisplayChanged();toast('Hlavní auto změněno')}catch(error){console.error(error);toast(formatApiError(error))}});
    $$('[data-delete-car]').forEach(button=>button.onclick=async()=>{if(!confirm('Odebrat auto z garáže včetně jeho fotek?'))return;try{await apiRequest(`/api/cars/${encodeURIComponent(button.dataset.deleteCar)}`,{method:'DELETE'});setCars(await loadCarsFromApi());renderGarage();onCarDisplayChanged();toast('Auto odebráno')}catch(error){console.error(error);toast(formatApiError(error))}});
    renderReservationCarSelect();
    hydrateCarPhotos();
    renderReservationCarPhoto();
  }
  async function hydrateCarPhotos(){
    for(const img of $$('img[data-car-photo-id]')){
      const id=img.dataset.carPhotoId;if(!id)continue;
      try{img.src=await getPrivateCarPhotoUrl(id)}
      catch(error){console.warn('Car photo unavailable',id,error);img.replaceWith(Object.assign(document.createElement('div'),{className:'car-photo-placeholder',textContent:'E36'}))}
    }
  }

  function syncCarPhotoSelection(){
    const action=$('[data-car-photo-action]'),name=$('[data-car-photo-name]'),clear=$('[data-car-photo-clear]'),current=$('[data-car-current-photo]');
    if(action)action.textContent=selectedCarPhoto?'Změnit fotku':editingCarId&&current&&!current.hidden?'Změnit fotku':'Vybrat fotku';
    if(name)name.textContent=selectedCarPhoto?selectedCarPhoto.name:'JPG, PNG, WebP nebo HEIC · max. 50 MiB';
    if(clear)clear.hidden=!selectedCarPhoto;
    if(current)current.hidden=Boolean(selectedCarPhoto)||!current.dataset.available;
  }
  function clearSelectedCarPhoto(){selectionVersion++;preparing=false;selectedCarPhoto=null;if(carPhotoInput)carPhotoInput.value='';carPhotoPreview?.clear();syncCarPhotoSelection()}
  function fitCarViewport(){
    if(!carModal)return;const viewport=window.visualViewport;carModal.style.setProperty('--car-viewport-height',`${viewport?.height||innerHeight}px`);carModal.style.setProperty('--car-viewport-top',`${viewport?.offsetTop||0}px`);
  }
  function closeCarModal(){
    const selection=carSelectionTarget;carSelectionTarget=null;
    if(!carModal)return;carModal.hidden=true;delete carModal.dataset.carId;document.body.classList.remove('modal-open');returnToReservationAfterCar=false;returnToPlannerAfterCar=false;editingCarId='';carForm?.reset();clearSelectedCarPhoto();
    const current=$('[data-car-current-photo]');if(current){current.hidden=true;delete current.dataset.available}
    if(selection?.isConnected)selection.focus({preventScroll:true});
  }
  function openCarModal(car=null){
    if(!carModal||!carForm)return;
    editingCarId=car?.id?String(car.id):'';carModal.dataset.carId=editingCarId;carForm.reset();clearSelectedCarPhoto();
    const title=$('[data-car-modal-title]'),kicker=$('[data-car-modal-kicker]'),copy=$('[data-car-modal-copy]'),submit=$('[data-car-submit]'),current=$('[data-car-current-photo]'),currentImage=$('[data-car-current-photo-image]');
    if(title)title.textContent=editingCarId?'Upravit auto.':'Přidat auto.';
    if(kicker)kicker.textContent=editingCarId?'MY GARAGE · ÚPRAVA':'MY GARAGE · NOVÉ AUTO';
    if(copy)copy.textContent=editingCarId?'Změň jen to, co potřebuješ. Auto zůstane stejné a současná fotka se nahradí až po úspěšném uložení nové. Hlavní auto se používá v tvém profilu. Fotografie auta zůstává soukromá.':'Můžeš přidat více aut a jedno nastavit jako hlavní pro svůj profil. Fotografie není povinná a zůstává soukromá; není určena do veřejné galerie.';
    if(submit)submit.innerHTML=editingCarId?'Uložit změny <span>→</span>':'Přidat auto <span>→</span>';
    if(carForm.elements.primary)carForm.elements.primary.checked=car?car.primary===true:getCars().length===0;
    if(car){for(const field of ['nickname','body','model','year','color'])if(carForm.elements[field])carForm.elements[field].value=car[field]??''}
    if(current){current.hidden=true;delete current.dataset.available}
    const photoId=car?.photos?.[0]?.id;
    if(photoId&&current&&currentImage){void getPrivateCarPhotoUrl(String(photoId)).then(url=>{if(editingCarId!==String(car.id)||selectedCarPhoto)return;currentImage.src=url;current.dataset.available='true';current.hidden=false;syncCarPhotoSelection()}).catch(error=>console.warn('Current car photo preview unavailable',error))}
    fitCarViewport();carModal.hidden=false;document.body.classList.add('modal-open');carForm.elements.nickname?.focus();syncCarPhotoSelection();
  }
  function openCarForReservation(event){returnToReservationAfterCar=true;returnToPlannerAfterCar=['data-preliminary-add-car','data-member-planner-add-car'].some(attribute=>event?.currentTarget?.hasAttribute(attribute)===true);openCarModal()}

  function bind(){
    if(bound)return;bound=true;window.visualViewport?.addEventListener('resize',fitCarViewport);window.visualViewport?.addEventListener('scroll',fitCarViewport);window.addEventListener('resize',fitCarViewport);carPhotoPreview=createImagePreviewController($('[data-car-photo-preview]'));
    const uploadField=carPhotoInput?.closest('.image-upload-field');if(uploadField&&!uploadField.querySelector('.image-upload-recommendation')){const recommendation=document.createElement('small');recommendation.className='image-upload-recommendation';recommendation.textContent='Fotografie není povinná, ale doporučujeme ji nahrát.';uploadField.querySelector(':scope > span')?.after(recommendation)}
    $('[data-open-car]')?.addEventListener('click',()=>openCarModal());
    window.addEventListener('member:add-car',event=>{
      const select=event.detail?.select;if(!select?.isConnected||!getCurrentUser())return;
      carSelectionTarget=select;returnToReservationAfterCar=event.detail.context==='planner';returnToPlannerAfterCar=false;openCarModal();
    });
    $$('[data-preliminary-add-car],[data-member-planner-add-car]').forEach(button=>button.addEventListener('click',openCarForReservation));
    $$('[data-close-car]').forEach(button=>button.addEventListener('click',closeCarModal));
    carPhotoInput?.addEventListener('change',async()=>{
      const file=carPhotoInput.files[0],version=++selectionVersion;
      selectedCarPhoto=null;carPhotoPreview.clear();syncCarPhotoSelection();
      if(!file){preparing=false;return}
      preparing=true;
      const label=$('[data-car-photo-name]',carForm);
      if(label)label.textContent='Připravuji fotku…';
      try{
        const prepared=await preparePhoto(file);
        if(version!==selectionVersion)return;
        selectedCarPhoto=prepared;carPhotoPreview.render([prepared]);
      }catch(error){
        if(version===selectionVersion){carPhotoInput.value='';toast(error.message)}
      }finally{
        if(version===selectionVersion){preparing=false;syncCarPhotoSelection()}
      }
    });
    $('[data-car-photo-clear]')?.addEventListener('click',clearSelectedCarPhoto);
    carForm?.addEventListener('submit',async event=>{
      event.preventDefault();
      if(!getCurrentUser())return toast('Nejdřív se přihlas.');
      if(preparing)return toast('Počkej na dokončení přípravy fotky.');
      const form=event.currentTarget,button=form.querySelector('button[type="submit"]'),fd=new FormData(form),file=selectedCarPhoto,carId=editingCarId,actor=getCurrentUser();
      if(button.disabled)return;
      setButtonBusy(button,true,'Ukládám auto…');
      try{
        const blob=file?await photoForUpload(file):null,payload={nickname:fd.get('nickname'),body:fd.get('body'),model:fd.get('model'),year:fd.get('year'),color:fd.get('color'),primary:fd.get('primary')==='on',preservePrimary:returnToReservationAfterCar};
        if(getCurrentUser()!==actor)return;
        let savedCarId=carId;
        if(carId)await apiRequest(`/api/cars/${encodeURIComponent(carId)}`,{method:'PUT',body:payload});
        else{const created=await apiRequest('/api/cars',{method:'POST',body:payload});savedCarId=created?.car?.id;if(!savedCarId)throw new Error('car_create_failed')}
        if(getCurrentUser()!==actor)return;
        // Keep the saved identity even if the photo or refresh fails: retry must not create another car.
        editingCarId=String(savedCarId);carModal.dataset.carId=editingCarId;
        let photoError=null;
        if(blob){
          const upload=new FormData();upload.append('file',blob,`${file.name.replace(/\.[^.]+$/,'')||'car'}.jpg`);
          try{await apiRequestForm(`/api/cars/${encodeURIComponent(savedCarId)}/photos`,upload,{method:carId?'PUT':'POST'})}catch(error){photoError=error}
        }
        if(photoError){console.warn('Car photo upload failed',photoError);toast('Auto je uložené, ale fotku se nepodařilo nahrát. Zkus Uložit znovu; původní fotka zůstala beze změny.');return}
        clearSelectedCarPhoto();
        const cars=await loadCarsFromApi();if(getCurrentUser()!==actor)return;setCars(cars);await refreshClub().catch(error=>console.warn('Club refresh unavailable',error));
        if(getCurrentUser()!==actor)return;
        const resumeReservation=returnToReservationAfterCar,resumePlanner=returnToPlannerAfterCar,selection=carSelectionTarget;carSelectionTarget=null;closeCarModal();renderGarage();onCarSaved({carId:String(savedCarId),resumeReservation,resumePlanner});
        if(selection?.isConnected){selection.value=String(savedCarId);selection.dataset.previousCar=selection.value;selection.dispatchEvent(new Event('change',{bubbles:true}));selection.focus({preventScroll:true})}
        returnToReservationAfterCar=false;
        if(!resumeReservation)toast(carId?(file?'Auto i nová fotka byly aktualizovány.':'Změny auta byly uloženy.'):(file?'Auto i fotka jsou uložené v Můj United.':'Auto je uložené v Můj United.'));
      }catch(error){console.warn('Car upload failed',error);toast(error?.message===IMAGE_ERROR_MESSAGE?IMAGE_ERROR_MESSAGE:error?.status===409?'Profilovou fotku se nepodařilo uložit.':'Uložení se nepodařilo dokončit. Zkontroluj připojení a zkus to znovu.')}
      finally{setButtonBusy(button,false)}
    });
  }

  return {bind,getPrivateCarPhotoUrl,hasPrivateCarPhotoUrl,loadCarsFromApi,openCarModal,renderGarage,reset(){carSelectionTarget=null;closeCarModal();setButtonBusy($('[data-car-submit]'),false);clearCarPhotoObjectUrls()}};
}
