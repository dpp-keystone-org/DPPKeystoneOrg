# Design Doc: 2026-12-02 Tyre Sector Support (Ontology, Context & Schema)

## Summary
Introduce draft DPP Keystone `v3` support for the **tyre** sector (ontology, JSON-LD `@context`, conditional JSON Schema, SHACL validation, fictional example DPP, and tests), grounded in EU Regulation (EU) 2020/740 (EPREL tyre labelling), UN Regulation No 117, Regulation (EU) 2024/1257 (Euro 7 abrasion), and the June 2026 ESPR tyres preparatory study (non-adopted draft).

## Source Inputs
*   Local draft domain model (Turtle): `docs/sensitive/tyres/tyre_domain_model.txt` *(reference only — do not copy non-public, vendor-specific, or copyrighted text into public CC0 artifacts)*.
*   GS1 public example tyre DPP (EPREL + draft ESPR): `https://dpp.datagraphs.io/0EF25KTW9EN7KMY4DBN6` (local snapshot at `docs/sensitive/tyres/view-source_https___dpp.datagraphs.io_0EF25KTW9EN7KMY4DBN6.html`; static HTML rendered directly from the same domain model as `tyre_domain_model.txt`, no embedded JSON-LD/RDFa/scripts).
*   Real EPREL tyre API response, product sheet & web page (prefer aligning closer to EPREL where it differs from `tyre_domain_model.txt`):
    *   `docs/sensitive/tyres/Tyre_2885321.json` (C1 tyre public API JSON)
    *   `docs/sensitive/tyres/Fiche_2885321_EN.pdf` (official Annex III Product Information Sheet PDF)
    *   `docs/sensitive/tyres/EPREL Tyre.html` (EPREL public web screen)
*   Consolidated EU Tyre Labelling Regulation (EU) 2020/740 (`CELEX:32020R0740`, ELI `https://eur-lex.europa.eu/eli/reg/2020/740/2020-06-05/eng`): `docs/sensitive/tyres/Consolidated TEXT_ 32020R0740 — EN — 05.06.2020.html`.
*   Additional ESPR preparatory study / Euro 7 / retread references *(if provided later)*.

## Session & Safety Guardrails
*   **No autonomous shell execution:** AI agents must NOT run `npm run build`, `npm test`, or other shell commands. Always ask the user to run them and share results.
*   **Stripped ontologies for research:** Always read `src/ontology/v3_stripped/` instead of raw 24-language files; apply edits only to raw `src/ontology/v3/`. Ask the user to run `node scripts/strip-ontology-annotations.mjs` if missing or stale.
*   **English-first authoring + subagent translation:** Author all new ontology `rdfs:label`, `rdfs:comment`, `dcterms:title`, and `dcterms:description` entries in English (`en`) first. Delegate 24-language translations and iterative auditor consensus checks to subagents in chunks of `<= 10` terms per `docs/translation-workflow.md`.
*   **Step-by-step refinement:** Pause at the beginning of each `Step` to break it down into agreed, atomic sub-steps before modifying code.
*   **CC0 / licensing hygiene:** Cite public legislation via `dcterms:source` (EUR-Lex `@id` + label) and paid/external standards by identifier only via `dppk:governedBy` (never reproduce standard text).

---

## Implementation Plan (Stub)

### [COMPLETED] Step 0: Source Intake & Architectural Decisions
*   [x] **Step 0.1:** Inspect the GS1 example tyre DPP (`https://dpp.datagraphs.io/0EF25KTW9EN7KMY4DBN6`) via local snapshot (`docs/sensitive/tyres/view-source_https___dpp.datagraphs.io_0EF25KTW9EN7KMY4DBN6.html`) and diff its fields against `docs/sensitive/tyres/tyre_domain_model.txt`.
    *   *Result:* Static server-rendered HTML with no embedded JSON-LD/RDFa/microdata or scripts; directly rendered from `tyre_domain_model.txt` as a fictional C3 truck/bus tyre (`315/80 R 22.5 156/150 L`). Adds no new schema properties beyond `tyre_domain_model.txt`, but clarifies concrete formats/enums (`loadCapacityIndex` dual rating `"156/150"`, `sizeDesignation` `"315/80 R 22.5"`, `rollingResistanceCoefficient` in `N/kN`, `externalRollingNoise` in `dB`, `silicaContent` rendered qualitatively as `"poor"`, `socCategory` includes `"Other"`, `eventType` adds `"Placed on market"`, `textileClass` includes `"Nylon"`, EPD cites `EN 15804` + `ISO 14025` with `A1`–`A3` populated). Euro 7 abrasion, retread geometry, bio-based content, visibility tiers, and lifecycle event signatures are not populated in the example.

<<Investigation results: New Details & Quirks Surfaced by the Snapshot
Qualitatively typed silicaContent (surprise): The Turtle comment implied a numeric concentration (value + unit), whereas the rendered passport displays poor (a qualitative rating, likely silica-rich vs. silica-poor for recycling/pyrolysis). Worth verifying against the ESPR preparatory study before locking its datatype.
Dual-fitment loadCapacityIndex: Rendered as 156/150 (315/80 R 22.5 156/150 L), confirming loadCapacityIndex must stay a string (not an integer) to support C2/C3 single/dual ratings, and sizeDesignation includes spaces and decimal rim diameters (22.5).
UPI structure: Uses a GS1 Digital Link combining GTIN (01), batch/lot (10), and serial (21): https://id.gs1.org/01/07609999479885/10/2024-03-B12/21/NL-C3-004281.
Additional enum / value clues (DOM + CSS):
Lifecycle eventType: Adds Placed on market (not listed in the Turtle comment!) alongside Retread, Repair, Damage, and End of life (inferred from CSS classes .ev-placed-on-market, .ev-retread, .ev-repair, .ev-damage, .ev-end-of-life).
lifecycleState: Active (CSS also has .chip.eol for end-of-life).
socCategory: Includes Other (used on 6PPD, CAS 793-24-8, EC 212-344-0, concentration band 1-5%, location in the tread), beyond just SVHC / CLP harmonised / POP.
textileClass: Includes Nylon (alongside Aramid/Kevlar from the Turtle comment).
materialCategory / certificationScheme: Carbon black (Recovered carbon black, 12% recycled = 8% post-consumer + 4% pre-consumer) and ISCC PLUS (vs. ISCC+ in the Turtle comment).
hindranceType: PU foam (Present, with linked removal PDF).
Boolean Measurement: Natural rubber present uses text yes, while top-level snowTyre / iceGripTyre are boolean (No).
Concrete units:
Rolling resistance coefficient: N/kN (4.8 N/kN, UN Regulation No 117)
External rolling noise: dB (72 dB, class B)
EPD GWP indicators: kg CO2 eq; biogenic carbon (product): kg C
EPD subset actually used: Cites en-15804 and iso-14025, status Published, scope C3 tyre, 315/80 R 22.5, and populates only GWP-total (250), GWP-fossil (244), GWP-biogenic (6.00), Biogenic carbon, product (3.20), and stages A1–A3. The CSS stage styles cover a1–a4, c1–c4, and module-d (omitting a5 and b1–b7).
Adopted ESPR citation: Header cites ESPR (EU) 2024/1781 · Tyre labelling (EU) 2020/740.
HS code format: 4011.20 (with dot separator).
Rendering inspiration: Though not needed for the data model, the page shows a clean 10-section layout (EU tyre label card, stacked post/pre-consumer bar, hindrance flags, lifecycle timeline) we could reference later if Step 9 touches dpp-html-renderer.js.
Still Absent in Both Sources

Even with the HTML snapshot, these remain unspecified/unpopulated:

Euro 7 abrasion (euro7AbrasionClass, euro7AbrasionIndex), mileage, and worn wet grip (UN R117-04)
Retread geometry (buffingRadius, treadWidth, optimalBuffingDepth) and bio-based content
The other composition flags (bromobutylRubberPresent, chlorobutylRubberAbove5Percent, cadmiumLeadInZincOxide), measuredNoiseValue, snowGripTestValue, iceGripTestValue
Access-right / dppk:visibility tiers, cardinality / requiredness, contentSpecificationIds, cryptographic signatures on lifecycle events, numeric EPREL registration ID, and document link metadata (contentType, language, hashes)
Complete authoritative controlled vocabulary lists (e.g., all materialCategory, hindranceType, textileClass, socCategory, concentrationRange, and lifecycleState values)

(Also worth checking if you happen to have the June 2026 ESPR tyres preparatory study slides/spreadsheet — that would nail down requiredness, visibility tiers, enums, and silicaContent type, much like docs/sensitive/textile-espr-methodologies.md did for Textiles.)>>

*   [x] **Step 0.1b:** Inspect real EPREL tyre API response (`Tyre_2885321.json`), Product Information Sheet (`Fiche_2885321_EN.pdf`), EPREL page (`EPREL Tyre.html`), and Regulation (EU) 2020/740 (`Consolidated TEXT_ 32020R0740 — EN — 05.06.2020.html`) and cross-check against `tyre_domain_model.txt`.
    *   *Decision:* Where EPREL and `tyre_domain_model.txt` differ, align closer to **EPREL**.
    *   *Key results:*
        *   EPREL uses **flat, explicit named properties** (matching standard Keystone sector design, not an EAV `Measurement` array).
        *   Reg. (EU) 2020/740 Annex numbering verified: **Annex I** (testing/grading: `RRC` in `N/kN` via UNECE R117 Annex 6 + Annex V alignment; wet grip `G` via R117 Annex 5; noise `N` in `dB(A)` via R117 Annex 3; snow via R117 Annex 7; ice via Part E), **Annex II** (label content/format, UNECE R30/R54), **Annex III** (Product Information Sheet `(a)`–`(j)`), **Annex IV** (promo/website info), **Annex V** (lab alignment, `RRC` displayed to 2 decimals), **Annex VI** (verification tolerances), **Annex VII** (product database: **pt. 1 Public** vs. **pt. 2 Compliance/Authorities**, 5-yr retention per Art. 5(7)).
        *   Explains visibility split: label classes (`A`–`E` / `A`–`C`), integer `externalRollingNoiseValue` (`dB`), `severeSnowTyre`, `iceTyre`, and production start/end `WW/YY` are **Public** (Annex VII pt. 1); raw measured parameters (`RRC`, `G`, test protocols, calculations, equivalent tyre types, precautions) are **Compliance/Authorities** (Annex VII pt. 2 & Art. 4(5)).
        *   Surfaced Reg. 2020/740 & EPREL fields absent from `tyre_domain_model.txt`: `eprelRegistrationNumber` (QR `https://eprel.ec.europa.eu/qr/{id}`), production start/end week & year, `onMarketEndDate`, electronic label & PIS links, `loadCapacityIndicator` (`SL`/`XL`), `loadCapacityIndex2..4` & `speedCategorySymbol2`, decomposed size (`tyreSection`, `aspectRatio`, `rimDiameter`, `tyreDesignation`), complementary fields (`commercialName`, `mudSnow`, `specialUse`, `originalEquipmentMarking`, `unrestrictedMobility`, `axles`, `missions`), customer care service details, and Annex VII pt. 2 compliance fields.
        *   Also caught minor note: the 2020 consolidated text does *not* cite `ISO 19447` or `UN R108`/`R109` (do not attribute those to `32020R0740` without an amending act). Also check any base64-image thresholds (Annex I Part C noise `LV` cutoffs) and `G = G(T) [op] 0,03` against the OJ PDF if formulas are ever needed.
*   [x] **Step 0.2:** Confirm naming & versioning conventions:
    *   Spelling: **Decided — `tyre` / `tyres`** (EU spelling across all repository artifacts).
    *   Target version: **Decided — `v3`** (additive, backward-compatible).
    *   Namespace strategy: **Decided — collision-first.** Author new tyre terms under `dppk:` first so `auditTermCollisions` in `scripts/validate-ontology-integrity.mjs` catches any accidental duplicates against existing terms. Migrate sector-specific tyre terms to `dppk-tyre:` (`https://dpp-keystone.org/spec/{{VERSION}}/terms/tyre#`) in a dedicated follow-up sub-step (Step 3b) once collisions are resolved.
    *   Content specification ID: **Decided — `urn:dpp-keystone:{{VERSION}}:sector:tyre`** (via `getSectorSpecId`).
    *   File location: **Decided — single file `src/ontology/v3/sectors/Tyre.jsonld`** to start.
*   [x] **Step 0.3:** Confirm core modeling style for performance / label / abrasion / retread / composition metrics:
    *   **Decided — Option A (flat, explicit named properties)** on `TyreProduct`, matching both the real EPREL API (`Tyre_2885321.json`) and Keystone's existing sectors.
*   [x] **Step 0.4:** Confirm scope, reuse boundaries & final datatype nuances:
    *   EPD: **Decided — reuse existing Keystone `core/EPD.jsonld`, `dpp-epd.context.jsonld`, and `shared/epd.schema.json` as-is** (optional, mirroring `battery-ev.schema.json`'s `oneOf` with `shared/related-resource.schema.json`).
    *   Scope layers: **Decided — include all 4 layers** in `tyre.schema.json` / `Tyre.jsonld`: (1) Reg. (EU) 2020/740 public label / Annex III / VII pt. 1 + key EPREL fields, (2) optional EPREL complementary details, (3) optional Reg. (EU) 2020/740 Annex VII pt. 2 compliance/authority fields (`dppk:AuthorityOnly`), and (4) optional draft ESPR / Euro 7 fields from `tyre_domain_model.txt`.
    *   Requiredness annotation: **Decided — follow Battery.** No existing `owl:AnnotationProperty` for mandatory/optional obligation exists in `src/ontology/v3_stripped/` or `scripts/generate-spec-docs.mjs`. Mark only core Reg. (EU) 2020/740 legal requirements in JSON Schema `required`, and document mandatory vs. optional/draft status via `rdfs:comment` + `dppk:visibility` (no new core annotation property).
    *   Load capacity & speed category (no integer array): **Decided — 6 flat UNECE Reg. No 54 service-description fields** matching EPREL 1:1 with semantic names: `loadCapacityIndexSingle` (req), `loadCapacityIndexDual` (opt), `speedCategorySymbol` (req), `additionalLoadCapacityIndexSingle` (opt), `additionalLoadCapacityIndexDual` (opt), `additionalSpeedCategorySymbol` (opt).
    *   Date representation: **Decided — standard XSD temporal types only.** Use `xsd:date` (`format: "date"`, `YYYY-MM-DD`) for `productionStartDate` (req), `productionEndDate`, `onMarketStartDate`, and `onMarketEndDate`, and `xsd:dateTime` (`format: "date-time"`) for `lifecycleEvents[].eventDate`. Avoid EPREL's custom `[Y, M, D]` arrays, epoch timestamps, and split week/year integers. *(Do not prescribe an arbitrary weekday—Monday/Sunday—in ontology comments for flattening EPREL `WW/YY` pairs, since neither Reg. (EU) 2020/740, EPREL, nor XSD specifies one.)*
    *   Lifecycle event signatures: **Decided — ideally reuse core `Signature.jsonld` and its shared schema** on optional `lifecycleEvents[]`, auditing compatibility in Step 1 (discuss first if any incompatibility is found).
    *   Provenance / CC0: **Decided — `tyre_domain_model.txt` was contributed by a partner company requesting ontology implementation support**; Keystone adapts it freely to EU law, EPREL, and standard Keystone conventions (stripping platform-specific fields and anchoring `dcterms:source` to public legislation).
*   [x] **Step 0.5:** Verify whether `src/ontology/v3_stripped/` is fresh.
    *   *Result:* Confirmed up to date by the user on 2026-12-02.

### [COMPLETED] Step 1: Keystone `v3` Reuse Audit & Field Specification Matrix
*   [x] **Step 1.1:** Audit existing `v3_stripped` core modules (`Header`, `Product`, `Organization`, `Compliance`, `RelatedResource`, `Identifier`, `EPD`, `Signature`, `Unit`, `Visibility`), `dpp-core.context.jsonld`, and all 11 `shared/*.schema.json` files.
    *   *Signature compatibility:* `core/Signature.jsonld` (`dppk-signature:*`) has no restrictive `rdfs:domain`, so it attaches cleanly to `TyreLifecycleEvent`. No `shared/signature.schema.json` or `dppk-signature:*` context mapping exists yet.
    *   *Exact `sectors/` `@id` collisions caught upfront:* `dppk:sizeDesignation` (`sectors/EUApparelSizeSystem.jsonld`), `dppk:euDeclarationOfConformity` (`sectors/Textile.jsonld`), `dppk:testReports` (`sectors/Battery.jsonld`), `dppk:manufacturingDate` (`sectors/Battery.jsonld` & `sectors/IronSteel.jsonld`). Avoid duplicates via `tyreSizeDesignation`, `tyreDeclarationOfConformity`, and `testingProtocols`.
    *   *Units audit (`core/Unit.jsonld`):* Existing: `Millimeter`, `Percent`, `Unitless`, `Class`, `Kilogram`. Missing (for `auditNumericUnits`): `NewtonPerKilonewton` (`N/kN`, no standalone QUDT unit), `DecibelA` (`dB(A)`, QUDT `http://qudt.org/vocab/unit/DeciB_A`), and `Inch` (`in`, QUDT `http://qudt.org/vocab/unit/IN`).
*   [x] **Step 1.2:** Re-verify regenerated `src/ontology/v3_stripped/`.
    *   *Result:* Confirmed `v3_stripped/` matches the current branch's `src/ontology/v3/`. Pre-existing unrelated repo items (`Cement` imports, missing `CementType.jsonld`, duplicate `dppk:manufacturingDate` in `Battery.jsonld` & `IronSteel.jsonld`) are left untouched.
    *   *Cement branch note:* Cement overrides `Signature` with a BIM-specific flat shape, so we will **not** copy it.
*   [x] **Step 1.3:** Finalize Step 1 decisions and lock the Field Specification Matrix below:
    *   *Signature licensing & design:* W3C VC Data Integrity 1.0 / `w3id.org/security#` uses the **W3C Software and Document License** (royalty-free & permissive, but requires preserving copyright/license notices — not CC0 1.0 if vendored verbatim). Keep Keystone's own CC0 `dppk-signature:*` terms with `skos:exactMatch` to `https://w3id.org/security#*` and exact W3C DI 1.0 JSON wire shape for `proof` (with human signatory fields as sibling properties outside `proof`). Replace unused `signatureAlgorithm` & `signatureCanonicalization` with unified `cryptosuite`, add required `proofPurpose`, fix missing `rdfs:domain` on `signatureValue`, change `signatureKeyId` range to `xsd:anyURI`, and add optional W3C DI 1.0 properties (`signatureExpires`, `signatureDomain`, `signatureChallenge`, `signatureNonce`, `previousProof`).
    *   *Requiredness & `tyreClass`:* Only the 14 unconditionally mandated Reg. (EU) 2020/740 Annex II/III/VII pt. 1 fields are `required` in `sector/tyre.schema.json`. `tyreClass` strictly `["C1", "C2", "C3"]`.
    *   *`silicaContent`:* `xsd:double` with `dppk-unit:Percent` (`0–100`), matching Keystone's percentage convention and `tyre_domain_model.txt` comment. *(Partner feedback note: the demo HTML displayed qualitative `"poor"` — flag when returning the schema.)*
    *   *SoC extension placement:* Extend locally inside `sector/tyre.schema.json` using `allOf` referencing `../shared/component.schema.json` (do not modify `shared/component.schema.json`).
    *   *Controlled vocabularies (`owl:oneOf` + JSON Schema `enum`):*
        *   `TyreClassValue`: `C1`, `C2`, `C3`
        *   `TyreLabelGradeAE` (shared by `fuelEfficiencyClass` & `wetGripClass`): `A`, `B`, `C`, `D`, `E`
        *   `TyreNoiseClassAC`: `A`, `B`, `C`
        *   `SubstanceOfConcernCategory`: `SVHC`, `CLP harmonised`, `POP`, `Other`
        *   `TyreLifecycleEventType`: `Placed on market`, `Repair`, `Retread`, `Damage`, `End of life`
        *   Open `xsd:string` for now (pending authoritative lists): `speedCategorySymbol`, `additionalSpeedCategorySymbol`, `loadCapacityIndicator`, `euro7AbrasionClass`, `reinforcementTextileClass`, `materialCategory`, `methodology`, `hindranceType`, `lifecycleState`, `resultingState` *(TODO: convert `lifecycleState` / `resultingState` to `owl:oneOf` once authoritative tyre lifecycle states are defined)*, `concentrationRange`, `concentrationUnit`.

#### Locked Field Specification Matrix (Summary)
*(Core header fields live in `dpp.schema.json`. Primary Reg. 2020/740 ELI: `https://eur-lex.europa.eu/eli/reg/2020/740/2020-06-05/eng`; ESPR ELI: `https://eur-lex.europa.eu/eli/reg/2024/1781/oj`; Euro 7 ELI: `https://eur-lex.europa.eu/eli/reg/2024/1257/oj`.)*

*   **Layer 1 — Reg. (EU) 2020/740 Public Label / Annex II, III, VII pt. 1 + Key EPREL (`dppk:Public`):**
    *   *Required (14):* `manufacturer` *(reuse `dppk:manufacturer`, `shared/organization.schema.json`)*, `supplierOrTrademark` *(`subPropertyOf dppk:brand`, `xsd:string`)*, `tyreTypeIdentifier` *(`subPropertyOf dppk:model`, `xsd:string`)*, `tyreClass` *(`TyreClassValue`)*, `tyreSizeDesignation` *(`xsd:string`)*, `loadCapacityIndexSingle` *(`xsd:integer`, `Unitless`)*, `speedCategorySymbol` *(`xsd:string`)*, `fuelEfficiencyClass` *(`TyreLabelGradeAE`)*, `wetGripClass` *(`TyreLabelGradeAE`)*, `externalRollingNoiseClass` *(`TyreNoiseClassAC`)*, `externalRollingNoiseValue` *(`xsd:integer`, `DecibelA`)*, `severeSnowTyre` *(`xsd:boolean`)*, `iceGripTyre` *(`xsd:boolean`)*, `productionStartDate` *(`xsd:date`)*.
    *   *Optional (13):* `economicOperator` *(reuse)*, `importer` *(reuse)*, `customerCareService` *(`Organization`)*, `eprelRegistrationNumber` *(`xsd:string`)*, `eprelUrl` *(`xsd:anyURI`)*, `loadCapacityIndexDual` *(`xsd:integer`, `Unitless`)*, `additionalLoadCapacityIndexSingle` *(`xsd:integer`, `Unitless`)*, `additionalLoadCapacityIndexDual` *(`xsd:integer`, `Unitless`)*, `additionalSpeedCategorySymbol` *(`xsd:string`)*, `loadCapacityIndicator` *(`xsd:string`)*, `productionEndDate` *(`xsd:date`)*, `onMarketStartDate` *(`xsd:date`)*, `onMarketEndDate` *(`xsd:date`)*, `electronicTyreLabel` *(`RelatedResource`)*, `productInformationSheet` *(`RelatedResource`)*. *(15 incl. reused `economicOperator`, `importer`.)*
*   **Layer 2 — Optional EPREL Complementary & Item/Batch ID (`dppk:Public`, all optional):**
    *   *Reused from `core/`:* `gtin`, `countryOfOrigin`, `netWeight`, `image`, `description`, `manufacturingDate` *(already mapped in `dpp-core.context.jsonld`; confirm `auditSelfContainedImports` handling in Step 3a)*.
    *   *New:* `commercialName` *(`xsd:string`)*, `tyreDesignation` *(`xsd:string`)*, `tyreSectionWidth` *(`xsd:integer`, `Millimeter`)*, `aspectRatio` *(`xsd:integer`, `Percent`)*, `rimDiameter` *(`xsd:double`, `Inch`)*, `mudSnow` *(`xsd:boolean`)*, `specialUse` *(`xsd:string`)*, `originalEquipmentMarking` *(`xsd:string`)*, `unrestrictedMobility` *(`xsd:string`)*, `axles` *(`xsd:string[]`)*, `missions` *(`xsd:string[]`)*, `additionalInformation` *(`xsd:string[]`)*, `batchNumber` *(`xsd:string`)*, `serialNumber` *(`xsd:string`)*.
*   **Layer 3 — Optional Reg. (EU) 2020/740 Annex VII pt. 2 Compliance (`dppk:AuthorityOnly`, all optional):**
    *   `rollingResistanceCoefficient` *(`xsd:double`, `NewtonPerKilonewton`)*, `wetGripIndex` *(`xsd:double`, `Unitless`)*, `measuredNoiseValue` *(`xsd:double`, `DecibelA`)*, `snowGripTestValue` *(`xsd:double`, `Unitless`)*, `iceGripTestValue` *(`xsd:double`, `Unitless`)*, `equivalentTyreTypeIdentifiers` *(`xsd:string[]`)*, `testingProtocols` *(`RelatedResource[]`)*, `specificPrecautions` *(`oneOf: [RelatedResource, string]`)*, `parameterCalculations` *(`RelatedResource[]`)*.
*   **Layer 4 — Optional Draft ESPR / Euro 7 & Circularity (all optional):**
    *   *Docs / EPD (reuse):* `instructionsForUse` *(`RelatedResource`, `Public`)*, `safeUseInstructions` *(`dppk:safeUseInstructions`, tyre-level `RelatedResource`, `Public`)*, `documents` *(`RelatedResource[]`)*, `epd` *(`oneOf: [shared/epd.schema.json, shared/related-resource.schema.json]`, `Public`)*; *new:* `tyreDeclarationOfConformity` *(`RelatedResource`, `Public`)*.
    *   *Euro 7 abrasion:* `euro7AbrasionClass` *(`xsd:string`, `Public`)*, `euro7AbrasionIndex` *(`xsd:double`, `Unitless`, `LegitimateInterestOrAuthority`)*.
    *   *Retreadability & geometry:* `retreadable` *(`xsd:boolean`, `Public`)*, `buffingRadius` *(`xsd:double`, `Millimeter`, `LegitimateInterest`)*, `treadWidth` *(`xsd:double`, `Millimeter`, `LegitimateInterest`)*, `optimalBuffingDepth` *(`xsd:double`, `Millimeter`, `LegitimateInterest`)*, `reinforcementTextileClass` *(`xsd:string`, `LegitimateInterest`)*.
    *   *Composition screening (`LegitimateInterest`):* `naturalRubberPresent` *(`xsd:boolean`)*, `bromobutylRubberPresent` *(`xsd:boolean`)*, `chlorobutylRubberAbove5Percent` *(`xsd:boolean`)*, `cadmiumLeadInZincOxide` *(`xsd:boolean`)*, `silicaContent` *(`xsd:double`, `Percent`, `0–100`)*.
    *   *`materialContents[]` (`MaterialContentDeclaration`):* `materialCategory` *(`xsd:string`)*, `recycledShare` / `preConsumerShare` / `postConsumerShare` / `bioBasedShare` *(`xsd:double`, `Percent`, `0–100`)*, `methodology` *(`xsd:string`)*, `materialContentCertification` *(JSON key `certification`, strictly `rdfs:range: dppk:Certification`, `$ref: "../shared/certification.schema.json"` — covers scheme name via `name` and mass-balance certificate ID via `identifier` with all fields optional, avoiding redundant flat `certificationScheme`/`massBalanceCertificateId` strings; subclass `MaterialContentCertification` only later if additional certification fields or field-masking become necessary)*.
    *   *`substancesOfConcern[]`:* Reuse `dppk:substancesOfConcern` + `allOf` referencing `shared/component.schema.json` with local optional fields: `otherNames` *(`xsd:string[]`)*, `socCategory` *(`SubstanceOfConcernCategory`)*, `concentration` *(`xsd:double`, `dppk:unitInherited: true`, unit in sibling `concentrationUnit`)*, `concentrationMax` *(`xsd:double`, `dppk:unitInherited: true`, unit in sibling `concentrationUnit`)*, `concentrationUnit` *(`xsd:string`)*, `concentrationRange` *(`xsd:string`)*, `safeUseInstructions` *(maps in scoped `@context` to new reusable core term `dppk:substanceSafeUseInstructions` in `core/RelatedResource.jsonld`, `schema:domainIncludes: dppk:Component`, `rdfs:range: dppk:RelatedResource`, `rdfs:subPropertyOf: schema:subjectOf`, `skos:relatedMatch: dppk:safeUseInstructions` — NOT `rdfs:subPropertyOf dppk:safeUseInstructions`, avoiding RDFS domain inference of `dppk:Product`)*.
    *   *`recyclingHindrances[]` (`TyreHindrance`, `LegitimateInterest`):* `hindranceType` *(`xsd:string`)*, `present` *(`xsd:boolean`)*, `removalInstructions` *(`RelatedResource`)*.
    *   *`lifecycleState` (`xsd:string`) & `lifecycleEvents[]` (`TyreLifecycleEvent`, `LegitimateInterest`):* `eventType` *(`TyreLifecycleEventType`)*, `eventDate` *(`xsd:dateTime`)*, `actor` *(`Organization`)*, `resultingState` *(`xsd:string`)*, `notes` *(`xsd:string`)*, mixed in via `allOf: [{ "$ref": "../shared/signature.schema.json" }]` *(`signatory`, `signatoryPosition`, `placeOfSignature`, `dateOfSignature`, and direct W3C VC DI 1.0 `proof` from `dppk-signature:*`)*.
*   **Excluded:** Data Graphs internals (`operationalStatus`, `dppSchemaId`, `productKey`, `sector`, redundant `itemNumber`), generic EAV template classes, duplicate EPD wrapper, and EPREL internal DB keys (`versionId`, `productModelCoreId`, `trademarkId`, `importedOn`, `exportDateTS`, `sizeDesignationFiltered`, `formType`, `blocked`, `visibleToUkMsa`, `allowEprelLabelGeneration`, `lastVersion`).

### [COMPLETED] Step 2: Core Module Extensions (`Unit`, `Signature`, Shared Schema & Context)
*Pause after each sub-step for review and incremental git commits.*
*   [x] **Step 2.1 — Add 3 missing units to `src/ontology/v3/core/Unit.jsonld` (English-only; queued for Step 8 translation):**
    *   `dppk-unit:NewtonPerKilonewton` (`dppk:unitSymbol: "N/kN"`, `skos:closeMatch: http://qudt.org/vocab/unit/PERMILLE` — exact `10⁻³` dimensionless scaling factor).
    *   `dppk-unit:DecibelA` (`dppk:unitSymbol: "dB(A)"`, `skos:exactMatch: http://qudt.org/vocab/unit/DeciB_A`).
    *   `dppk-unit:Inch` (`dppk:unitSymbol: "in"`, `skos:exactMatch: http://qudt.org/vocab/unit/IN`).
*   [x] **Step 2.1b — Backfill QUDT `skos:*Match` mappings on all 22 previously unmapped units in `src/ontology/v3/core/Unit.jsonld` (100% of all 45 units now link to `http://qudt.org/vocab/unit/`).**
*   [x] **Step 2.2 — Align `src/ontology/v3/core/Signature.jsonld` with W3C VC Data Integrity 1.0 embedded proofs (English-only for new terms; preserve existing 24-language arrays on unchanged terms):**
    *   Add `sec: "https://w3id.org/security#"` and `skos: "http://www.w3.org/2004/02/skos/core#"` prefixes to the file `@context`.
    *   **Keep** the 4 domainless legal attestation mixin terms (`placeOfSignature`, `signatory`, `signatoryPosition`, `dateOfSignature`), `CryptographicProof` (+ `skos:closeMatch: sec:DataIntegrityProof`), domainless `cryptographicProof` (+ `skos:exactMatch: sec:proof`), `signatureType` (+ `skos:relatedMatch: rdf:type`), `signatureCreated` (+ `skos:exactMatch: sec:created`).
    *   **Fix** existing terms: change `signatureKeyId` `@type` to `owl:ObjectProperty` and `rdfs:range` to `{ "@id": "xsd:anyURI" }` (+ `skos:exactMatch: sec:verificationMethod`); add missing `rdfs:domain: { "@id": "dppk-signature:CryptographicProof" }` to `signatureValue` (+ `skos:exactMatch: sec:proofValue`).
    *   **Remove** unused `dppk-signature:signatureAlgorithm` and `dppk-signature:signatureCanonicalization`. *(No `Signature` wrapper class — `proof` and the 4 human attestation fields act as flat mixins directly on any signed entity so an embedded W3C VC DI 1.0 `proof` signs the entire object.)*
    *   **Add** 13 required/optional W3C VC DI 1.0 proof terms (English-only; all properties domain `dppk-signature:CryptographicProof`, `dppk:governedBy: "W3C Verifiable Credential Data Integrity 1.0"`):
        *   `dppk-signature:cryptosuite` (`xsd:string`, `skos:exactMatch: sec:cryptosuite`)
        *   `dppk-signature:proofPurpose` (`owl:ObjectProperty`, range `dppk-signature:ProofPurposeValue`, `skos:exactMatch: sec:proofPurpose`)
        *   `dppk-signature:ProofPurposeValue` (`rdfs:Class`, `owl:oneOf`: `assertionMethod`, `authentication`, `keyAgreement`, `capabilityInvocation`, `capabilityDelegation` individuals under `dppk-signature:`)
        *   `dppk-signature:signatureExpires` (`xsd:dateTime`, `skos:exactMatch: sec:expires`)
        *   `dppk-signature:signatureDomain` (`xsd:string`, `skos:exactMatch: sec:domain`)
        *   `dppk-signature:signatureChallenge` (`xsd:string`, `skos:exactMatch: sec:challenge`)
        *   `dppk-signature:signatureNonce` (`xsd:string`, `skos:exactMatch: sec:nonce`)
        *   `dppk-signature:previousProof` (`owl:ObjectProperty`, range `xsd:anyURI`, `skos:exactMatch: sec:previousProof`)
*   [x] **Step 2.3 — Create flat mixin `src/validation/v3/json-schema/shared/signature.schema.json` (Draft 2020-12):**
    *   `$id`: `https://dpp-keystone.org/spec/validation/{{VERSION}}/json-schema/shared/signature.schema.json`
    *   Designed as a reusable `allOf` mixin directly on any signable object (no `additionalProperties: false`, matching `shared/general-product.schema.json`), with all 5 sibling properties optional: `signatory` (`string`), `signatoryPosition` (`string`), `placeOfSignature` (`string`), `dateOfSignature` (`string`, `format: date`), and `proof` (`$ref: "#/$defs/Proof"` — reusable standalone for proof-only callers).
    *   `$defs/Proof`: `oneOf` single `$defs/CryptographicProof` or non-empty `array` of `$defs/CryptographicProof`.
    *   `$defs/CryptographicProof` (exact W3C VC DI 1.0 embedded wire shape): `id` (`uri`), `type` (`string`), `cryptosuite` (`string`), `created` (`date-time`), `expires` (`date-time`), `verificationMethod` (`uri`), `proofPurpose` (`enum` of the 5 standard purposes), `proofValue` (`string`), `domain` (`string` or `string[]`), `challenge` (`string`), `nonce` (`string`), `previousProof` (`uri` or `uri[]`).
    *   `required`: `["type", "verificationMethod", "proofPurpose", "proofValue"]`, plus conditional `if: { properties: { type: { const: "DataIntegrityProof" } } }, then: { required: ["cryptosuite"] }`.
*   [x] **Step 2.4 — Create closed JSON-LD context `src/contexts/v3/dpp-signature.context.jsonld` and register it (plus `core/Signature.jsonld`) in `testing/scripts/test-helpers.mjs`:**
    *   Map the 4 flat mixin attestation keys (`signatory`, `signatoryPosition`, `placeOfSignature`, `dateOfSignature` [`xsd:date`]) plus `proof` (`dppk-signature:cryptographicProof`) with a scoped `@context` mapping the exact W3C DI 1.0 JSON keys (`id` → `@id`, `type` → `dppk-signature:signatureType`, `cryptosuite`, `created` → `dppk-signature:signatureCreated` [`xsd:dateTime`], `expires` → `dppk-signature:signatureExpires` [`xsd:dateTime`], `verificationMethod` → `dppk-signature:signatureKeyId` [`@id`], `proofPurpose` [`@vocab` + the 5 purpose labels], `proofValue` → `dppk-signature:signatureValue`, `domain` → `dppk-signature:signatureDomain`, `challenge` → `dppk-signature:signatureChallenge`, `nonce` → `dppk-signature:signatureNonce`, `previousProof` [`@id`]).
    *   Add the `dpp-signature.context.jsonld` → `dist/` entry in `testing/scripts/test-helpers.mjs`.
*   [x] **Step 2.5 — Core pit-stop (build & 24-language consensus translation before Step 3):**
    *   [x] Initial `npm run build` verified green by user.
    *   [x] Translate **Chunk 1** — `src/ontology/v3/core/Unit.jsonld` (3 terms: `NewtonPerKilonewton`, `DecibelA`, `Inch`) via worker + iterative auditor consensus loop (`docs/translation-workflow.md`). *(Consensus reached on Auditor 1: `STATUS: PERFECT`.)*
    *   [x] Translate **Chunk 2A** — `src/ontology/v3/core/Signature.jsonld` (7 terms: `cryptosuite`, `proofPurpose`, `ProofPurposeValue`, `assertionMethod`, `authentication`, `keyAgreement`, `capabilityInvocation`) via worker + iterative auditor consensus loop. *(Consensus reached on Auditor A3: `STATUS: PERFECT`; A1 fixed 2 issues, A2 fixed 7 issues.)*
    *   [x] Translate **Chunk 2B** — `src/ontology/v3/core/Signature.jsonld` (6 terms: `capabilityDelegation`, `signatureExpires`, `signatureDomain`, `signatureChallenge`, `signatureNonce`, `previousProof`) via worker + iterative auditor consensus loop *(run sequentially after Chunk 2A to avoid concurrent writes to `Signature.jsonld`)*. *(Consensus reached on Auditor B2: `STATUS: PERFECT`; B1 fixed 4 issues.)*
    *   [x] Post-translation `npm run build && node scripts/validate-ontology-integrity.mjs` **PASSED** (verified by user).
    *   [x] Targeted test coverage for `shared/signature.schema.json` and `dpp-signature.context.jsonld` — **deferred to Step 7** (decided with user; test both real `TyreLifecycleEvent` `allOf` mixin integration and proof edge cases together there).
    *   *Note:* No `scripts/generate-spec-docs.mjs` changes needed (no new annotation predicates introduced).

### [IN PROGRESS] Step 3: Tyre Sector Ontology (`src/ontology/v3/sectors/Tyre.jsonld`, English-Only Draft)
*Execute one atomic sub-step at a time via a `self` subagent instructed to read the repository's `README.md` files and this entire design doc first, use built-in file tools only (zero shell commands), and stop for parent + user `git diff` review and incremental commit after each sub-step.*
*   *Authoring conventions for all Step 3 sub-steps:* Collision-first under `dppk:` (migrated to `dppk-tyre:` in Step 3.8); English-only `rdfs:label`/`rdfs:comment` arrays (queued for Step 8 subagent consensus translation); EU spelling (`tyre`, `millimetre`, `harmonised`); `rdfs:Class` (never `owl:Class`); `owl:ObjectProperty` / `owl:DatatypeProperty` (never `rdf:Property`); explicit `dppk:unit` (or `dppk:unitInherited: true`) on every numeric property; `rdfs:subPropertyOf: { "@id": "schema:subjectOf" }` and `skos:broadMatch: { "@id": "gs1:referencedFile" }` on all `dppk:RelatedResource` document-link properties (plus narrower verified GS1 link types such as `gs1:certificationInfo` or `gs1:safetyInfo` where applicable); `dppk:visibility`, `dcterms:source` (object with EUR-Lex ELI `@id` + `en` label), `dppk:governedBy` (standard identifier string only), and same-kind `skos:*Match` mappings on every property (property-to-property, class-to-class — use the tightest verified match among `exactMatch`/`closeMatch`/`broadMatch`/`relatedMatch` across `https://schema.org/`, `https://ref.gs1.org/voc/`, `https://vocabulary.uncefact.org/`, keeping `skos:relatedMatch: { "@id": "schema:additionalProperty" }` as the fallback when no closer `schema.org` property fits; never drop a SKOS match without a better replacement); no partner/vendor platform wording; do **not** attribute `ISO 19447` or `UN R108`/`R109` to Reg. (EU) 2020/740.
*   [x] **Step 3.1 — File scaffold, root class & 5 `owl:oneOf` enumerations (26 entries, 403 lines):**
    *   Create `src/ontology/v3/sectors/Tyre.jsonld` (`@id: https://dpp-keystone.org/spec/ontology/{{VERSION}}/sectors/Tyre.jsonld`, `owl:versionInfo: "{{VERSION}}"`, English `dcterms:title`/`dcterms:description`, `owl:imports` for `core/{Header,Product,Organization,Compliance,RelatedResource,EPD,Signature,Unit,Visibility}.jsonld`).
    *   Add root class `dppk:TyreProduct` (`rdfs:subClassOf dppk:Product`).
    *   Add 5 `owl:oneOf` enum classes + 20 prefixed individuals (matching `Textile.jsonld`'s `dppk:Pefcr*` convention):
        *   `dppk:TyreClassValue`: `TyreClassC1`, `TyreClassC2`, `TyreClassC3`
        *   `dppk:TyreLabelGradeAE`: `TyreLabelGradeA` .. `TyreLabelGradeE`
        *   `dppk:TyreNoiseClassAC`: `TyreNoiseClassA`, `TyreNoiseClassB`, `TyreNoiseClassC`
        *   `dppk:SubstanceOfConcernCategory`: `SocCategorySvhc`, `SocCategoryClpHarmonised`, `SocCategoryPop`, `SocCategoryOther`
        *   `dppk:TyreLifecycleEventType`: `TyreEventPlacedOnMarket`, `TyreEventRepair`, `TyreEventRetread`, `TyreEventDamage`, `TyreEventEndOfLife`
*   [x] **Step 3.2 — Layer 1 properties on `dppk:TyreProduct` (26 entries, Reg. (EU) 2020/740 public + EPREL core, `dppk:Public`):**
    *   `supplierOrTrademark` (`subPropertyOf dppk:brand`), `customerCareService` (range `dppk:Organization`), `tyreTypeIdentifier` (`subPropertyOf dppk:model`), `eprelRegistrationNumber`, `eprelUrl` (`ObjectProperty`, `xsd:anyURI`), `tyreClass`, `tyreSizeDesignation`, `loadCapacityIndexSingle`, `loadCapacityIndexDual`, `speedCategorySymbol`, `additionalLoadCapacityIndexSingle`, `additionalLoadCapacityIndexDual`, `additionalSpeedCategorySymbol`, `loadCapacityIndicator`, `fuelEfficiencyClass`, `wetGripClass`, `externalRollingNoiseClass`, `externalRollingNoiseValue` (`xsd:integer`, `dppk-unit:DecibelA`), `severeSnowTyre`, `iceGripTyre`, `productionStartDate` (`xsd:date`), `productionEndDate` (`xsd:date`), `onMarketStartDate` (`xsd:date`), `onMarketEndDate` (`xsd:date`), `electronicTyreLabel` (`RelatedResource`), `productInformationSheet` (`RelatedResource`).
    *   *(Reused without redefining: `dppk:manufacturer`, `dppk:economicOperator`, `dppk:importer`.)*
*   [x] **Step 3.3 — Layer 2 & Layer 3 properties on `dppk:TyreProduct` (23 entries):**
    *   *Layer 2 (14, `dppk:Public`):* `commercialName`, `tyreDesignation`, `tyreSectionWidth` (`xsd:integer`, `dppk-unit:Millimeter`), `aspectRatio` (`xsd:integer`, `dppk-unit:Percent`), `rimDiameter` (`xsd:double`, `dppk-unit:Inch`), `mudSnow`, `specialUse`, `originalEquipmentMarking`, `unrestrictedMobility`, `axles`, `missions`, `additionalInformation`, `batchNumber`, `serialNumber`. *(Reused without redefining: `gtin`, `countryOfOrigin`, `netWeight`, `image`, `description`, `manufacturingDate`.)*
    *   *Layer 3 (9, `dppk:AuthorityOnly`, Reg. 2020/740 Annex VII pt. 2):* `rollingResistanceCoefficient` (`xsd:double`, `dppk-unit:NewtonPerKilonewton`, 2 decimal places per Annex V Sec. 2.4), `wetGripIndex` (`xsd:double`, `dppk-unit:Unitless`), `measuredNoiseValue` (`xsd:double`, `dppk-unit:DecibelA`), `snowGripTestValue` (`xsd:double`, `dppk-unit:Unitless`), `iceGripTestValue` (`xsd:double`, `dppk-unit:Unitless`), `equivalentTyreTypeIdentifiers`, `testingProtocols` (`RelatedResource`), `specificPrecautions` (`ObjectProperty`, range `dppk:RelatedResource`), `parameterCalculations` (`RelatedResource`).
*   [ ] **Step 3.4 — Layer 4 flat properties & `MaterialContentDeclaration` (22 entries):**
    *   *Flat (13):* `tyreDeclarationOfConformity` (`RelatedResource`, `dppk:Public`), `euro7AbrasionClass` (`Public`), `euro7AbrasionIndex` (`xsd:double`, `dppk-unit:Unitless`, `LegitimateInterestOrAuthority`), `retreadable` (`Public`), `buffingRadius` / `treadWidth` / `optimalBuffingDepth` (`xsd:double`, `dppk-unit:Millimeter`, `LegitimateInterest`), `reinforcementTextileClass` (`LegitimateInterest`), `naturalRubberPresent` / `bromobutylRubberPresent` / `chlorobutylRubberAbove5Percent` / `cadmiumLeadInZincOxide` (`xsd:boolean`, `LegitimateInterest`), `silicaContent` (`xsd:double`, `dppk-unit:Percent`, `LegitimateInterest`). *(Reused without redefining: `instructionsForUse`, tyre-level `safeUseInstructions`, `documents`, `epd`.)*
    *   *`MaterialContentDeclaration` (1 class + 8 props):* `dppk:MaterialContentDeclaration`, `materialContents`, `materialCategory`, `recycledShare`, `preConsumerShare`, `postConsumerShare`, `bioBasedShare` (each `xsd:double`, `dppk-unit:Percent`), `methodology`, `materialContentCertification` (strictly `rdfs:range: dppk:Certification`, reusing `shared/certification.schema.json`, whose optional `name` and `identifier` replace redundant flat `certificationScheme` / `massBalanceCertificateId`).
*   [ ] **Step 3.5 — Add reusable `dppk:substanceSafeUseInstructions` to `src/ontology/v3/core/RelatedResource.jsonld` (1 English-only entry; queued for Step 8 translation):**
    *   `schema:domainIncludes: { "@id": "dppk:Component" }`, `rdfs:range: { "@id": "dppk:RelatedResource" }`, `rdfs:subPropertyOf: { "@id": "schema:subjectOf" }`, `skos:relatedMatch: { "@id": "dppk:safeUseInstructions" }`, `dppk:visibility: { "@id": "dppk:Public" }`. *(Ensure `schema:` is already declared in `core/RelatedResource.jsonld` `@context` — verified line 7 — and omit `rdfs:subPropertyOf dppk:safeUseInstructions` so RDFS does not infer `dppk:Product` on chemical substances.)*
*   [ ] **Step 3.6 — Layer 4 SoC extensions, `TyreHindrance`, `TyreLifecycleEvent` & registration (19 entries):**
    *   *SoC extensions (`schema:domainIncludes: dppk:Component`, 6 new props — `dppk:substanceSafeUseInstructions` reused from `core/RelatedResource.jsonld`):* `otherNames`, `socCategory` (range `dppk:SubstanceOfConcernCategory`), `concentration` (`xsd:double`, `dppk:unitInherited: true`, unit in sibling `concentrationUnit`), `concentrationMax` (`xsd:double`, `dppk:unitInherited: true`, unit in sibling `concentrationUnit`), `concentrationUnit`, `concentrationRange`.
    *   *`TyreHindrance` (1 class + 4 props, `LegitimateInterest`):* `dppk:TyreHindrance`, `recyclingHindrances`, `hindranceType`, `hindrancePresent` (`xsd:boolean`), `removalInstructions` (`RelatedResource`).
    *   *`TyreLifecycleEvent` (1 class + 7 props, `LegitimateInterest`):* `dppk:TyreLifecycleEvent`, `lifecycleState`, `lifecycleEvents`, `eventType` (range `dppk:TyreLifecycleEventType`), `eventDate` (`xsd:dateTime`), `eventActor` (range `dppk:Organization`), `resultingState`, `eventNotes`. *(Signature mixin properties reused from `core/Signature.jsonld`.)*
    *   *(Done early after Step 3.1: `https://dpp-keystone.org/spec/ontology/{{VERSION}}/sectors/Tyre.jsonld` is already registered in `src/ontology/v3/dpp-ontology.jsonld` `owl:imports`.)*
*   [ ] **Step 3.7 — Collision-first integrity check (user runs terminal commands):**
    *   User runs `npm run build && node scripts/validate-ontology-integrity.mjs`.
    *   Verify zero `Ontology Collision Integrity`, `Inconsistent Type Usage`, `Numeric Unit Check`, `Ontology Metadata`, `Documentation Completeness`, or `Self-Contained Imports` failures on `Tyre.jsonld` or `RelatedResource.jsonld` (only expected missing non-English translation errors and `Dead Code Detection` warnings until Steps 4, 5, and 8).
*   [ ] **Step 3.7b — Fresh-context multi-angle review of complete English `Tyre.jsonld` (and `dppk:substanceSafeUseInstructions`):**
    *   Dispatch 3 independent, read-only fresh-context reviewer subagents in parallel with orthogonal rubrics (no concurrent file edits; zero shell commands):
        1. **Legal & Source Auditor:** Verify every `dcterms:source`, `dppk:governedBy`, and `rdfs:comment` against `Consolidated TEXT_ 32020R0740`, `Tyre_2885321.json`, `Fiche_2885321_EN.pdf`, and ESPR / Euro 7 draft boundaries.
        2. **Semantic & External Vocabulary Auditor:** Verify every `@type`, `rdfs:domain`, `rdfs:range`, `rdfs:subPropertyOf`, `dppk:unit`, `dppk:visibility`, and every external `schema:` / `gs1:` / `unece:` `skos:*Match` URI and SKOS hierarchy direction (`exactMatch`/`closeMatch`/`broadMatch`/`relatedMatch`).
        3. **Consistency & Downstream Readiness Auditor:** Verify naming/EU spelling consistency, Field Specification Matrix coverage, core-vs-sector promotion candidates (e.g. `batchNumber`, `serialNumber`), and compatibility with JSON-LD contexts, JSON Schema, and auto-generated SHACL (e.g. `specificPrecautions`).
    *   Consolidate structured findings (`term`, `severity: bug | precision | style`, `evidence`, `proposed fix`), filter out pure style wobble, get user approval, and apply agreed fixes in one clean commit **before** Step 3.8 namespace migration and Step 8 24-language translations.
*   [ ] **Step 3.8 — Namespace migration to `dppk-tyre:`:**
    *   Add `"dppk-tyre": "https://dpp-keystone.org/spec/{{VERSION}}/terms/tyre#"` to `src/ontology/v3/sectors/Tyre.jsonld` and move confirmed sector-specific tyre terms (and their internal `@id` / `rdfs:domain` / `rdfs:range` / `owl:oneOf` / `@type` references) from `dppk:` to `dppk-tyre:`. *(Keep `dppk:substanceSafeUseInstructions` in `dppk:` inside `core/RelatedResource.jsonld`.)*
    *   *Spec-docs & integrity tooling (completed ahead of Step 3.2):* Extended `scripts/generate-spec-docs.mjs` and `scripts/validate-ontology-integrity.mjs` for `dppk-*:` prefixes (plus tests), added `auditDocumentUriResolvability` (`FAIL` for missing `.jsonld`/mismatched root `@id`, broken `owl:imports`, legacy Keystone hosts, and unresolvable local spec document URLs), added `auditUnimportedOntologyFiles` (`FAIL` for any dangling `.jsonld` under `dist/spec/ontology/<version>/` not transitively imported from `dpp-ontology.jsonld`), and appended `.jsonld` to all 15 existing extensionless `v3` ontology root `@id`s.
    *   User reviews via `git diff` and commits.

### [PENDING] Step 4: JSON-LD Context (`src/contexts/v3/dpp-tyre.context.jsonld`)
*To be broken into detailed sub-steps after Step 3.*
*   [ ] Author closed, self-contained JSON-LD `@context` with `{{VERSION}}` placeholders, scoped nested contexts (preventing key collisions), `@type` coercion (`xsd:double`, `xsd:date`, `xsd:dateTime`, `xsd:boolean`, `@id`, `@vocab`), and `@container: "@set"` for arrays.
*   [ ] Verify expansion alignment with core context (`dpp-core.context.jsonld`) and `dpp-epd.context.jsonld` (if EPD is included).

### [PENDING] Step 5: JSON Schema (`src/validation/v3/json-schema/sector/tyre.schema.json`)
*To be broken into detailed sub-steps after Step 4.*
*   [ ] Author Draft 2020-12 conditional schema gated by `if/then` on `contentSpecificationIds` containing the tyre sector URN.
*   [ ] Reference approved `shared/` schemas (`component`, `related-resource`, `organization`, optionally `epd`/`certification`) and avoid `packaging` / `product-characteristics` per `src/validation/README.md`.
*   [ ] Enforce enums, numeric ranges, formats (`uri`, `date`, `date-time`), patterns (e.g., tyre size designation, CAS/EC numbers if appropriate), and `required` fields.

### [PENDING] Step 6: SHACL Shapes & Fictional Example DPP(s)
*To be broken into detailed sub-steps after Step 5.*
*   [ ] Add fictional-only example DPP JSON-LD file(s) under `src/examples/v3/` (e.g., C1 passenger car tyre, and optionally C3 retreadable truck tyre) plus any brand-less placeholder assets if needed.
*   [ ] Add corresponding SHACL shape(s) under `src/validation/v3/shacl/` to verify expanded RDF graph structure, types, and relationships.

### [PENDING] Step 7: Test Harness Wiring & Automated Tests
*To be broken into detailed sub-steps after Step 6.*
*   [ ] Register the new context and ontology URL-to-`dist/` mappings in `testing/scripts/test-helpers.mjs`.
*   [ ] Expand existing test suites (reusing files where appropriate per `testing/README.md`):
    *   Mandatory **activation** and **inactivation** JSON Schema tests for the conditional tyre sub-schema.
    *   Targeted `shared/signature.schema.json` + `dpp-signature.context.jsonld` assertions (deferred from Step 2.5): real `TyreLifecycleEvent` `allOf` mixin integration, single vs. array `proof`, conditional `cryptosuite` when `type === "DataIntegrityProof"`, `proofPurpose` enum, missing required proof fields, and JSON-LD expansion.
    *   JSON-LD expansion and SHACL validation tests for the tyre example(s).
    *   Spec docs / `index.html` generation checks (if new assertions apply).
    *   API `/validate/keystone` test coverage if appropriate (remembering `src/util/` boundary if touched).
*   [ ] Ask the user to run initial build & targeted tests (before 24-language translation, noting `validate-ontology-integrity.mjs` will flag missing non-English translations until Step 8).

### [PENDING] Step 8: 24-Language Translations (Subagent Machine-Consensus)
*To be broken into detailed sub-steps after English terms are finalized and approved.*
*   [ ] Partition all new ontology terms in `src/ontology/v3/sectors/Tyre.jsonld` (plus its file `dcterms:title`/`dcterms:description` and `dppk:substanceSafeUseInstructions` in `core/RelatedResource.jsonld`; `Unit.jsonld` and `Signature.jsonld` already reached 24-language consensus in Step 2.5) into chunks of **at most 10 terms**.
*   [ ] Dispatch translation worker subagents (with explicit no-shell-commands instructions) per `docs/translation-workflow.md`.
*   [ ] Run iterative Auditor subagents on each chunk until every chunk reaches zero-change consensus ("perfect").

### [PENDING] Step 9: Optional UI / Adapter Integration & Final Verification
*To be broken into detailed sub-steps if in scope.*
*   [ ] Confirm whether Wizard UI, Validator UI, Explorer, CSV Adapter, `schema.org` transformation profile (`src/util/`), or OpenAPI docs need any tyre-specific updates (or if discovery is fully automatic).
*   [ ] Ask the user to run `node scripts/strip-ontology-annotations.mjs` to refresh `v3_stripped/`, followed by `npm run build` and `npm test` (including `validate-ontology-integrity.mjs`, `validate-i18n.mjs`, Jest, and Playwright).
*   [ ] Verify final schema/context/ontology term-by-term against source references (hallucination check).
*   [ ] Rename this file to `2026-12-02-tyre-sector-support-COMPLETED.md`.
