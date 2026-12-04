# Nation coverage (England / Wales / Scotland / Northern Ireland)

Source of truth: `web/lib/cases/nation.ts`. Import it from anywhere (client-safe).

## The type

```ts
import type { Nation, NationCoverage } from "@/lib/cases/nation";

type Nation = "england" | "wales" | "scotland" | "northern_ireland";
type NationCoverage = readonly Nation[];   // nations whose residents the resource can help
```

Shortcuts: `ALL_NATIONS`, `ENGLAND_WALES`, `GREAT_BRITAIN`.

## Tagging a resource

Add an optional `nations` field to any service/resource object (`FreeServiceLead`,
`ActionPlanFreeService`, `GuideService`, signposting JSON entries, …):

```ts
{ id: "shelter", name: "Shelter England", url: "...", nations: ["england"] }
{ id: "acas",    name: "ACAS",            url: "...", nations: ["england", "wales", "scotland"] }  // GB
{ id: "sheltercymru", ..., nations: ["wales"] }
```

For JSON data use the same strings: `"nations": ["england", "wales"]`.

### Default
`nations` omitted → `coverageOf()` first tries the legacy name/URL rules in
`lib/coherence/serviceCoverage.ts`; if none match, the resource is **UK-wide**
(`DEFAULT_NATION_COVERAGE = ALL_NATIONS`). So an untagged resource is never hidden
by accident, but an imported England-only charity **must** be tagged or it will be
shown to Scottish and NI users.

Guidance when importing from the Pro Bono guides:
* England & Wales guide entries → `["england", "wales"]` unless the org says otherwise
* Wales guide → `["wales"]`; Scotland guide → `["scotland"]`
* Run by a UK-wide body that also serves NI → `ALL_NATIONS`
* Great Britain only (Acas, National Debtline) → `GREAT_BRITAIN`

## Helpers

| Function | Use |
|---|---|
| `coversNation(item, nation)` | boolean; `nation` null → true |
| `filterByNation(items, nation)` | hide resources that don't cover the user's nation |
| `orderForNation(items, nation)` | Welsh/Scottish/NI-specific first (stable) |
| `coverageOf(item)` | resolved coverage (field → rules → UK-wide) |
| `resolveNation({ explicit, location, story })` | user's nation + how we know it |
| `nationFromPostcode("CF10 1EP")` | postcode / outward code → nation |
| `nationNotice(nation)` | Scotland / NI notice with alternative links |

## Where the user's nation is stored

`profileAnswers.nation` (+ `profileAnswers.nationSource`) on the case, surfaced as
`CaseRecord.nation`. No DB migration (it lives in the existing `profile_answers`
JSON). `profileAnswers.ukNation` is a deprecated mirror; read with
`nationFromAnswers(answers)`.
