import type { PlaceStage } from '../components/city/cityLayout';

export type DistrictBuildingType = 'observatory' | 'house' | 'office' | 'lab' | 'inspection-hall';

export const DISTRICT_BUILDING_TYPE: Record<PlaceStage, DistrictBuildingType> = {
  analysis: 'observatory',
  tasks: 'house',
  solutions: 'office',
  tests: 'lab',
  validation: 'inspection-hall',
};

export function districtBuildingType(stage: PlaceStage): DistrictBuildingType {
  return DISTRICT_BUILDING_TYPE[stage];
}

export function assignDistrictBuildings<T>(stage: PlaceStage, items: readonly T[]): Array<{ item: T; placeKind: DistrictBuildingType }> {
  const placeKind = districtBuildingType(stage);
  return items.map((item) => ({ item, placeKind }));
}
