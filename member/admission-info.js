// Display only. The server chooses the current rate and saves the price of each booking.
export function admissionInfoMarkup(event,reservation=null){
  const amount=reservation?reservation.admissionCzk:event?.admissionRegisteredCzk;
  if(!Number.isSafeInteger(amount)||amount<0)return '';
  const label=`Vjezd za auto <strong>${amount.toLocaleString('cs-CZ')} Kč</strong>`;
  if(reservation||event?.id!=='united-2027'||Number(event.year)!==2027||![500,600].includes(amount)){
    return `<div class="planner-admission">${label}</div>`;
  }
  const early=amount===500;
  const period=early?'do 31. 1. 2027':'od 1. 2. 2027';
  const next=early?'Od 1. 2. 2027 stojí vjezd 600 Kč. ':'';
  return `<details class="planner-admission">
    <summary><span>${label} <span class="planner-admission-period">${period}</span></span></summary>
    <div>${next}Na místě bez registrace zaplatíš 800 Kč. Cena platí za celé auto bez ohledu na počet lidí.</div>
  </details>`;
}
