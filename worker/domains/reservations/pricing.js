import { storedStay } from '../../../event-stay.js';
function calculateAccommodationPricing(event, option, peopleCount, attendanceType) {
  const capacityPerUnit = Math.max(1, Number(option.capacity_per_unit || 1));
  const unitCount = Math.ceil(peopleCount / capacityPerUnit);
  const nights = storedStay(attendanceType).nights;
  const unitPriceCzk = Number(option.unit_price_czk || 0);
  const personPriceCzk = Number(option.person_price_czk || 0);
  const beddingFeePerPersonCzk = Number(option.bedding_fee_per_person_czk || 0);
  const cityTaxPerPersonPerNightCzk = Number(option.city_tax_per_person_per_night_czk || 0);
  const baseTotalCzk = unitCount * unitPriceCzk * nights;
  const billedPeople = option.nightly_min_people ? Math.max(peopleCount, unitCount * option.nightly_min_people) : peopleCount;
  const personTotalCzk = billedPeople * personPriceCzk * (option.nightly_min_people ? nights : 1);
  const beddingTotalCzk = peopleCount * beddingFeePerPersonCzk;
  const cityTaxTotalCzk = peopleCount * nights * cityTaxPerPersonPerNightCzk;
  return {
    unitCount,
    nights,
    unitPriceCzk,
    personPriceCzk,
    beddingFeePerPersonCzk,
    cityTaxPerPersonPerNightCzk,
    baseTotalCzk,
    personTotalCzk,
    beddingTotalCzk,
    cityTaxTotalCzk,
    totalCzk: baseTotalCzk + personTotalCzk + beddingTotalCzk + cityTaxTotalCzk,
  };
}

function mapAccommodationSnapshot(row) {
  if (!row?.accommodation_option_id) return null;
  return {
    ...(row.private_purchase_total_czk!=null?{purchaseTotalCzk:row.private_purchase_total_czk}:{}),
    optionId: row.accommodation_option_id,
    optionName: row.accommodation_option_name || "",
    kind: row.accommodation_option_kind || "",
    capacityPerUnit: Number(row.accommodation_capacity_per_unit || Math.ceil(Number(row.accommodation_people_count || 0) / Math.max(1, Number(row.accommodation_unit_count || 1))) || 1),
    peopleCount: Number(row.accommodation_people_count || 0),
    unitCount: Number(row.accommodation_unit_count || 0),
    unitPriceCzk: Number(row.accommodation_unit_price_czk || 0),
    personPriceCzk: Number(row.accommodation_person_price_czk || 0),
    beddingFeePerPersonCzk: Number(row.accommodation_bedding_fee_czk || 0),
    cityTaxPerPersonPerNightCzk: Number(row.accommodation_city_tax_czk || 0),
    nights: Number(row.accommodation_nights || 0),
    baseTotalCzk: Number(row.accommodation_base_total_czk || 0),
    personTotalCzk: Number(row.accommodation_person_total_czk || 0),
    beddingTotalCzk: Number(row.accommodation_bedding_total_czk || 0),
    cityTaxTotalCzk: Number(row.accommodation_city_tax_total_czk || 0),
    totalCzk: Number(row.accommodation_total_czk || 0),
    visual: row.accommodation_visual || { hasCustomPhoto: false, imageUrl: null, version: null },
  };
}

// Compare the most uneven valid split with the lowest billable occupancy.
export function ambiguousOccupancy(option,people){
  const max=Number(option.capacity_per_unit),minimum=Number(option.nightly_min_people)||0;
  if(!minimum || max<=minimum || people<=max)return false;
  const units=Math.ceil(people/max),last=people-(units-1)*max;
  return (units-1)*max+Math.max(minimum,last)>Math.max(people,units*minimum);
}
export { calculateAccommodationPricing, mapAccommodationSnapshot };
