export * from "@/lib/direct-access/types";
export * from "@/lib/direct-access/practice-areas";
export {
  getDirectAccessDataset,
  getDirectAccessAreas,
  getDirectAccessTowns,
  getDirectAccessBarristers,
  listingForBarrister,
} from "@/lib/direct-access/dataset";
export { searchDirectAccessBarristers } from "@/lib/direct-access/search";
export {
  matchDirectAccessBarristers,
  type MatchDirectAccessInput,
} from "@/lib/direct-access/match";
export { matchDirectAccessBarristersClient } from "@/lib/direct-access/client-match";
