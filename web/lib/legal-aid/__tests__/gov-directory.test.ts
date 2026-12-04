/** Run with: npm run test:legal-aid-import  (tsx --test lib/legal-aid/__tests__/gov-directory.test.ts) */
import { describe, test } from "node:test";
import assert from "node:assert";
import { crc32, deflateRawSync } from "node:zlib";
import {
  canonicalCategory,
  contentHash,
  dateFromFilename,
  discoverLatestFile,
  parseDirectoryWorkbook,
  pickNewestXlsx,
  providerToListings,
  slugify,
  subcategoriesFor,
} from "../gov-directory";
import { readXlsx } from "../xlsx-reader";
import { mapGovCategoryToADL } from "../../legalAidMapping";

// ---- minimal xlsx writer (zip with deflate) -------------------------------------------------
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const colName = (i: number) => String.fromCharCode(65 + i);

function sheetXml(rows: Array<Array<string | number | null>>, shared: string[]): string {
  const body = rows
    .map((r, ri) => {
      const cells = r
        .map((v, ci) => {
          if (v === null || v === "") return "";
          const ref = `${colName(ci)}${ri + 1}`;
          if (typeof v === "number") return `<c r="${ref}"><v>${v}</v></c>`;
          if (ri === 1 && ci === 1 && v.startsWith("=")) return `<c r="${ref}" t="str"><f>${esc(v.slice(1))}</f><v>cached</v></c>`;
          let idx = shared.indexOf(v);
          if (idx < 0) idx = shared.push(v) - 1;
          return `<c r="${ref}" t="s"><v>${idx}</v></c>`;
        })
        .join("");
      return `<row r="${ri + 1}">${cells}</row>`;
    })
    .join("");
  return `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`;
}

function zip(files: Record<string, string>): Buffer {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content, "utf8");
    const comp = deflateRawSync(data);
    const nameBuf = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    parts.push(local, nameBuf, comp);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(8, 10);
    c.writeUInt32LE(crc32(data), 16);
    c.writeUInt32LE(comp.length, 20);
    c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(nameBuf.length, 28);
    c.writeUInt32LE(offset, 42);
    central.push(c, nameBuf);
    offset += local.length + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(central.length / 2, 8);
  eocd.writeUInt16LE(central.length / 2, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, eocd]);
}

function buildXlsx(sheets: Array<{ name: string; rows: Array<Array<string | number | null>> }>): Buffer {
  const shared: string[] = [];
  const files: Record<string, string> = {};
  sheets.forEach((s, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(s.rows, shared)));
  files["xl/sharedStrings.xml"] = `<sst>${shared.map((t) => `<si><t>${esc(t)}</t></si>`).join("")}</sst>`;
  files["xl/workbook.xml"] = `<workbook xmlns:r="x"><sheets>${sheets
    .map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join("")}</sheets></workbook>`;
  files["xl/_rels/workbook.xml.rels"] = `<Relationships>${sheets
    .map((_, i) => `<Relationship Id="rId${i + 1}" Type="x" Target="worksheets/sheet${i + 1}.xml"/>`)
    .join("")}</Relationships>`;
  return zip(files);
}

// ---- synthetic directory ------------------------------------------------------------------
const CATS = ["Crime", "Prison Law", "Actions againt the Police", "Clinical Negligence", "Community Care", "Debt", "Discrimination", "Education", "Mediation", "Housing", "Housing Loss Prevention Advice Service", "Immigration Asylum", "Family", "Mental Health", "Modern Slavery", "Public Law", "Welfare Benefits"];

function summaryRows(): Array<Array<string | number | null>> {
  const header = [null, "Firm Name", "Address Line 1", "Address Line 2", "Address Line 3", "City", "County", "Postcode", "Telephone Number", ...CATS];
  const rows: Array<Array<string | number | null>> = [
    [null, "Summary of List of provider offices location and categories of law held."],
    [null, "Date Refreshed: 04/11/2026"],
    [],
    [],
    [],
    header,
  ];
  const yes = (names: string[]) => CATS.map((c) => (names.includes(c) ? "Yes" : ""));
  rows.push([null, "Alpha Law LTD", "1 High St", "", "", "Tunbridge Wells", "Kent", "TN1 1AA", "01892 111 222", ...yes(["Family", "Mediation"])]);
  // duplicate row for same office: categories must merge
  rows.push([null, "Alpha Law LTD", "1 High Street", "", "", "Tunbridge Wells", "Kent", "tn1 1aa", "01892 111 222", ...yes(["Immigration Asylum", "Public Law"])]);
  rows.push([null, "Police Actions LLP", "2 Low Rd", "", "", "Leeds", "", "LS1 1AA", "0113 111 222", ...yes(["Actions againt the Police", "Discrimination", "Modern Slavery"])]);
  rows.push([null, "@Beta Solicitors", "3 Mid Rd", "(Blank)", "", "Cardiff", "", "CF10 1AA", "029 2000 0000", ...yes(["Crime", "Prison Law", "Housing", "Housing Loss Prevention Advice Service", "Debt"])]);
  for (let i = 0; i < 1100; i++) {
    rows.push([null, `Filler Firm ${i}`, `${i} Road`, "", "", "Town", "", `AB${(i % 90) + 10} ${(i % 9) + 1}XY`, `0100 ${i}`, ...yes(["Family"])]);
  }
  return rows;
}

const WORKBOOK = buildXlsx([
  { name: "About the data", rows: [[null, "Directory of providers about the data"]] },
  { name: "Summary", rows: summaryRows() },
  {
    name: "Housing Loss Prevention Advice",
    rows: [
      [null, "2024 HLPAS"],
      [null, "=Summary!B2"],
      [],
      [null, "Provider Name", "Scheme", "In court", "ELA", "Address Line 1", "Address Line 2", "Address Line 3", "Postcode", "Telephone Number"],
      [null, "Gamma Housing", "HLPAS - X", 1, 2, "9 Hlpas Way", "", "", "DL3 7RX", "01325 000 000"],
      [null, "Beta Solicitors", "HLPAS - Y", 1, 2, "3 Mid Rd", "", "", "CF10 1AA", "029 2000 0000"],
    ],
  },
  {
    name: "2024 Civil PT & O Presence",
    rows: [
      [null, "PT&O"],
      [null, "=Summary!B2"],
      [],
      [],
      [null, "Provider Name", "Category of Law", "Part-time or Outreach Indicator", "Part-time or Outreach Loc Address Line1", "Part-time or Outreach Loc Address Line2", "Part-time or Outreach Loc Address Line3", "Part-time or Outreach Loc Postcode"],
      [null, "Beta Solicitors", "Debt", "Outreach Location", "5 Norman Way", "Melton", "(Blank)", "LE13 1JE"],
      [null, "Beta Solicitors", "Housing Loss Prevention Advice (In court location)", "Outreach Location", "County Court", "", "", "CF10 1ET"],
      [null, "Beta Solicitors", "Debt", "Outreach Location", "3 Mid Rd", "", "", "CF10 1AA"], // same as office -> skipped
    ],
  },
  {
    name: "2024 Mediation Outreach",
    rows: [
      [null, "Mediation"],
      [null, "=Summary!B2"],
      [],
      [],
      [null, "Provider Name", "Address Line 1", "Address Line 2", "Address Line 3", "City", "Postcode", "Outreach Location Address1", "Outreach Location Address2", "Outreach Location Address3", "Outreach Location Post Code"],
      [null, "Alpha Law LTD", "1 High St", "", "", "Tunbridge Wells", "TN1 1AA", "Hope Centre", "Church Rd", "Sevenoaks", "TN13 1AA"],
      [null, "Alpha Law LTD", "1 High St", "", "", "Tunbridge Wells", "TN1 1AA", "Another Hall", "", "", ""], // no postcode: skipped
    ],
  },
]);

describe("xlsx reader", () => {
  test("reads sheets, shared strings, sparse cells and cached formulas", () => {
    const wb = readXlsx(WORKBOOK);
    assert.deepStrictEqual(wb.sheets.map((s) => s.name), ["About the data", "Summary", "Housing Loss Prevention Advice", "2024 Civil PT & O Presence", "2024 Mediation Outreach"]);
    const summary = wb.sheets[1]!.rows;
    assert.equal(summary[1]![1], "Date Refreshed: 04/11/2026");
    assert.equal(summary[5]![1], "Firm Name");
    assert.equal(summary[2]!.length, 0);
  });
  test("rejects non-xlsx input", () => {
    assert.throws(() => readXlsx(Buffer.from("not a zip file at all, definitely")), /Not a zip/);
  });
});

describe("source discovery", () => {
  test("filename dates and newest pick", () => {
    assert.equal(dateFromFilename("261104_Directory_of_provider_GOV.UK_v3.xlsx"), "2026-11-04");
    assert.equal(dateFromFilename("Directory.xlsx"), null);
    const urls = [
      "https://assets.publishing.service.gov.uk/media/a/260915_Directory_of_provider_GOV.UK_v3.xlsx",
      "https://assets.publishing.service.gov.uk/media/c/270102_Directory_of_provider_GOV.UK_v3.xlsx",
      "https://assets.publishing.service.gov.uk/media/b/261104_Directory_of_provider_GOV.UK_v3.xlsx",
      "https://assets.publishing.service.gov.uk/media/d/guidance.pdf",
    ];
    assert.match(pickNewestXlsx(urls)!, /270102_/);
    assert.equal(pickNewestXlsx(["https://x/y.pdf"]), null);
  });
  test("discovers via the content API, falls back to scraping the page", async () => {
    const api = async () =>
      new Response(JSON.stringify({ public_updated_at: "2026-11-04T16:11:52+00:00", details: { attachments: [{ url: "https://assets.publishing.service.gov.uk/media/z/261104_Directory.xlsx" }] } }), { status: 200 });
    const r1 = await discoverLatestFile(api as unknown as typeof fetch);
    assert.equal(r1.via, "content-api");
    assert.equal(r1.filename, "261104_Directory.xlsx");

    const html = async (u: unknown) =>
      String(u).includes("/api/content")
        ? new Response("nope", { status: 500 })
        : new Response(`<a href="/media/q/271201_Directory.xlsx?x=1&amp;y=2">file</a><a href="/media/q/261104_Directory.xlsx">old</a>`, { status: 200 });
    const r2 = await discoverLatestFile(html as unknown as typeof fetch);
    assert.equal(r2.via, "html");
    assert.match(r2.url, /271201_Directory\.xlsx\?x=1&y=2$/);

    const dead = async () => new Response("x", { status: 500 });
    await assert.rejects(() => discoverLatestFile(dead as unknown as typeof fetch), /Could not discover/);
  });
});

describe("category mapping (human-rights bundling fix)", () => {
  const cases: Array<[string, string]> = [
    ["Crime", "criminal-defence"],
    ["Prison Law", "criminal-defence"],
    ["Family", "family-law"],
    ["Mediation", "family-mediation"],
    ["Family Mediation", "family-mediation"],
    ["Immigration Asylum", "immigration-asylum"],
    ["Immigration", "immigration-asylum"],
    ["Discrimination", "discrimination"],
    ["Public Law", "judicial-review"],
    ["Modern Slavery", "modern-slavery"],
    ["Community Care", "community-care"],
    ["Clinical Negligence", "clinical-negligence"],
    ["Debt", "debt-management"],
    ["Education", "education-law"],
    ["Housing", "housing-homelessness"],
    ["Housing Loss Prevention Advice Service", "housing-homelessness"],
    ["Mental Health", "mental-health-law"],
    ["Welfare Benefits", "benefits-appeals"],
    ["Actions against the Police", "human-rights"],
  ];
  for (const [label, slug] of cases) {
    test(`${label} -> ${slug}`, () => assert.equal(mapGovCategoryToADL(canonicalCategory(label)).subcategorySlug, slug));
  }
  test("typo label canonicalised", () => assert.equal(canonicalCategory("Actions againt the Police"), "Actions against the Police"));
});

describe("directory parsing", () => {
  const parsed = parseDirectoryWorkbook(readXlsx(WORKBOOK));
  const byKey = new Map(parsed.providers.map((p) => [p.key, p]));

  test("edition date comes from the workbook", () => assert.equal(parsed.refreshedOn, "2026-11-04"));

  test("merges duplicate office rows and normalises postcode/name", () => {
    const alpha = byKey.get("alpha-law-ltd-tn1-1aa")!;
    assert.ok(alpha);
    assert.deepStrictEqual([...alpha.govCategories].sort(), ["Family", "Immigration Asylum", "Mediation", "Public Law"]);
    assert.equal(alpha.postcode, "TN1 1AA");
    assert.equal(alpha.phone, "01892 111 222");
    assert.equal(alpha.city, "Tunbridge Wells");
    assert.ok(byKey.get("beta-solicitors-cf10-1aa"), "leading @ stripped from name");
  });

  test("a provider with several areas yields one listing per subcategory, never human-rights for family/immigration", () => {
    const alpha = byKey.get("alpha-law-ltd-tn1-1aa")!;
    const slugs = subcategoriesFor(alpha).map((s) => s.slug).sort();
    assert.deepStrictEqual(slugs, ["family-law", "family-mediation", "immigration-asylum", "judicial-review"]);
    const listings = providerToListings(alpha, "November 2026");
    assert.ok(listings.every((l) => l.isLegalAid && l.phone === "01892 111 222" && l.postcode === "TN1 1AA"));
    assert.ok(listings.find((l) => l.id === "alpha-law-ltd-tn1-1aa-family-law"), "legacy <name>-<postcode>-<subcategory> id scheme");
    assert.ok(!listings.some((l) => l.subcategory === "human-rights"));
  });

  test("police/discrimination/modern slavery map to their own categories", () => {
    const p = byKey.get("police-actions-llp-ls1-1aa")!;
    assert.deepStrictEqual(subcategoriesFor(p).map((s) => s.slug).sort(), ["discrimination", "human-rights", "modern-slavery"]);
  });

  test("HLPAS sheet adds offices missing from Summary but not duplicates", () => {
    assert.ok(byKey.get("gamma-housing-dl3-7rx"));
    assert.equal(parsed.stats.hlpasOnlyOffices, 1);
  });

  test("outreach locations: phone borrowed from main office, placeholders stripped, same-postcode and postcode-less rows skipped", () => {
    const outreach = parsed.providers.filter((p) => p.kind === "outreach");
    assert.equal(outreach.length, 3);
    const med = outreach.find((p) => p.postcode === "TN13 1AA")!;
    assert.equal(med.phone, "01892 111 222");
    assert.deepStrictEqual(med.govCategories, ["Mediation"]);
    assert.equal(med.parentKey, "alpha-law-ltd-tn1-1aa");
    const debt = outreach.find((p) => p.postcode === "LE13 1JE")!;
    assert.deepStrictEqual(debt.addressLines, ["5 Norman Way", "Melton"]);
    assert.equal(debt.phone, "029 2000 0000");
    const court = outreach.find((p) => p.postcode === "CF10 1ET")!;
    assert.deepStrictEqual(subcategoriesFor(court).map((s) => s.slug), ["housing-homelessness"]);
    assert.equal(parsed.stats.skippedNoPostcode, 1);
  });

  test("offices-only mode drops outreach sheets", () => {
    const offices = parseDirectoryWorkbook(readXlsx(WORKBOOK), { includeOutreach: false });
    assert.equal(offices.providers.filter((p) => p.kind === "outreach").length, 0);
  });

  test("content hash is stable and changes with phone or categories", () => {
    const a = byKey.get("alpha-law-ltd-tn1-1aa")!;
    assert.equal(contentHash(a), contentHash({ ...a }));
    assert.notEqual(contentHash(a), contentHash({ ...a, phone: "0" }));
    assert.notEqual(contentHash(a), contentHash({ ...a, govCategories: ["Family"] }));
  });

  test("refuses a workbook whose layout changed", () => {
    assert.throws(() => parseDirectoryWorkbook(readXlsx(buildXlsx([{ name: "Other", rows: [[null, "x"]] }]))), /no 'Summary' sheet/);
    assert.throws(
      () => parseDirectoryWorkbook(readXlsx(buildXlsx([{ name: "Summary", rows: [[null, "Nothing useful"]] }]))),
      /'Firm Name' header not found/,
    );
  });

  test("slugify matches the legacy python scheme", () => {
    assert.equal(slugify("A & B Law, LTD"), "a-and-b-law-ltd");
    assert.equal(slugify("B3 1TR"), "b3-1tr");
  });
});
