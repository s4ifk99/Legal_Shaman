export * from "@/lib/notaries-public/types";
export * from "@/lib/notaries-public/services";
export { NOTARY_OFFICIAL_REGISTERS } from "@/lib/notaries-public/registers";
export {
  getNotariesPublicDataset,
  getNotariesPublicListings,
  getNotariesPublicServices,
  getNotariesPublicTowns,
  hasLocalNotariesPublicListings,
} from "@/lib/notaries-public/dataset";
export { searchNotariesPublic } from "@/lib/notaries-public/search";
