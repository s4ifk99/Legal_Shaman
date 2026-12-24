import assert from "node:assert/strict";
import { test } from "node:test";
import {
  filterListingsByLocation,
  matchesListingLocation,
} from "@/lib/search/location-filter";

test("matchesListingLocation matches city, address, and postcode", () => {
  const listing = {
    businessName: "Access Mediation Direct",
    city: "",
    address: "Edgbaston Birmingham",
    postcode: "B15 2UZ",
  };
  assert.equal(matchesListingLocation(listing, "Birmingham"), true);
  assert.equal(matchesListingLocation(listing, "B15"), true);
  assert.equal(matchesListingLocation(listing, "Manchester"), false);
});

test("filterListingsByLocation keeps Greater London boroughs for London", () => {
  const rows = [
    { businessName: "A", city: "Camden", address: "", postcode: "NW1 1AA" },
    { businessName: "B", city: "Leeds", address: "", postcode: "LS1 1AA" },
  ];
  const filtered = filterListingsByLocation(rows, "London");
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0]?.businessName, "A");
});
