# Design Doc: 2026-12-10 Schema.org-Style Term Documentation & Site Index Cleanup

## Summary
Upgrade DPP Keystone's static specification documentation to a Schema.org-style model where **every** ontology term—regardless of type (`rdfs:Class`, `owl:ObjectProperty`, `owl:DatatypeProperty`, `owl:AnnotationProperty`, `rdf:Property`, `owl:oneOf` enumeration classes, enumeration individuals, and `dppk:Unit` individuals)—has a dedicated, canonical HTML documentation page matching its namespace and local name under `dist/spec/{{VERSION}}/terms/`.

Every page renders **all** information available in the JSON-LD ontology plus Schema.org-style cross-references (type hierarchy, direct & inherited properties, reverse links, and JSON-LD `@context` mappings) and respects the site's 24-language `LanguageManager` selection.

Implementation is deliberately phased for safety:
1. **Step 1:** Generate all new canonical term pages in parallel (without changing existing site links), backed by thorough Jest and Playwright tests, then pause for manual visual review in the IDE browser.
2. **Step 2:** Migrate all internal documentation links (Context pages, Module/Sector pages, Explorer, Mermaid diagrams) to the new canonical term pages, upgrade Module/Sector pages to eliminate the jarring Class-vs-Property split, and remove the old duplicate per-module `<Class>.html` files.
3. **Step 3:** Streamline `index.html` (eliminating the 4-way duplicated Context lists, renaming context HTML pages to "Context Descriptions", and cleaning up the Ontology section) and fix/wire the Global Vocabulary Index.

## Architectural Decisions (Agreed)
* **Uniform Schema.org-Style Term Paths (Not Split by Kind or Source File):**
  Just like Schema.org (where classes `schema.org/Product`, properties `schema.org/brand`, enumerations `schema.org/ItemAvailability`, and enum values `schema.org/InStock` all live directly under the same namespace path), **every** ontology term in DPP Keystone gets a dedicated page at `dist/spec/{{VERSION}}/terms/[<ns>/]<LocalName>.html`—derived purely from its namespace and local name, regardless of whether it is a Class, Property, Enumeration, Enumeration Value, or Unit:

  | Term Kind | Example `@id` | Canonical IRI | Generated File Path (`dist/`) | Notes |
  | :--- | :--- | :--- | :--- | :--- |
  | **Class** (default `dppk:`) | `dppk:Product` | `.../spec/v3/terms#Product` | `dist/spec/v3/terms/Product.html` | Replaces old `spec/ontology/v3/core/Product/Product.html` (in Step 2) |
  | **Class** (sub-namespace) | `dppk-tyre:Tyre` | `.../spec/v3/terms/tyre#Tyre` | `dist/spec/v3/terms/tyre/Tyre.html` | Replaces old `spec/ontology/v3/sectors/Tyre/Tyre.html` (in Step 2) |
  | **DatatypeProperty** (default `dppk:`) | `dppk:gtin` | `.../spec/v3/terms#gtin` | `dist/spec/v3/terms/gtin.html` | New dedicated page (previously only an `#anchor` row) |
  | **DatatypeProperty** (sub-namespace) | `dppk-tyre:tyreSectionWidth` | `.../spec/v3/terms/tyre#tyreSectionWidth` | `dist/spec/v3/terms/tyre/tyreSectionWidth.html` | New dedicated page |
  | **ObjectProperty** (default `dppk:`) | `dppk:manufacturer` | `.../spec/v3/terms#manufacturer` | `dist/spec/v3/terms/manufacturer.html` | New dedicated page |
  | **ObjectProperty** (sub-namespace) | `dppk-tyre:tyreClass` | `.../spec/v3/terms/tyre#tyreClass` | `dist/spec/v3/terms/tyre/tyreClass.html` | New dedicated page |
  | **AnnotationProperty** | `dppk:<annotProp>` *(if defined)* | `.../spec/v3/terms#<annotProp>` | `dist/spec/v3/terms/<annotProp>.html` | New dedicated page (previously dropped) |
  | **Enumeration Class** (`owl:oneOf`, default) | `dppk:VisibilityValue` | `.../spec/v3/terms#VisibilityValue` | `dist/spec/v3/terms/VisibilityValue.html` | Replaces old `spec/ontology/v3/core/Visibility/VisibilityValue.html` |
  | **Enumeration Class** (`owl:oneOf`, sub-ns) | `dppk-tyre:TyreClassValue` | `.../spec/v3/terms/tyre#TyreClassValue` | `dist/spec/v3/terms/tyre/TyreClassValue.html` | Replaces old `spec/ontology/v3/sectors/Tyre/TyreClassValue.html` |
  | **Enumeration Value / Individual** (default) | `dppk:Public` | `.../spec/v3/terms#Public` | `dist/spec/v3/terms/Public.html` | Replaces old `spec/ontology/v3/core/Visibility/Public.html` |
  | **Enumeration Value / Individual** (sub-ns) | `dppk-tyre:TyreClassC1` | `.../spec/v3/terms/tyre#TyreClassC1` | `dist/spec/v3/terms/tyre/TyreClassC1.html` | Replaces old `spec/ontology/v3/sectors/Tyre/TyreClassC1.html` |
  | **Unit Class** (default `dppk:`) | `dppk:Unit` | `.../spec/v3/terms#Unit` | `dist/spec/v3/terms/Unit.html` | Coexists cleanly with `terms/unit/` dir on case-insensitive OSes |
  | **Unit Individual** (sub-namespace) | `dppk-unit:Kilogram` | `.../spec/v3/terms/unit#Kilogram` | `dist/spec/v3/terms/unit/Kilogram.html` | Replaces old `spec/ontology/v3/core/Unit/Kilogram.html` |
  | **Namespace Redirects** *(untouched)* | `dppk:` / `dppk-tyre:` / etc. | `.../spec/v3/terms` / `.../terms/tyre` | `dist/spec/v3/terms/index.html` & `dist/spec/v3/terms/<ns>/index.html` | Preserved meta-refresh redirects to raw `.jsonld` (`verify-live-preview.mjs`) |

  * **Why new `terms/` paths instead of reusing `spec/ontology/v3/<core|sectors>/<Module>/<Name>.html`?** The old paths depend on internal source folder layout (`core/Unit/Kilogram.html`) rather than the term's semantic namespace (`terms/unit#Kilogram`). The unified `terms/[<ns>/]<LocalName>.html` layout matches the term's actual IRI 1:1 (minus `#` → `/`), works across all term kinds uniformly, avoids case-insensitive collisions (`Unit.html` vs `unit/`), stays compatible with `testing/scripts/crawler.mjs`, and supports clean extensionless URLs on GitHub Pages (`/spec/v3/terms/tyre/Tyre` resolves `Tyre.html`).
  * **Migration phasing:** During **Step 1**, the old per-module `<Class>.html` files remain untouched in parallel so nothing breaks while you inspect the new pages. In **Step 2**, all links and indices migrate to `spec/v3/terms/...` and the old per-module `<Class>.html` duplicates are removed.
* **Context Lists on `index.html`:** Remove duplicate lists of links to context files in Step 3, and rename context HTML pages from "Documentation" to "Context Descriptions" where retained.
* **Incremental Build-On Approach:** Build on `scripts/generate-spec-docs.mjs`, `src/branding/header.js`, `src/branding/css/keystone-style.css`, and `src/lib/language-manager.js` rather than rewriting from scratch.

## Session & Safety Guardrails
* **No autonomous shell execution:** AI agents must NOT run `npm run build`, `npm test`, or other shell commands. Always ask the user to run them and share results.
* **Stripped ontologies for research:** Always read `src/ontology/v3_stripped/` instead of raw 24-language files; never read raw 24-language `.jsonld` files for exploration.
* **Step-by-step refinement:** Pause at the beginning of each major `Step` to review and agree on atomic sub-steps before modifying code.
* **Preserve existing tests during Step 1:** Do not alter existing links or remove legacy pages in Step 1 so all existing tests stay green while the new term pages are reviewed.

---

## Implementation Plan

### [PENDING] Step 1: Generate New Canonical Term Pages (Unlinked) — Vertical Slices by Kind & Namespace

*Goal:* Build and integration-test each kind of canonical term page under `dist/spec/{{VERSION}}/terms/` one vertical slice at a time (default `dppk:` namespace and sub-namespaces `dppk-<ns>:` verified independently) **without** changing any existing site links yet. Conclude with a full manual visual review in the IDE built-in browser.

#### Page Content Specification (Applies Across Steps 1.1–1.6)
* **Shared Shell & Localization:**
  * Uses shared site header (`loadHeader('dpp-header-container', relativePathToRoot)`) + `LanguageManager.init('<relativePathToRoot>/index.i18n.json')` + `src/branding/css/keystone-style.css` + `src/branding/css/spec-docs.css`.
  * All 24-language JSON-LD fields (`rdfs:label`, `rdfs:comment`, `dcterms:source` labels, defining module `dcterms:title`) are rendered via `renderI18nSpan(...)` so switching languages dynamically updates them and persists across navigation.
* **Term Header Card (All Kinds):**
  * Kind badge (`Class`, `Enumeration Class`, `Datatype Property`, `Object Property`, `Annotation Property`, `Property`, `Unit`, `Enumeration Value`, plus prominent `Deprecated` banner if `owl:deprecated: true`).
  * Schema.org-style hierarchy breadcrumb (e.g. `dppk:Product > dppk-tyre:Tyre` for classes; namespace path `terms / tyre / tyreClass` for all terms).
  * Canonical CURIE (`dppk-tyre:tyreClass`), localized `rdfs:label`, canonical full IRI (`<code>https://dpp-keystone.org/spec/v3/terms/tyre#tyreClass</code>`), and **"Defined in"** module link + raw `.jsonld` link (listing all modules if defined in more than one).
  * Localized `rdfs:comment` description block.
* **Type-Customized Sections:**
  * **Classes (Steps 1.3–1.4):**
    * Direct Properties table (linked property name + CURIE, expected type linked, unit with symbol, visibility linked, localized description).
    * Inherited Properties grouped by superclass (Schema.org-style *"Properties from dppk:Product"*).
    * Subtypes (`rdfs:subClassOf` reverse links).
    * "Referenced as value type by" (`rdfs:range` / `schema:rangeIncludes` reverse links).
    * Mermaid class diagram (rendered only when the class has hierarchy or properties, with clickable links to canonical term pages).
  * **Enumeration Classes (Step 1.5):** All Class sections above plus a prominent **Enumeration Values** table (`owl:oneOf` + typed instances) listing linked member ID, localized `rdfs:label`, and localized `rdfs:comment`.
  * **Properties (Steps 1.1–1.2):** Key facts summary table: "Used on types" (`rdfs:domain` / `schema:domainIncludes`), "Expected value type" (`rdfs:range` / `schema:rangeIncludes`), Unit (`dppk:unit` linked with `unitSymbol`), Visibility (`dppk:visibility` linked with localized label), Sub-property of (`rdfs:subPropertyOf`), Sub-properties (reverse), Inverse / Equivalent properties (`owl:inverseOf`, `owl:equivalentProperty`), and Governing standard (`dppk:governedBy`).
  * **Units & Enumeration Values / Individuals (Step 1.6):** Instance-of (`@type`) link, prominent `dppk:unitSymbol` badge (for `dppk:Unit` individuals), Parent Enumeration (`owl:oneOf` reverse) link, and collapsible `<details>` reverse lists for "Used as unit by properties" / "Used as visibility by properties" (so high-fan-in terms like `dppk:Public` or `dppk-unit:Percent` stay readable).
* **Universal Sections (Rendered Whenever Present on Any Term):**
  * **Mapped in JSON-LD Contexts:** Table listing every context file, JSON key / scoped path (e.g. `eprel.registrationNumber`), `@type` coercion, and `@container` mapping to this term.
  * **Normative & Legislative Sources (`dcterms:source`)** with clickable EUR-Lex URLs and localized labels, plus **Governing Standards (`dppk:governedBy`)**.
  * **External Vocabulary Alignments:** `skos:exactMatch`, `skos:closeMatch`, `skos:broadMatch`, `skos:narrowMatch`, `skos:relatedMatch`, `owl:equivalentClass`, `owl:equivalentProperty`, `owl:sameAs` (all linked to external HTTP(S) URLs).
  * **Additional Annotations:** Generic catch-all table for any other predicate present on the JSON-LD node (e.g., `rdfs:seeAlso`, `dcterms:description`, or future annotations) so no data is ever silently dropped.
  * **Collapsible Raw JSON-LD Definition (`<details>`):** Clean English-projected JSON-LD snippet of the node + direct link to the full multilingual `.jsonld` source file.

* [ ] **Step 1.0: Shared Term Registry, Cross-Reference Graph, & Base Page Shell**
  * [ ] **1.0.1:** Implement `resolveTermPathInfo(termId, context)` in `scripts/generate-spec-docs.mjs` mapping `dppk:` CURIEs (including legacy `dppk:` base in `core/Identifier.jsonld`) → `<LocalName>.html` and `dppk-<ns>:` CURIEs → `<ns>/<LocalName>.html`, returning `{ curie, canonicalIri, namespace, localName, relativeOutputPath }`.
  * [ ] **1.0.2:** Implement `classifyTermKind(types, node)` categorizing every `@graph` node into `Class` (plus `isEnumeration` flag when `owl:oneOf` is present), `ObjectProperty`, `DatatypeProperty`, `AnnotationProperty`, `Property`, `Unit`, or `EnumerationMember` / `NamedIndividual`. Ensure `owl:AnnotationProperty` and `rdf:Property` are never dropped.
  * [ ] **1.0.3:** Extract **all** JSON-LD predicates on each term node (preserving full 24-language arrays, `dppk:unit`, `dppk:unitSymbol`, `dppk:visibility`, `dppk:governedBy`, `dcterms:source`, `skos:*`, `owl:deprecated`, `owl:inverseOf`, `rdfs:seeAlso`, and a catch-all `extraPredicates` map so no predicate is ever dropped), supporting terms defined across multiple modules cleanly.
  * [ ] **1.0.4:** Fix `{{VERSION}}` expansion for context indexing and build a reverse **Context-to-Term Mapping Index** from compiled `dist/spec/contexts/{{VERSION}}/*.context.jsonld` recording `{ contextFile, jsonPath, jsonKey, typeCoercion, container }` per term IRI.
  * [ ] **1.0.5:** Build the complete cross-reference graph across all ontology modules (`superClasses` chain, `subClasses`, `directProperties`, `inheritedProperties`, `usedAsRangeBy`, `enumMembers`, `subProperties`, `memberOfEnums`, `usedAsUnitBy`, `usedAsVisibilityBy`).
  * [ ] **1.0.6:** Implement shared base page shell & utilities (`src/branding/css/spec-docs.css`, `escapeHtml`/`escapeAttr`, `resolveTermHref` linking internal terms to `terms/[<ns>/]<LocalName>.html` and external terms to their expanded HTTP(S) URL, shared `loadHeader` + `LanguageManager.init(...)`, universal sections for Context Mappings, `dcterms:source`, `dppk:governedBy`, `skos:*` alignments, `extraPredicates`, and collapsible raw English JSON-LD snippet).
  * [ ] **1.0.7:** Add Jest unit tests in `testing/integration/spec-docs-generation.test.js` covering `resolveTermPathInfo`, `classifyTermKind`, complete predicate extraction, `{{VERSION}}`-fixed context mapping reverse index, and cross-reference graph construction.

* [ ] **Step 1.1: Properties in Default `dppk:` Namespace** (`dist/spec/{{VERSION}}/terms/<prop>.html`)
  * [ ] **1.1.1:** Implement property-page renderer (`ObjectProperty`, `DatatypeProperty`, `AnnotationProperty`, `rdf:Property`) with Schema.org-style summary table ("Used on types" / domain, "Expected value type" / range, Unit with symbol, Visibility, Sub-property of, Sub-properties, Inverse/Equivalent properties, Governing standard) + universal sections, and emit pages for `dppk:` properties.
  * [ ] **1.1.2:** Add Jest fixture & full-build integration tests in `testing/integration/spec-docs-generation.test.js` verifying `dppk:` properties (e.g., `gtin.html`, `manufacturer.html`, `digitalProductPassportId.html`, plus fixture `owl:AnnotationProperty`, `owl:deprecated`, and catch-all extra predicates) render all attributes, relative asset/term links, and 24-language `data-i18n` spans with zero `[object Object]`.
  * [ ] **1.1.3:** Add Playwright checks (in `testing/integration/playwright/term-docs.spec.js`) loading representative default-namespace property pages, verifying CSS/header/links and dynamic `LanguageManager` switching (`en` → `de` → `fr`) for `rdfs:label` and `rdfs:comment`.

* [ ] **Step 1.2: Properties in Sub-Namespaces `dppk-<ns>:`** (`dist/spec/{{VERSION}}/terms/<ns>/<prop>.html`)
  * [ ] **1.2.1:** Enable emission for sub-namespace properties (`tyre/`, `epd/`, `eprel/`, `dopc/`, `signature/`, etc.) and verify nested relative paths (`../../../../branding/...`, `../...` cross-namespace links to `dppk:` and `dppk-unit:`, and namespace breadcrumb `terms / <ns> / <prop>`).
  * [ ] **1.2.2:** Add Jest fixture & full-build integration tests verifying sub-namespace properties (e.g., `tyre/tyreClass.html`, `tyre/tyreSectionWidth.html`, `epd/...`, `signature/...`) render all attributes, cross-namespace links (domain, range, unit + symbol, visibility), and context mappings accurately.
  * [ ] **1.2.3:** Extend `testing/integration/playwright/term-docs.spec.js` to verify sub-namespace property pages load cleanly, cross-namespace links return HTTP 200, and language switching updates labels & comments.

* [ ] **Step 1.3: Classes in Default `dppk:` Namespace** (`dist/spec/{{VERSION}}/terms/<Class>.html`)
  * [ ] **1.3.1:** Implement class-page renderer with Schema.org-style type hierarchy breadcrumb, Direct Properties table, Inherited Properties grouped by superclass, Subtypes (`rdfs:subClassOf` reverse), "Referenced as value type by" (`rdfs:range` reverse), Mermaid class diagram (only when hierarchy/properties exist, with canonical links), and universal sections; emit pages for non-enum `dppk:` classes.
  * [ ] **1.3.2:** Add Jest fixture & full-build integration tests verifying default-namespace classes (e.g., `Product.html`, `DigitalProductPassport.html`, `Organization.html`, `Unit.html` coexisting with `unit/` dir) render hierarchy, direct + inherited properties, subtypes, range backlinks, SKOS alignments, sources, and context mappings.
  * [ ] **1.3.3:** Extend `testing/integration/playwright/term-docs.spec.js` to verify default-namespace class pages render Mermaid diagrams cleanly, internal Class → Property navigation works, and language selection persists across navigation.

* [ ] **Step 1.4: Classes in Sub-Namespaces `dppk-<ns>:`** (`dist/spec/{{VERSION}}/terms/<ns>/<Class>.html`)
  * [ ] **1.4.1:** Enable emission for non-enum sub-namespace classes (`tyre/Tyre.html`, `epd/...`, `dopc/...`, `signature/...`), verifying cross-namespace superclass breadcrumbs (`dppk:Product > dppk-tyre:Tyre`), inherited `dppk:Product` properties linked across `../`, and cross-namespace Mermaid links.
  * [ ] **1.4.2:** Add Jest fixture & full-build integration tests verifying sub-namespace class pages (including cross-namespace inheritance and property tables).
  * [ ] **1.4.3:** Extend `testing/integration/playwright/term-docs.spec.js` to verify sub-namespace class pages, cross-namespace links, and language switching.

* [ ] **Step 1.5: Enumeration Classes (`owl:oneOf`) — Default `dppk:` & Sub-Namespaces `dppk-<ns>:`**
  * [ ] **1.5.1:** Implement enumeration-class customization on top of the class renderer: prominent **Enumeration Values** table (`owl:oneOf` + instances, with linked member ID, localized `rdfs:label`, and localized `rdfs:comment`), plus "Used by properties" (`rdfs:range` backlinks); emit pages for both default (`VisibilityValue.html`, `GranularityValue.html`) and sub-namespace (`tyre/TyreClassValue.html`, `tyre/TyreLabelGradeAE.html`, etc.) enumeration classes.
  * [ ] **1.5.2:** Add Jest fixture & full-build integration tests for both default and sub-namespace enumeration classes.
  * [ ] **1.5.3:** Extend `testing/integration/playwright/term-docs.spec.js` to verify enumeration class pages and language switching across enum member labels/comments.

* [ ] **Step 1.6: Enumeration Values / Individuals & Units — Default `dppk:` & Sub-Namespaces `dppk-<ns>:`**
  * [ ] **1.6.1:** Implement individual/unit-page renderer: Instance-of `@type` link, prominent `dppk:unitSymbol` badge for `dppk:Unit` individuals, parent enumeration (`owl:oneOf` reverse) link, QUDT/external `skos:*` alignments, and collapsible `<details>` reverse lists for "Used as unit by properties" / "Used as visibility by properties" (keeping high-fan-in terms like `dppk:Public` and `dppk-unit:Percent` readable); emit pages for both default (`Public.html`, `AuthorityOnly.html`) and sub-namespace (`tyre/TyreClassC1.html`, `unit/Kilogram.html`, `unit/Millimeter.html`) individuals/units.
  * [ ] **1.6.2:** Add Jest fixture & full-build integration tests for both default and sub-namespace enumeration individuals and units.
  * [ ] **1.6.3:** Extend `testing/integration/playwright/term-docs.spec.js` to verify individual & unit pages, round-trip navigation (`Tyre` → `tyreClass` → `TyreClassValue` → `TyreClassC1`, and `tyreSectionWidth` → `Millimeter` → `Unit`), and language switching.

* [ ] **Step 1.7: Full-Build Verification & Manual IDE Browser Inspection Checkpoint**
  * [ ] **1.7.1:** Verify preserved `terms/index.html` & `terms/<ns>/index.html` redirects, zero `[object Object]` across all generated term pages, and zero regressions in existing tests (existing site links remain untouched).
  * [ ] **1.7.2:** Ask user to run `npm run build` and the Jest + Playwright suites, and provide a table of direct local URLs for each kind/namespace to inspect in the IDE built-in browser.
  * [ ] **1.7.3:** For any visual or content issues spotted during inspection, write failing tests proving each issue first, then fix and re-verify.

---

### [PENDING] Step 2: Migrate All Site Links to Canonical Term Pages & Upgrade Module / Context / Explorer Docs

*(Pause before starting Step 2 to break into detailed atomic sub-steps with the user.)*

* Upgrade **Context Description pages** (`spec/contexts/{{VERSION}}/<ctx>/index.html`) to fix the `{{VERSION}}` lookup bug, link every mapped term (classes, properties, enum individuals, units, and external terms) to its canonical term page (or external URI), and display `@type` / `@container` metadata + localized descriptions.
* Refactor **Module / Sector overview pages** (`spec/ontology/{{VERSION}}/<core|sectors>/<Module>/index.html`) to remove the jarring Class-vs-Property separation: show module metadata, sources, imports, raw `.jsonld`, and cohesive linked tables/sections for Classes, Properties (with clickable links to each property's term page), Enumerations & Controlled Values (grouped by enum class), Units, and Annotation Properties.
* Update **Ontology Explorer** (`src/lib/ontology-indexer.js`, `src/lib/ontology-loader.js`, `src/explorer/explorer.js`) to preserve namespace prefixes and link every term, domain, range, and unit to its canonical term page.
* Remove generation of old duplicate per-module `<Class>.html` pages under `spec/ontology/{{VERSION}}/<core|sectors>/<Module>/`.
* Fix and upgrade the Global Vocabulary Index (fixing broken relative paths) and verify `testing/scripts/crawler.mjs` crawls all canonical term pages with 0 broken links.

---

### [PENDING] Step 3: Streamline `index.html`, Context/Ontology Index Pages & Final Verification

*(Pause before starting Step 3 to break into detailed atomic sub-steps with the user.)*

* Clean up `index.html` and `scripts/update-index-html.mjs`:
  * Remove the 4-way duplicated Context lists, consolidating cleanly so each context provides direct access to its raw `.jsonld` file and its "Context Description" page (renaming "Documentation" → "Context Descriptions").
  * Remove the old nested class-only `<details>` trees (which pointed to dropped `<Class>.html` pages) and replace with clean Core & Sector module overview links + Vocabulary Index + Ontology Explorer links.
* Update `index.i18n.json` (English + 24-language translations per `docs/translation-workflow.md` if any keys change) and ensure `scripts/validate-i18n.mjs`, `scripts/validate-ontology-integrity.mjs`, full Jest suite, Crawler, and Playwright suite all pass.
* Update `scripts/README.md` (and any relevant READMEs) to document the new canonical term documentation layout.
* Rename this design doc with `-COMPLETED.md` once all steps are verified.
