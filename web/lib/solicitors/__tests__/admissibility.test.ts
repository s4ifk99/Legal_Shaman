/** Run with: npx tsx --test lib/solicitors/__tests__/admissibility.test.ts */
import { describe, test } from "node:test";
import assert from "node:assert";
import {
  dedupeBy,
  firmDedupeKey,
  isAdmissibleSraFirm,
  isSraAuthorised,
  normaliseFirmName,
} from "../admissibility";

const firm = (over: Record<string, unknown> = {}) => ({
  title: "CVG Family Law Ltd",
  country: "England",
  practiceAreas: ["Family Law"],
  searchText: "CVG Family Law Ltd\n8007597\n07984782713\ncora@x.com\nhttps://x.com\nYES\n89 High Street, Tunbridge Wells, Kent, TN1 1yg, England\nFamily / Matrimonial",
  ...over,
});

describe("SRA firm admissibility", () => {
  test("authorised UK law firm with a practice area is kept", () => {
    assert.equal(isAdmissibleSraFirm(firm()), true);
  });

  test("non-law entity tagged 'Employment Law' (Alderney Gambling Control Commission) is dropped", () => {
    const alderney = firm({
      title: "ALDERNEY GAMBLING CONTROL COMMISSION",
      country: "Guernsey",
      practiceAreas: ["Employment Law"],
      searchText: "ALDERNEY GAMBLING CONTROL COMMISSION\n470319\n01481825500\nhttps://www.gamblingcontrol.org\nSt. Annes House, ALDERNEY, GUERNSEY, GY9 3TB, Guernsey",
    });
    assert.equal(isAdmissibleSraFirm(alderney), false);
  });

  test("not authorised (no YES line) → dropped even with practice areas", () => {
    const d = firm({ title: "Linton Park plc", searchText: "Linton Park plc\n12345\nSomewhere, England" });
    assert.equal(isSraAuthorised(d), false);
    assert.equal(isAdmissibleSraFirm(d), false);
  });

  test("a firm whose address happens to contain YES text is not mistaken for authorised", () => {
    assert.equal(isSraAuthorised(firm({ searchText: "Acme\nYES Street, London" })), false);
  });

  test("overseas, regulators and in-house bodies are dropped", () => {
    assert.equal(isAdmissibleSraFirm(firm({ country: "Hong Kong" })), false);
    assert.equal(isAdmissibleSraFirm(firm({ title: "Crown Prosecution Service" })), false);
    assert.equal(isAdmissibleSraFirm(firm({ title: "NHS North East London CCG" })), false);
    assert.equal(isAdmissibleSraFirm(firm({ title: "Kent County Council Legal Services" })), false);
  });

  test("no declared practice area → dropped", () => {
    assert.equal(isAdmissibleSraFirm(firm({ practiceAreas: [] })), false);
  });
});

describe("dedupe", () => {
  test("name variants at the same postcode district collapse", () => {
    assert.equal(normaliseFirmName("Good Law Project Limited"), normaliseFirmName("GOOD LAW PROJECT"));
    assert.equal(firmDedupeKey("Good Law Project Limited", "TN15 0EG"), firmDedupeKey("Good Law Project", "TN15 0AB"));
    assert.notEqual(firmDedupeKey("Good Law Project", "TN15 0EG"), firmDedupeKey("Good Law Project", "SW1A 1AA"));
  });
  test("dedupeBy keeps first and honours any shared key", () => {
    const rows = [
      { id: "a", k: ["x"] },
      { id: "b", k: ["y", "x"] },
      { id: "c", k: ["z"] },
    ];
    assert.deepEqual(
      dedupeBy(rows, (r) => r.k).map((r) => r.id),
      ["a", "c"],
    );
  });
});
