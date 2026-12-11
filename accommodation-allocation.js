// A confirmed offer divides guests evenly. Persisted peopleCount and unitCount
// determine the same distribution after reload, independent of later inventory edits.
export function allocateGuests(people,units){
  if(!Number.isInteger(people)||!Number.isInteger(units)||people<1||units<1||units>people)return [];
  return Array.from({length:units},(_,i)=>Math.floor(people/units)+(i<people%units?1:0));
}
export function allocationLabel(people,units){
  return allocateGuests(people,units).map((count,index)=>`Jednotka ${index+1}: ${count} ${count===1?'osoba':count<5?'osoby':'osob'}`).join(' · ');
}

export function offeredAccommodation(eventId,option){
 if(eventId!=='united-2027')return true;
 return option.kind==='cabin'&&(option.id==='united-2027-brick'||['Zděná chatka','Chatka zděná'].includes(option.name))
   ||option.kind==='apartment'&&(option.id==='united-2027-apartment'||option.name==='Hotelový apartmán');
}
