// Display only. The server chooses the current rate and saves the price of each booking.
const early=500,regular=600,onsite=800;
const earlyPeriod='do 31. 1. 2027',regularPeriod='od 1. 2. 2027';
const price=amount=>amount.toLocaleString('cs-CZ')+' Kč';
const isUnitedTariff=event=>event?.id==='united-2027'&&Number(event.year)===2027&&[early,regular].includes(event.admissionRegisteredCzk);

export function admissionInfoMarkup(event,reservation=null){
  const amount=reservation?reservation.admissionCzk:event?.admissionRegisteredCzk;
  if(!Number.isSafeInteger(amount)||amount<0)return '';
  const label=`Vjezd za auto <strong>${price(amount)}</strong>`;
  if(reservation||!isUnitedTariff(event))return `<div class="planner-admission">${label}</div>`;
  const period=amount===early?earlyPeriod:regularPeriod;
  const next=amount===early?`Od 1. 2. 2027 stojí vjezd ${price(regular)}. `:'';
  return `<details class="planner-admission">
    <summary><span>${label} <span class="planner-admission-period">${period}</span></span></summary>
    <div>${next}Na místě bez registrace zaplatíš ${price(onsite)}. Cena platí za celé auto bez ohledu na počet lidí.</div>
  </details>`;
}

const car=`<svg viewBox="0 0 64 36" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
  <path d="M9 14 15 4Q32 1 49 4L55 14M8 14l-5-1v-3h5m48 0h5v3l-5 1M9 14q23-2 46 0l4 4v11H5V18zM5 25h54M7 29v4h7v-4m36 0v4h7v-4M25 17h5v5h-4zM34 17h5l-1 5h-4z"/>
  <circle cx="13" cy="19.5" r="2.4"/><circle cx="20" cy="19.5" r="2.4"/><circle cx="44" cy="19.5" r="2.4"/><circle cx="51" cy="19.5" r="2.4"/>
</svg>`;

export function memberAdmissionMarkup(event){
  const current=event?.admissionRegisteredCzk;
  if(!Number.isSafeInteger(current)||current<=0)return '';
  if(!isUnitedTariff(event))return `<div class="admission-single">Vjezd za auto <strong>${price(current)}</strong></div>`;
  const rate=(amount,caption)=>{
    const active=amount===current;
    const expired=amount===early&&!active;
    return `<div class="admission-rate"${active?' aria-current="true"':''}>
      <div>${expired?`<s>${price(amount)}</s>`:`<strong>${price(amount)}</strong>`}${active?'<span class="admission-now">Nyní</span>':''}</div>
      <span>${caption}</span>
    </div>`;
  };
  return `<div class="admission-strip" role="group" aria-label="Vjezd za auto">
    <div class="admission-label">${car}<div><strong>Vjezd za auto</strong><span>Včetně celé posádky</span></div></div>
    ${rate(early,earlyPeriod)}
    ${rate(regular,regularPeriod)}
    ${rate(onsite,'Na místě bez registrace')}
  </div>`;
}
