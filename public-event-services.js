import {campCharge,contactMarkup} from './reservation-services.js?v=20261203-services1';

document.querySelector('.info-contact')?.insertAdjacentHTML('beforeend',contactMarkup());
function showCampPayment(){
  const note=document.querySelector('[data-tent-people]');
  if(note)note.textContent=campCharge(Number(note.dataset.tentPeople),Number(note.dataset.tentNights));
}
document.addEventListener('e36:planner',showCampPayment);
showCampPayment();
