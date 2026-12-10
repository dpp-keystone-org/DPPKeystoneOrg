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

### [PENDING] Step 1: Generate New Canonical Term Pages (Unlinked) + Comprehensive Tests

*Goal:* Generate Schema.org-style HTML documentation pages for every ontology term under `dist/spec/{{VERSION}}/terms/` without changing existing links on `index.html`, module pages, context pages, or Explorer. Verify via unit, integration, and Playwright tests, then pause for manual visual inspection of every term kind in the IDE browser.

* [ ] **Step 1.1: Design & implement unified Term Registry & complete JSON-LD parser in `scripts/generate-spec-docs.mjs`**
  * [ ] **1.1.1:** Implement `resolveTermPathInfo(termId, context)` that maps any `dppk:` or `dppk-<ns>:` CURIE (or expanded `https://dpp-keystone.org/spec/{{VERSION}}/terms(?:/<ns>)?#<LocalName>` IRI, plus legacy `dppk:` prefix in `core/Identifier.jsonld`) to `{ curie, canonicalIri, namespace, localName, relativeOutputPath }` (e.g., `Product.html` or `tyre/tyreClass.html`).
  * [ ] **1.1.2:** Implement `classifyTermKind(types, node)` categorizing every `@graph` node into one of: `Class` (plus `isEnumeration` flag when `owl:oneOf` is present), `ObjectProperty`, `DatatypeProperty`, `AnnotationProperty`, `Property`, `Unit`, `EnumerationMember` / `NamedIndividual`. Ensure `owl:AnnotationProperty` and `rdf:Property` are never dropped.
  * [ ] **1.1.3:** Extract **all** JSON-LD predicates on each term node (preserving raw values & full 24-language arrays) instead of a narrow whitelist:
    * Core identity: `curie`, `canonicalIri`, `types`, `label`, `comment`, `deprecated` (`owl:deprecated`), `definedInModules` (supporting terms defined across multiple modules cleanly).
    * Structured relations: `rdfs:domain`, `schema:domainIncludes`, `rdfs:range`, `schema:rangeIncludes`, `rdfs:subClassOf`, `rdfs:subPropertyOf`, `owl:equivalentClass`, `owl:equivalentProperty`, `owl:inverseOf`, `owl:oneOf`, `dppk:unit`, `dppk:unitSymbol`, `dppk:visibility`, `dppk:governedBy`, `dcterms:source` (handling strings, `{@id, rdfs:label}`, and arrays), `skos:exactMatch`, `skos:closeMatch`, `skos:broadMatch`, `skos:narrowMatch`, `skos:relatedMatch`, `rdfs:seeAlso`.
    * Generic catch-all `extraPredicates` map containing any other predicate present on the node so no ontology data is ever silently dropped.
  * [ ] **1.1.4:** Fix `{{VERSION}}` expansion in context indexing and build a reverse **Context-to-Term Mapping Index** by scanning compiled `dist/spec/contexts/{{VERSION}}/*.context.jsonld` (recording for each term IRI every `{ contextFile, jsonPath, jsonKey, typeCoercion, container }`).
  * [ ] **1.1.5:** Build the full cross-reference graph across all loaded ontology modules:
    * For every **Class**: ancestor chain (`superClasses` for Schema.org-style breadcrumb), direct `subClasses`, `directProperties`, `inheritedProperties` (grouped by ancestor class), `usedAsRangeBy` (properties whose `rdfs:range` is this class), `enumMembers` (`owl:oneOf` + instances whose `@type` is this class).
    * For every **Property**: `subProperties` (reverse of `rdfs:subPropertyOf`), resolved `unitTerm` (including `unitSymbol`), resolved `visibilityTerm`.
    * For every **Unit** / **EnumerationMember** / **NamedIndividual**: `memberOfEnums` (reverse `owl:oneOf`), `usedAsUnitBy` (properties referencing it via `dppk:unit`), `usedAsVisibilityBy` (properties referencing it via `dppk:visibility`).

* [ ] **Step 1.2: Implement Schema.org-inspired HTML renderer for canonical term pages**
  * [ ] **1.2.1:** Create a central `resolveTermHref(targetIdOrUri, context, currentHtmlPath, termsRootDir, termRegistry)` helper that links every internal Keystone term to its canonical `dist/spec/{{VERSION}}/terms/...html` page and every external CURIE/IRI (`schema:`, `gs1:`, `xsd:`, `qudt`, `unece:`, `dcterms:`, `sec:`, `http(s)://`) to its external URL.
  * [ ] **1.2.2:** Implement safe HTML escaping utilities (`escapeHtml`, `escapeAttr`) and verify `renderI18nSpan` safely escapes all HTML entities and never emits `[object Object]`.
  * [ ] **1.2.3:** Add clean, reusable styling rules (either in a small shared stylesheet `src/branding/css/spec-docs.css` or scoped clean styles compatible with `keystone-style.css`) for Schema.org-style term pages:
    * Shared site header (`loadHeader('dpp-header-container', relativePathToRoot)`) with working `LanguageManager` dropdown.
    * Term header card: type badge (`Class`, `Datatype Property`, `Object Property`, `Annotation Property`, `Unit`, `Enumeration Value`, `Deprecated`), Schema.org-style hierarchy breadcrumb (e.g. `dppk:Product > dppk-tyre:Tyre`), canonical CURIE heading + localized `rdfs:label`, canonical IRI (`<code>`), and "Defined in" module link + raw `.jsonld` link.
    * Localized `rdfs:comment` description block.
    * Type-customized Schema.org-style sections:
      * **Classes:** Direct properties table (linked property name + CURIE, expected type linked, unit, visibility, localized description), Inherited properties grouped by superclass, Enumeration Values table (`owl:oneOf` / instances, with linked ID, localized label & comment), Subtypes (`rdfs:subClassOf` reverse), "Referenced as value type by" (`rdfs:range` reverse), and Mermaid class diagram (only when the class has hierarchy or properties, with clickable links to canonical term pages).
      * **Properties:** Key facts summary table ("Used on types" / domain, "Expected value type" / range, Unit with symbol, Visibility, Sub-property of, Sub-properties, Inverse / Equivalent properties, Governing standard).
      * **Units & Individuals:** Instance-of type link, Unit Symbol badge (for units), Parent Enumeration link, collapsible "Used by properties" list (grouped/collapsible so high-fan-in terms like `dppk:Public` stay readable).
    * Universal sections rendered when present on **any** term:
      * **Mapped in JSON-LD Contexts** table (Context file link, JSON key / scoped path, `@type` / `@container`).
      * **Normative & Legislative Sources** (`dcterms:source` with clickable EUR-Lex URLs and localized labels) and **Governing Standards** (`dppk:governedBy`).
      * **External Vocabulary Alignments** (`skos:exactMatch`, `skos:closeMatch`, `skos:broadMatch`, `skos:narrowMatch`, `skos:relatedMatch`, `owl:equivalentClass`, `owl:equivalentProperty`).
      * **Additional Annotations** (generic table for any extra predicates not covered above).
      * **Collapsible Raw JSON-LD Definition** (`<details>` displaying the clean English-projected JSON-LD node + link to the full multilingual `.jsonld` source).
  * [ ] **1.2.4:** Wire `generateCanonicalTermPages(...)` into `generateSpecDocs()` so all term pages are emitted to `dist/spec/{{VERSION}}/terms/...html` during `npm run build` **without** modifying any existing legacy page links or outputs yet.

* [ ] **Step 1.3: Write comprehensive Jest & Playwright tests for the new term pages**
  * [ ] **1.3.1:** Expand `testing/integration/spec-docs-generation.test.js` with unit and fixture tests covering:
    * `resolveTermPathInfo` for default `dppk:`, sub-namespaces (`dppk-tyre:`, `dppk-unit:`, `dppk-epd:`, etc.), and legacy `dppk:` prefix in `Identifier.jsonld`.
    * Complete attribute & cross-reference rendering for every term kind: `rdfs:Class`, `owl:DatatypeProperty`, `owl:ObjectProperty`, `owl:AnnotationProperty`, Enumeration Class (`owl:oneOf`), Enumeration Member, `dppk:Unit` individual, `owl:deprecated`, and unknown/extra predicates.
    * Reverse links: inherited properties, subclasses, `rdfs:range` backlinks, `dppk:unit` backlinks, and JSON-LD `@context` mapping backlinks (including nested scoped contexts and `{{VERSION}}` resolution).
    * Full-build assertions against `dist/spec/v3/terms/` verifying representative real pages across kinds & namespaces exist (`Product.html`, `digitalProductPassportId.html`, `Unit.html`, `Public.html`, `tyre/Tyre.html`, `tyre/tyreClass.html`, `tyre/TyreClassValue.html`, `tyre/TyreClassC1.html`, `unit/Kilogram.html`, `epd/...`, `signature/...`), redirects `terms/index.html` & `terms/tyre/index.html` are preserved, and zero `[object Object]` strings appear.
  * [ ] **1.3.2:** Add Playwright browser tests (expanding existing spec-docs Playwright tests or adding `testing/integration/playwright/term-docs.spec.js`) verifying in Chromium:
    * Representative pages of every term kind (with and without sub-namespaces) load with HTTP 200, valid CSS/logo, and zero console/page errors.
    * Clicking links between term pages (e.g., Class → Property → Enum Class → Enum Member, Property → Unit, Property → Visibility) navigates cleanly with HTTP 200.
    * Switching language via `#language-selector` (e.g. `en` → `de` → `fr`) dynamically updates `rdfs:label` and `rdfs:comment` on the page and persists the selected language across navigation to a linked term page.

* [ ] **Step 1.4: Build, test, and manual IDE browser inspection checkpoint**
  * [ ] **1.4.1:** Ask user to run `npm run build` and the Jest + Playwright test suites.
  * [ ] **1.4.2:** Provide a concise table of direct local URLs for each term kind (both default `dppk:` and sub-namespaces like `tyre/`, `unit/`, `epd/`) for the user to inspect in the IDE built-in browser.
  * [ ] **1.4.3:** For any visual or content issues spotted by the user, write failing tests reproducing them first, then fix and verify.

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
