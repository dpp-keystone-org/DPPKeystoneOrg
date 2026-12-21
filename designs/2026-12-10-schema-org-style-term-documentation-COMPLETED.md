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
* **Multi-session / Subagent consistency:** All sessions implementing Steps 1.0–1.6 MUST strictly follow the **7 Locked Contracts** below (no ad-hoc inline `<style>` blocks, no invented CSS classes, no invented `TermRecord` field names, no unverified `data-i18n-key` values).

---

## Locked Architecture & Implementation Contracts (For Sequential / Parallel Sessions)

### Contract 1: Module Decomposition & File Ownership
To avoid bloating or colliding inside the existing 1,173-line `scripts/generate-spec-docs.mjs`, all new canonical term documentation code lives in focused ESM (`.mjs`) modules under `scripts/spec-docs/` plus one shared stylesheet:

| File | Owner Step | Responsibility |
| :--- | :--- | :--- |
| `src/branding/css/spec-docs.css` | Step 1.0 | Single shared stylesheet for all generated term pages (auto-copied to `dist/branding/css/spec-docs.css` by `build-and-clean.mjs`). **Renderers MUST NOT emit ad-hoc inline `<style>` blocks.** |
| `scripts/spec-docs/term-registry.mjs` | Step 1.0 | `resolveTermPathInfo`, `classifyTermKind`, full JSON-LD node extraction, duplicate-`@id` merging, `{{VERSION}}`-fixed context reverse index, and cross-reference graph (`buildTermRegistry`). |
| `scripts/spec-docs/html-helpers.mjs` | Step 1.0 | `escapeHtml`, `escapeAttr`, `renderI18nSpan`, `resolveTermHref` (with `emittedTermIds` gate), shared base page shell (`renderTermPageShell`), `renderBadge`, `renderFactTable`, `renderPropertyTable`, `renderCollapsibleList`, `renderUniversalSections`, `renderCollapsibleJsonLd`. |
| `scripts/spec-docs/render-property-page.mjs` | Steps 1.1–1.2 | Exports `renderPropertyPage(term, renderCtx)` returning `{ bodyHtml, includeMermaid: false }` for `ObjectProperty`, `DatatypeProperty`, `AnnotationProperty`, and `Property`. |
| `scripts/spec-docs/render-class-page.mjs` | Steps 1.3–1.5 | Exports `renderClassPage(term, renderCtx)` returning `{ bodyHtml, includeMermaid }` for `Class`, `EnumerationClass`, and `Datatype` (hierarchy breadcrumbs, direct/inherited properties, `dppk:unit` on Datatypes, enum values table, subtypes, range backlinks, readability-capped Mermaid diagram). |
| `scripts/spec-docs/render-individual-page.mjs` | Step 1.6 | Exports `renderIndividualPage(term, renderCtx)` returning `{ bodyHtml, includeMermaid: false }` for `Unit`, `EnumerationMember`, and `NamedIndividual`. |
| `scripts/generate-spec-docs.mjs` | Orchestrator | Thin coordinator invoking `buildTermRegistry`, calling the per-kind renderer, and wrapping `{ bodyHtml, includeMermaid }` with `renderTermPageShell(...)`. **Preserves all existing exports and signatures.** |
| `testing/integration/spec-docs-generation.test.js` | Steps 1.0–1.7 | Jest unit, fixture, and full-build integration tests. |
| `testing/integration/playwright/term-docs.spec.js` | Steps 1.1–1.7 | Playwright browser tests (rendering, navigation, and 24-language `LanguageManager` switching). |

**Locked Renderer Call Signature & `renderCtx`:**
```js
// renderCtx passed to every per-kind renderer and every html-helpers.mjs function:
// {
//   context: Record<string, string>, // term.context
//   currentHtmlPath: string,         // absolute output path for this term's .html
//   termsRootDir: string,            // dist/spec/<version>/terms
//   ontologyDir: string,             // dist/spec/ontology/<version>
//   distDir: string,                 // dist/spec
//   registry: TermRegistry,
//   emittedTermIds: Set<string>
// }
// Every renderer returns: { bodyHtml: string, includeMermaid: boolean }
```

### Contract 2: Locked Data Model (`TermRecord` & `TermRegistry`)
Every renderer consumes the exact shapes produced by `scripts/spec-docs/term-registry.mjs` (arrays are ALWAYS arrays, never `undefined` or scalar):

```js
// I18nText
// { text: string, raw: Array<{ '@language': string, '@value': string }> | null }

// ModuleRef
// { module: 'core' | 'sectors', dirName: string, fileName: string, title: I18nText, relativeOntologyPath: string }

// SourceEntry
// { id: string | null, label: I18nText | null }

// ContextMapping
// { contextFile: string, contextDirName: string, jsonKey: string, jsonPath: string, scopedUnder: string | null, typeCoercion: string | null, container: string | null, keywords: Record<string, any> }

// TermKind
// 'Class' | 'EnumerationClass' | 'Datatype' | 'ObjectProperty' | 'DatatypeProperty' | 'AnnotationProperty' | 'Property' | 'Unit' | 'EnumerationMember' | 'NamedIndividual'

// TermRecord
// {
//   curie: string,                  // e.g. 'dppk-tyre:tyreClass' or 'dppk:Product'
//   canonicalIri: string,           // e.g. 'https://dpp-keystone.org/spec/v3/terms/tyre#tyreClass'
//   namespace: string,              // '' for default dppk:, 'tyre' for dppk-tyre:, 'unit' for dppk-unit:, etc.
//   localName: string,              // e.g. 'tyreClass' or 'Product'
//   relativeOutputPath: string,     // e.g. 'tyre/tyreClass.html' or 'Product.html'
//   kind: TermKind,
//   rdfTypes: string[],             // normalized CURIEs/IRIs from @type
//   isEnumeration: boolean,         // true when owl:oneOf is non-empty
//   deprecated: boolean,            // true when owl:deprecated === true || 'true'
//   label: I18nText,
//   comment: I18nText,
//   definedInModules: ModuleRef[],  // all ontology files defining this @id
//   context: Record<string, string>,// merged prefix map from defining file(s)
//   rawNode: object,                // raw JSON-LD node (merged if duplicate)
//
//   // Forward semantic relations (all CURIEs/IRIs normalized as strings)
//   domains: string[],              // union of rdfs:domain & schema:domainIncludes
//   ranges: string[],               // union of rdfs:range & schema:rangeIncludes
//   subClassOf: string[],
//   subPropertyOf: string[],
//   equivalentClasses: string[],
//   equivalentProperties: string[],
//   inverseOf: string[],
//   sameAs: string[],
//   oneOf: string[],
//   unit: string | null,
//   unitSymbol: string | null,
//   visibility: string | null,
//   governedBy: string[],
//   sources: SourceEntry[],
//   skosMatches: {
//     exactMatch: string[],
//     closeMatch: string[],
//     broadMatch: string[],
//     narrowMatch: string[],
//     relatedMatch: string[]
//   },
//   seeAlso: string[],
//   extraPredicates: Record<string, any>, // every other predicate on rawNode (zero silent drops)
//
//   // Reverse / computed cross-references (populated in registry pass 2)
//   ancestorChain: string[][],      // root-to-class superclass paths for Schema.org breadcrumbs
//   subClasses: string[],           // direct subclasses, sorted by localName (case-insensitive)
//   directProperties: string[],     // properties whose domains include this class, sorted by localName
//   inheritedProperties: Array<{ fromClass: string, properties: string[] }>,
//   usedAsRangeBy: string[],        // properties whose ranges include this class, sorted by localName
//   instances: string[],            // terms whose rdfTypes include this class, sorted by localName
//   subProperties: string[],        // properties whose subPropertyOf includes this property, sorted by localName
//   memberOfEnums: string[],        // enum classes listing this term in oneOf, sorted by localName
//   validValueForProperties: string[], // properties whose range is an owning class/enum of this individual, sorted by localName
//   referencedByPredicate: Record<string, string[]>, // generic structural reverse index: registered predicate CURIE -> referencing term CURIEs (sorted by localName)
//   usedAsUnitBy: string[],         // convenience alias for referencedByPredicate['dppk:unit'] || []
//   usedAsVisibilityBy: string[],   // convenience alias for referencedByPredicate['dppk:visibility'] || []
//   contextMappings: ContextMapping[]
// }

// TermRegistry
// {
//   version: string,
//   byCurie: Map<string, TermRecord>,
//   byIri: Map<string, TermRecord>,
//   allTerms: TermRecord[],         // sorted by namespace, then localName
//   prefixMap: Record<string, string>
// }
```

### Contract 3: Locked DOM Skeleton, CSS Class Vocabulary & Test Selectors
Every generated term page is wrapped by `renderTermPageShell(...)` in `html-helpers.mjs` and uses ONLY these CSS classes (defined in `src/branding/css/spec-docs.css`) and stable `data-*` test hooks:

* **Root `<main>` element:** `<main class="term-page" data-term-id="<curie>" data-term-kind="<kind>" data-term-namespace="<ns|'default'>">`
* **Header card (`.term-card`):**
  * `.term-breadcrumbs` — namespace breadcrumb (`terms / <ns> / <LocalName>`) and, for classes, Schema.org-style hierarchy breadcrumb (`dppk:Product > dppk-tyre:Tyre`).
  * `.term-header` — `.term-title` (canonical CURIE + localized `rdfs:label` via `renderI18nSpan`) + `.term-badges` containing `.term-badge` with modifier `.term-badge--class` | `.term-badge--enum` | `.term-badge--datatype` | `.term-badge--property` | `.term-badge--unit` | `.term-badge--individual` | `.term-badge--deprecated`.
  * `.term-deprecated-banner` — rendered prominently at top of card when `term.deprecated === true`.
  * `.term-meta-bar` — `.term-iri` (`<code>canonicalIri</code>`) and `.term-defined-in` (links to defining module overview + raw `.jsonld`).
  * `.term-description` — localized `rdfs:comment` block.
* **Section elements:** Every content block is `<section class="term-section" data-section="<name>">` using standardized names: `facts`, `enum-values`, `properties`, `instances`, `subtypes`, `used-as-range`, `used-by-properties`, `context-mappings`, `sources`, `governing-standards`, `alignments`, `additional-annotations`, `raw-jsonld`.
* **Tables & Lists:**
  * `.fact-table` — 2-column key/value summary table (Properties, Classes, Datatypes, Units, Individuals). When a row label corresponds to a defined ontology annotation property (e.g., `Visibility` → `dppk:visibility`, or `Unit` → `dppk:unit` / `Governing Standards` → `dppk:governedBy` if defined), the `<th>` links directly to that annotation property's term page.
  * `.term-ref-list` — clean, borderless vertical list (`<ul class="term-ref-list">`) inside `.fact-table` cells whenever a field has multiple values (e.g., `Used on types`), putting every term on its own line to prevent awkward comma wrapping.
  * `.table-scroll-wrapper` — horizontal scroll container (`overflow-x: auto`) wrapping every `.spec-table`.
  * `.spec-table` — multi-column structured data table (Unified 3-column Properties on Class with `<tbody data-property-group="direct">` and `<tbody data-property-group="inherited">` + `.spec-table-group-row` subheaders, Instances, Enumeration Values, Context Mappings, External Alignments, Additional Annotations).
  * `.pill-list` / `.pill-link` — compact inline tag links (Subtypes, Referenced-by, Used-by, Sub-properties).
  * `.term-collapsible` — `<details class="term-collapsible">` used for high-fan-in reverse lists and raw JSON-LD.
  * `.jsonld-snippet` — `<pre class="jsonld-snippet"><code>...</code></pre>`.

### Contract 4: Explicit Edge-Case Rules
* **Alphabetical sorting by `localName` (Schema.org convention):** All reverse-index lists (`directProperties`, `subClasses`, `usedAsRangeBy`, `instances`, `subProperties`, `memberOfEnums`, `usedAsUnitBy`, `usedAsVisibilityBy`) MUST sort alphabetically by each term's `localName` (case-insensitive, with full `curie` as tie-breaker) — NOT by raw `curie` string (which puts `dppk-eprel:*` ahead of `dppk:*` because ASCII `'-' < ':'`). This keeps property/instance ordering stable across all 24 EU languages.
* **High-fan-in threshold (`COLLAPSE_THRESHOLD = 12`):** Whenever any reverse-reference list (`usedAsUnitBy`, `usedAsVisibilityBy`, `usedAsRangeBy`, `subClasses`) OR `contextMappings` exceeds **12 items**, wrap it automatically in `<details class="term-collapsible"><summary>Show all N ...</summary>...</details>`. *(Class `instances` tables such as `Unit.html` remain directly visible as a structured `.spec-table` so all defined instances are scannable at a glance.)*
* **Explicit-domain-only `directProperties`:** `buildTermRegistry` attaches a property to a class's `directProperties` **only** via explicit `rdfs:domain` / `schema:domainIncludes` (never the legacy heuristic of attaching domainless properties to every class in the same module).
* **Reserved `index` localName & blank-node guard:** `registerOntologyDocument` skips `owl:Ontology` nodes and blank nodes (`_:...`), and throws a noisy error if any Keystone term's `localName.toLowerCase() === 'index'` (protecting `terms/[<ns>/]index.html` redirects).
* **Duplicate `@id` across modules** (e.g. `dppk:manufacturingDate` in `Battery.jsonld` & `IronSteel.jsonld`): merge into a single `TermRecord` by taking the union of `definedInModules`, `domains`, `ranges`, `governedBy`, `sources`, `skosMatches`, and `extraPredicates`; keep whichever `label`/`comment` has more language entries.
* **External CURIE, legacy prefix, & non-HTTP IRI handling:** Handle both legacy `dppk:` bases (`keystone.digitalproductpassport.org/...` in `Identifier.jsonld` and `spec/ontology/{{VERSION}}/core#` in `EUApparelSizeSystem.jsonld`) plus undeclared `dppk-<ns>:` prefixes (`DoPC.jsonld`, `EPD.jsonld`). Include a built-in standard prefix fallback map (`rdf`, `rdfs`, `owl`, `xsd`, `schema`, `gs1`, `skos`, `dcterms`, `unece`, `qudt`, `sec`, `eudpp`, `cencpr`). If an expanded external IRI begins with `http://` or `https://`, render `<a href="..." target="_blank" rel="noopener noreferrer">CURIE</a>`. If it is a non-HTTP URI (such as `urn:cen:cpr:...`), render `<code>CURIE</code>` rather than a broken relative link.
* **Raw JSON-LD snippet projection:** Project any 24-language array (`rdfs:label`, `rdfs:comment`, `dcterms:source[].rdfs:label`) down to English-only inside the collapsible `raw-jsonld` section (with an explicit note and link to the raw `.jsonld` file for all 24 EU languages) so generated pages remain lightweight (~10–25 KB).
* **Zero `[object Object]` invariant:** All arbitrary predicate values MUST pass through `formatPredicateValue(...)` handling strings, numbers, booleans, `{ '@id' }`, `{ '@value', '@language' }`, `{ '@id', 'rdfs:label' }`, arrays, and fallback `<code>JSON.stringify(...)</code>`.

### Contract 5: Universal Direct Term Linking (No Pending Placeholders)
* `resolveTermHref(...)` uses 2-way resolution for internal Keystone CURIEs (`dppk:` / `dppk-<ns>:`):
  1. **Present in `registry.byCurie`** → always emits a real `<a href="<relativeHref>">...</a>` link pointing to `terms/[<ns>/]<LocalName>.html` (even during early Step 1 slices before every target kind has been generated—since `terms/` is not linked from `index.html` in Step 1, `crawler.mjs` is unaffected, and all links resolve automatically as Steps 1.2–1.6 complete).
  2. **Not in `registry.byCurie`** (genuinely undefined internal reference such as `dppk:MockPerson` in test fixtures) → emits `<code>CURIE</code>` (never a dead link).
* External HTTP(S) CURIEs/IRIs emit `<a href="..." target="_blank" rel="noopener noreferrer">`, and non-HTTP URNs (e.g., `cencpr:`) emit `<code>CURIE</code>`.

### Contract 6: Class Layout, Instances & No Mermaid Diagrams
* **No Mermaid diagrams:** Canonical term pages omit Mermaid class diagrams (`includeMermaid: false`; no `data-section="diagram"` and no Mermaid CDN script), relying instead on Schema.org-style structured hierarchy breadcrumbs, grouped property tables, and reverse-reference sections.
* **Section placement (`Class Details` vs `Datatype Details`):**
  * On `Class` (and `EnumerationClass`) pages, place **`Class Details`** (`data-section="facts"` — implementation-oriented RDF/OWL metadata such as `RDF Type`, `Sub-class of`, `Visibility`, `Unit`) directly **above `JSON-LD Definition`** (`data-section="raw-jsonld"`) after all structured content and universal metadata sections, keeping `Properties`, `Inherited Properties`, `Instances`, and `More Specific Types` at the top.
  * On `Datatype` pages (which have no `Properties` table and rely on `Sub-class of` + `Unit` as their primary specification), keep **`Datatype Details`** (`data-section="facts"`) immediately below the header card.
* **Typed Instances (`data-section="instances"`):** On non-enumeration `Class` pages where `term.instances.length > 0` (e.g., `dppk:Unit` → `dppk-unit:Kilogram`, `dppk-unit:Percent`, `dppk-unit:KilowattHour`, etc.), render an **`Instances`** `.spec-table` listing each instance's linked label + CURIE (sorted alphabetically by `localName`), an optional **`Symbol`** column (shown only when at least one instance defines `dppk:unitSymbol`, rendered with `.term-unit-symbol-badge`), and localized **`Description`** (`rdfs:comment`).

### Contract 7: Shared Header, Crawler & i18n Key Policy
* **Crawler compatibility (`testing/scripts/crawler.mjs`):** Every generated term page MUST include `<link rel="stylesheet" href="${relativePathToRoot}/branding/css/keystone-style.css">`, `<link rel="stylesheet" href="${relativePathToRoot}/branding/css/spec-docs.css">`, and valid relative footer links (`${relativePathToRoot}/index.html`, `${relativePathToRoot}/impressum.html`).
* **Shared Header initialization:** Include `<div id="dpp-header-container"></div>` and run `loadHeader('dpp-header-container', relativePathToRoot)` **before** `LanguageManager.init('${relativePathToRoot}/index.i18n.json')` so `#language-widget-wrapper` exists and header strings translate on load. (In Step 1.0, check `src/branding/header.js` line 8 so nested `pathToRoot` values like `'../../..'` do not produce double slashes in the home link.)
* **Verified `data-i18n-key` allowlist** (keys confirmed in root `index.i18n.json` with no relative URL paths embedded): `dpp-keystone`, `harmonizing-data-for-the-digital`, `description-column`, `properties-header`, `property-column`, `classes-and-concepts`. *(Do NOT use `part-of-the-dpp-keystone` on nested term pages because it embeds hardcoded `../` links.)* Do **not** invent new `data-i18n-key` attributes in Step 1; use plain English for new structural labels until any dedicated UI-translation pass.
* **Ontology content localization:** All `rdfs:label`, `rdfs:comment`, `dcterms:title`, `dcterms:description`, and `dcterms:source` label arrays MUST be wrapped with `renderI18nSpan(...)` (`.i18n-text[data-i18n]`) so `LanguageManager` dynamically updates them across all 24 EU languages.

---

## Implementation Plan

### [COMPLETED] Step 1: Generate New Canonical Term Pages (Unlinked) — Vertical Slices by Kind & Namespace

*Goal:* Build and integration-test each kind of canonical term page under `dist/spec/{{VERSION}}/terms/` one vertical slice at a time (default `dppk:` namespace and sub-namespaces `dppk-<ns>:` verified independently) **without** changing any existing site links yet. Conclude with a full manual visual review in the IDE built-in browser.

#### Page Content Specification (Applies Across Steps 1.1–1.6)
* **Shared Shell & Localization:** Follows Contract 3 & Contract 7 (`loadHeader`, `LanguageManager`, `keystone-style.css` + `spec-docs.css`, 24-language `renderI18nSpan`).
* **Term Header Card (All Kinds):**
  * Kind badge (`Class`, `Enumeration Class`, `Datatype Property`, `Object Property`, `Annotation Property`, `Property`, `Unit`, `Enumeration Value`, plus prominent `Deprecated` banner if `owl:deprecated: true`).
  * Schema.org-style hierarchy breadcrumb (e.g. `dppk:Product > dppk-tyre:Tyre` for classes; namespace path `terms / tyre / tyreClass` for all terms).
  * Canonical CURIE (`dppk-tyre:tyreClass`), localized `rdfs:label`, canonical full IRI (`<code>https://dpp-keystone.org/spec/v3/terms/tyre#tyreClass</code>`), and **"Defined in"** module link + raw `.jsonld` link (listing all modules if defined in more than one).
  * Localized `rdfs:comment` description block.
* **Type-Customized Sections:**
  * **Classes & Datatypes (Steps 1.3–1.4 — `render-class-page.mjs`):**
    * `Datatype Details` (`facts`) immediately below header on `Datatype` pages; `Class Details` (`facts`) placed directly above `JSON-LD Definition` on `Class` pages (Contract 6).
    * Direct Properties table (sorted alphabetically by `localName`; linked property name + CURIE, expected type linked, unit with symbol, visibility linked, localized description).
    * Inherited Properties grouped by superclass (Schema.org-style *"Properties from dppk:Product"*, each group sorted alphabetically by `localName`).
    * Instances table (`data-section="instances"`, rendered when a non-enum `Class` has `@type` instances such as `dppk:Unit` → `Percent`, `Kilogram`, `KilowattHour`, with optional `Symbol` column when any instance has `dppk:unitSymbol`).
    * Subtypes (`rdfs:subClassOf` reverse links).
    * "Referenced as value type by" (`rdfs:range` / `schema:rangeIncludes` reverse links).
  * **Enumeration Classes (Step 1.5 — `render-class-page.mjs`):** All Class sections above plus a prominent **Enumeration Values** table (`owl:oneOf` + typed instances) listing linked member ID, localized `rdfs:label`, and localized `rdfs:comment`.
  * **Properties (Steps 1.1–1.2 — `render-property-page.mjs`):** Key facts summary table (`.fact-table`): "Used on types" (`rdfs:domain` / `schema:domainIncludes`), "Expected value type" (`rdfs:range` / `schema:rangeIncludes`), Unit (`dppk:unit` linked with `unitSymbol`), Visibility (`dppk:visibility` linked with localized label), Sub-property of (`rdfs:subPropertyOf`), Sub-properties (reverse), and Inverse / Equivalent properties (`owl:inverseOf`, `owl:equivalentProperty`). *(Legislative sources `dcterms:source` and technical governing standards `dppk:governedBy` are displayed in their own separate universal sections across all term kinds.)*
  * **Units & Enumeration Values / Individuals (Step 1.6 — `render-individual-page.mjs`):** Deduplicated `Enumeration` (`memberOfEnums`) vs `Instance of` (only shown for non-enum `@type`s or extra types beyond `memberOfEnums`), prominent `dppk:unitSymbol` badge (for `dppk:Unit` individuals), structurally derived **`Used as value of`** (`validValueForProperties` — properties whose `rdfs:range` is an owning enum/class, e.g., `TyreClassC1` → `dppk-tyre:tyreClass`), and generic structural collapsible reverse sections (Contract 4, threshold > 12) for every registered predicate referencing this term in `referencedByPredicate` (e.g., `Used as Unit of Measurement in definitions of:`, `Used as Visibility in definitions of:`, or any future annotation property).
* **Universal Sections (Rendered via `html-helpers.mjs` Whenever Present on Any Term):**
  * **Mapped in JSON-LD Contexts (`data-section="context-mappings"`):** Table listing every context file, JSON key / scoped path (e.g. `eprel.registrationNumber`), **Scoped Under** parent term link (shown when any row is nested), and **Expanded By** (listing any JSON-LD Expanded Term Definition keywords such as `@type`, `@container`, `@language`, `@protected`, shown only when at least one row declares them; auto-collapsed when `> 12` rows).
  * **Legislative Sources (`data-section="sources"`):** `dcterms:source` only — clickable public legislative links (typically EUR-Lex) with localized labels.
  * **Governing Standards (`data-section="governing-standards"`):** `dppk:governedBy` only — plain-text / `<code>` identifiers & clauses of paid technical standards (never linked to storefronts).
  * **External Vocabulary Alignments (`data-section="alignments"`):** `skos:exactMatch`, `skos:closeMatch`, `skos:broadMatch`, `skos:narrowMatch`, `skos:relatedMatch`, `owl:equivalentClass`, `owl:equivalentProperty`, `owl:sameAs`, and `rdfs:seeAlso` (per Contract 4).
  * **Additional Annotations (`data-section="additional-annotations"`):** Generic catch-all table for `extraPredicates` so no ontology predicate is ever silently dropped.
  * **Collapsible Raw JSON-LD Definition (`data-section="raw-jsonld"`):** English-projected JSON-LD snippet (Contract 4) + direct link to the full multilingual `.jsonld` source file.

* [x] **[COMPLETED] Step 1.0: Shared Term Registry, Cross-Reference Graph, CSS & Base Page Shell** *(verified green via Jest)*
  * [x] **1.0.1:** Created `scripts/spec-docs/term-registry.mjs` implementing `resolveTermPathInfo`, `classifyTermKind` (incl. `rdfs:Datatype` → `'Datatype'`), full predicate extraction with duplicate-`@id` merging and reserved-`index` guard, `{{VERSION}}`-fixed context reverse indexing, and cross-reference graph construction (`buildTermRegistry`).
  * [x] **1.0.2:** Created `src/branding/css/spec-docs.css` implementing all Contract 3 classes and fixed the nested-depth double-slash home link in `src/branding/header.js`.
  * [x] **1.0.3:** Created `scripts/spec-docs/html-helpers.mjs` implementing `escapeHtml`, `escapeAttr`, `renderI18nSpan`, `formatPredicateValue`, 3-way `resolveTermHref`, `renderBadge`, `renderFactTable`, `renderPropertyTable`, `renderCollapsibleList`, `renderUniversalSections` (incl. collapsible `context-mappings` and `rdfs:seeAlso`), `renderCollapsibleJsonLd`, and `renderTermPageShell`.
  * [x] **1.0.4:** Added Jest unit tests in `testing/integration/spec-docs-generation.test.js` covering all Step 1.0 contracts and edge cases.

* [x] **[COMPLETED] Step 1.1: Properties in Default `dppk:` Namespace** (`dist/spec/{{VERSION}}/terms/<prop>.html`) *(verified in Jest, Playwright & IDE browser)*
  * [x] **1.1.1:** Created `scripts/spec-docs/render-property-page.mjs` using Contracts 2–5 and wired `generateCanonicalTermPages(...)` into `scripts/generate-spec-docs.mjs` (filtering to default-namespace properties).
  * [x] **1.1.2:** Added Jest fixture & full-build integration tests in `testing/integration/spec-docs-generation.test.js` verifying `dppk:` properties (`uniqueProductIdentifier.html`, `componentPercentage.html`, `gtin.html`, `digitalProductPassportId.html`, plus fixture `owl:AnnotationProperty`, `owl:deprecated`, `extraPredicates`, `emittedTermIds` gating, preserved redirect, valid root `data-i18n-key` attributes, and zero `[object Object]`).
  * [x] **1.1.3:** Created `testing/integration/playwright/term-docs.spec.js` loading representative default-namespace property pages, verifying CSS/header/unit badges/collapsible JSON-LD/zero console errors and dynamic `LanguageManager` switching (`en` → `de` → `fr`) + persistence across pages.

* [x] **[COMPLETED] Step 1.2: Properties in Sub-Namespaces `dppk-<ns>:`** (`dist/spec/{{VERSION}}/terms/<ns>/<prop>.html`) *(verified in Jest, Playwright & IDE browser)*
  * [x] **1.2.1:** Enable emission for sub-namespace properties (`tyre/`, `epd/`, `eprel/`, `dopc/`, `signature/`, etc.) via `render-property-page.mjs` and verify nested relative paths (`../../../../branding/...`, `../...` cross-namespace links, and namespace breadcrumb `terms / <ns> / <prop>`).
  * [x] **1.2.2:** Add Jest fixture & full-build integration tests verifying sub-namespace properties (e.g., `tyre/tyreClass.html`, `tyre/tyreSectionWidth.html`, `epd/gwp.html`, `signature/cryptosuite.html`) render all attributes, cross-namespace links (domain, range, unit + symbol, visibility), and context mappings accurately.
  * [x] **1.2.3:** Extend `testing/integration/playwright/term-docs.spec.js` to verify sub-namespace property pages load cleanly, emitted cross-namespace links return HTTP 200, and language switching updates labels & comments.

* [x] **[COMPLETED] Step 1.3: Classes & Datatypes in Default `dppk:` Namespace** (`dist/spec/{{VERSION}}/terms/<Class>.html`) *(verified in Jest, Playwright & IDE browser)*
  * [x] **1.3.1:** Updated `scripts/spec-docs/render-class-page.mjs`, `scripts/spec-docs/term-registry.mjs`, `scripts/spec-docs/html-helpers.mjs`, and `src/branding/css/spec-docs.css` using Contracts 2–6 (alphabetical `localName` sorting across all reverse-index lists, `Instances` table with optional `Symbol` column for `@type` instantiations like `Unit.html`, `Class Details` placed directly above `JSON-LD Definition` while `Datatype Details` stays at top, zero Mermaid).
  * [x] **1.3.2:** Updated Jest fixture & full-build integration tests verifying default-namespace classes & datatypes (`Product.html`, `DigitalProductPassport.html`, `Organization.html`, `Unit.html`, `Component.html`, `KgWeightLiteral.html`) render `localName`-sorted direct + inherited properties, `Instances`, section ordering, zero Mermaid, valid i18n keys, and zero `[object Object]`.
  * [x] **1.3.3:** Updated `testing/integration/playwright/term-docs.spec.js` to verify zero Mermaid, `Product.html` property sorting & section order, `Unit.html` `Instances` table + language switching, and Class → Property navigation.

* [x] **[COMPLETED] Step 1.4: Classes in Sub-Namespaces `dppk-<ns>:`** (`dist/spec/{{VERSION}}/terms/<ns>/<Class>.html`) *(verified in Jest & IDE browser)*
  * [x] **1.4.1:** Enabled emission for non-enum sub-namespace classes (`tyre/Tyre.html`, `eprel/EprelRegistration.html`, `signature/CryptographicProof.html`, `epd/ImpactValues.html`) via `render-class-page.mjs` and `scripts/generate-spec-docs.mjs`, verifying cross-namespace superclass breadcrumbs (`dppk:Product > dppk-tyre:Tyre`, `dppk:RelatedResource > dppk:Certification > dppk-eprel:EprelRegistration`), inherited properties linked across `../`, and `localName` sorting.
  * [x] **1.4.2:** Added Jest fixture & full-build integration tests in `testing/integration/spec-docs-generation.test.js` verifying sub-namespace class & datatype pages (including cross-namespace inheritance, 4-level paths, property sorting, and preserved namespace redirects).
  * [x] **1.4.3:** Extended `testing/integration/playwright/term-docs.spec.js` to verify sub-namespace class pages, cross-namespace breadcrumb navigation (`../Product.html`), and dynamic language switching.

* [x] **[COMPLETED] Step 1.5: Enumeration Classes (`owl:oneOf`) — Default `dppk:` & Sub-Namespaces `dppk-<ns>:`** *(verified in Jest & IDE browser)*
  * [x] **1.5.1:** Added the `enum-values` section (`owl:oneOf` preserving declaration order + appended typed instances without duplicates, with linked member ID, localized `rdfs:label`, and localized `rdfs:comment`) inside `scripts/spec-docs/render-class-page.mjs` and enabled emission for both default (`VisibilityValue.html`, `GranularityValue.html`) and sub-namespace (`tyre/TyreClassValue.html`, `tyre/TyreLabelGradeValue.html`, `signature/ProofPurposeValue.html`, etc.) enumeration classes.
  * [x] **1.5.2:** Added Jest fixture & full-build integration tests in `testing/integration/spec-docs-generation.test.js` for both default and sub-namespace enumeration classes.
  * [x] **1.5.3:** Extended `testing/integration/playwright/term-docs.spec.js` to verify enumeration class pages, `owl:oneOf` ordering, and dynamic language switching across enum member labels/comments.

* [x] **[COMPLETED] Step 1.6: Enumeration Values / Individuals & Units — Default `dppk:` & Sub-Namespaces `dppk-<ns>:`** *(verified in Jest, Playwright & IDE browser)*
  * [x] **1.6.1:** Created `scripts/spec-docs/render-individual-page.mjs` using Contracts 2–5 (deduplicated `Enumeration` vs `Instance of`, prominent `dppk:unitSymbol` badge for `dppk:Unit` individuals, structurally derived `Used as value of`, QUDT/external `skos:*` alignments, and generic structural collapsible reverse sections via `referencedByPredicate` for `Used as <Predicate> in definitions of:`) and enabled 100% emission for all remaining terms (`Public.html`, `AuthorityOnly.html`, `tyre/TyreClassC1.html`, `unit/Kilogram.html`, `unit/Millimeter.html`, etc.).
  * [x] **1.6.2:** Added Jest fixture & full-build integration tests for both default and sub-namespace enumeration individuals, units, and generic structural predicate backlinks.
  * [x] **1.6.3:** Extended `testing/integration/playwright/term-docs.spec.js` to verify individual & unit pages, round-trip navigation (`Tyre` → `tyreClass` → `TyreClassValue` → `TyreClassC1`, and `tyreSectionWidth` → `Millimeter` → `Unit`), and language switching.

* [x] **[COMPLETED] Step 1.7: Full-Build Verification & Manual IDE Browser Inspection Checkpoint** *(verified in Jest, Playwright & IDE browser)*
  * [x] **1.7.1:** Added full-build invariant test in `testing/integration/spec-docs-generation.test.js` asserting: 100% of non-`owl:Ontology` `@graph` terms have a generated page, preserved `terms/index.html` & `terms/<ns>/index.html` redirects remain intact, 100% relative `href` link integrity across every generated term page, **zero** `.pending-term-link` spans remain, **zero** `[object Object]` strings appear, every `data-i18n-key` emitted in generated term HTML exists in root `index.i18n.json`, and existing site links/tests have zero regressions.
  * [x] **1.7.2:** Rebuilt and verified Jest + Playwright suites and inspected every kind/namespace in the IDE built-in browser.
  * [x] **1.7.3:** Captured and resolved every review item test-first (deduplicated `Enumeration`, `Used as value of`, generic structural `Used as <Predicate> in definitions of:`).

* [x] **[COMPLETED] Step 1.8: Table Layout Polish** *(verified in Jest, Playwright & IDE browser)*
  * [x] **1.8.1:** Streamlined class property tables (`renderPropertyTable` / `renderUnifiedPropertyTable`) to Schema.org's crisp 3-column layout (**`Property` | `Expected Type` | `Description`** — dropping `Unit` and `Visibility`), stacked `<Label><br><code>(CURIE)</code>`, and unified Direct Properties + Inherited Properties into a single multi-`<tbody>` table (`data-section="properties"`, with full-width `Properties from <Ancestor>` group headers).
  * [x] **1.8.2:** Improved `.spec-table` baseline CSS in `src/branding/css/spec-docs.css`: `white-space: nowrap` on `.term-unit-symbol-badge`, `.col-symbol-cell`, and table CURIEs (never breaking hyphenated namespaces at `-`), balanced `34% / 26% / 40%` column weights, `overflow-wrap: break-word`, and `.table-scroll-wrapper` (`overflow-x: auto`).
  * [x] **1.8.3:** Dropped JS column-toggle/drag-resize chrome (`spec-table-controls.js`) per visual review — the 3-column unified tables are clean and readable as pure static HTML/CSS like Schema.org.

---

### [COMPLETED] Step 2: Migrate All Site Links to Canonical Term Pages & Upgrade Module / Context / Explorer Docs

*Goal:* Connect every documentation entry point (Context Descriptions, Module/Sector Overviews, Global Vocabulary Index, and Ontology Explorer) to the canonical term pages under `dist/spec/{{VERSION}}/terms/`, keeping `crawler.test.js` 100% green at every atomic step. *(Old duplicate per-module `<Class>.html` pages are retired alongside root `index.html` cleanup in Step 3 so `index.html` never has dangling links.)*

* [x] **[COMPLETED] Step 2.1: Upgrade Context Description Pages (`spec/contexts/{{VERSION}}/<ctx>/index.html`)** *(verified in Jest, Crawler, Playwright & IDE browser)*
  * [x] **2.1.1:** Created `scripts/spec-docs/render-context-page.mjs` powered by `TermRegistry`, `html-helpers.mjs`, and `spec-docs.css`: header card with canonical URL + raw `.jsonld` link, sibling-linked Imported Contexts, Namespace Prefixes table, and full dotted-path Term Mappings table (`JSON Key Path | Mapped Term | [Expanded By] | Label`) linking every Keystone class, property, enum value, and unit directly to `../../../{{VERSION}}/terms/[<ns>/]<LocalName>.html` (with clean CURIE links + localized 24-language `Label` column, plus external links & JSON-LD keyword aliases), fixing the `{{VERSION}}` lookup bug.
  * [x] **2.1.2:** Wired `renderContextDescriptionPage` into `scripts/generate-spec-docs.mjs` (building `TermRegistry` once and sharing it across Context Descriptions and Canonical Term Pages).
  * [x] **2.1.3:** Added Jest fixture + real-`dist` link-integrity tests in `testing/integration/spec-docs-generation.test.js` and bidirectional navigation Playwright tests in `testing/integration/playwright/term-docs.spec.js`.

* [x] **[COMPLETED] Step 2.2: Overhaul Module & Sector Overview Pages (`spec/ontology/{{VERSION}}/<core|sectors>/<Module>/index.html`)** *(verified in Jest, Crawler, Playwright & IDE browser; sector modules use "Sector-Specific ..." headings)*
  * [x] **2.2.1:** Created `scripts/spec-docs/render-module-page.mjs` powered by `TermRegistry` (`registry.modules`), `html-helpers.mjs`, and `spec-docs.css`, eliminating the jarring Classes-vs-unlinked-Properties split: shows module metadata, sources, linked imports, raw `.jsonld`, and cohesive linked tables for Classes & Datatypes, Enumerations (with inline pill links to ordered `owl:oneOf` values), Properties (3-column Schema.org table linked to canonical pages with preserved row anchor IDs), Annotation Properties, Units (with single-line symbol badges), and Other Individuals.
  * [x] **2.2.2:** Wired into `scripts/generate-spec-docs.mjs` and added Jest + Playwright tests (keeping legacy `<Class>.html` intact until Step 3 `index.html` migration).

* [x] **[COMPLETED] Step 2.3: Upgrade Global Vocabulary Index (`spec/ontology/{{VERSION}}/index.html`)** *(verified in Jest, Crawler, Playwright & IDE browser)*
  * [x] **2.3.1:** Created `scripts/spec-docs/render-global-index-page.mjs` powered by `TermRegistry` + `spec-docs.css` + `loadHeader`, fixing broken 2-level asset paths to 3-level (`../../../...`), adding section jump navigation & Core/Sector module links, and linking 100% of every Class, Datatype, Enumeration, Enumeration Member, Property, Annotation Property, Unit, and Individual across all namespaces directly to `../../{{VERSION}}/terms/[<ns>/]<LocalName>.html` with 24-language support.
  * [x] **2.3.2:** Added Jest fixture + real-`dist` 100% coverage & link-integrity tests and Playwright verification tests.

* [x] **[COMPLETED] Step 2.4: Migrate Ontology Explorer (`src/lib/ontology-indexer.js`, `src/lib/ontology-loader.js`, `src/explorer/explorer.js`)** *(verified in Jest, Playwright & IDE browser)*
  * [x] **2.4.1:** Preserved full `curie`, `namespace`, `rawDomain`, `rawRange`, `rawUnit`, and `rawSubClassOf` in `src/lib/ontology-loader.js` (while keeping `localName` map keys and unit symbol resolution intact for Wizard compatibility) and updated `src/lib/ontology-indexer.js` + `src/explorer/explorer.js` so every Explorer term, domain, range, superclass, and unit link points to canonical `../spec/{{VERSION}}/terms/[<ns>/]<LocalName>.html` pages, fixed `--keystone-blue` link styling in `src/explorer/explorer.css`, and added tiered relevance-ranked `searchIndex` prioritizing exact/prefix name & localized label matches over description matches.
  * [x] **2.4.2:** Updated unit tests (`testing/unit/lib/ontology-loader.test.js`, `testing/unit/lib/ontology-indexer.test.js`) and Playwright test (`testing/integration/playwright/explorer.spec.js`).

* [x] **[COMPLETED] Step 2.5: Full-Site Crawler & Regression Verification** *(verified green via full `npm run build && npm test`)*
  * [x] **2.5.1:** Ran full Jest suite (55 suites), `crawler.test.js` (0 broken links across all canonical term pages, Context Descriptions, Module Overviews, and Global Vocabulary Index), and full Playwright suite.

---

### [COMPLETED] Step 3: Streamline `index.html`, Dedicated Hub Pages, Retire Duplicate `<Class>.html` Pages & Docs Cleanup

* [x] **[COMPLETED] Step 3.1: Upgrade & Create Styled Hub Index Pages (`scripts/spec-docs/render-hub-pages.mjs`)** *(verified green via full `npm test` & visually approved in browser)*
  * [x] **3.1.1:** Created `scripts/spec-docs/render-hub-pages.mjs` powered by `spec-docs.css` + `loadHeader` + `LanguageManager` rendering: Ontology Module Directories (`spec/ontology/{{VERSION}}/core/index.html`, `spec/ontology/{{VERSION}}/sectors/index.html`), Context Index (`spec/contexts/{{VERSION}}/index.html`, renamed from "Context Explorer" and unifying Context + v3 JSON-LD + Latest Alias), Latest Context Files Index (`spec/contexts/index.html`, also fixing a legacy duplicate-file recursion bug), Validation Rules Hub (`spec/validation/{{VERSION}}/index.html` for all JSON Schemas & SHACL Shapes), and Reference Examples Hub (`spec/examples/index.html` for all DPP examples & EPCIS integration), plus added the `dpp-ontology.jsonld` master entry-point link to the Global Vocabulary Index header card.
  * [x] **3.1.2:** Wired all hub page generators into `scripts/generate-spec-docs.mjs` and added Jest + Playwright tests.
  * [x] **3.1.3:** Test-first bug fixes & Step 3.1 polish *(verified green via full `npm test` & visually approved in browser)*:
    * [x] **3.1.3a (Red):** Added failing-first Jest (`spec-docs-generation.test.js`) and Playwright (`term-docs.spec.js`) tests for: table horizontal overflow across desktop (`1280×800`) & narrow (`900×800`) viewports, unescaped JS template leaks (`escapeHtml(` / `escapeAttr(` / `' + `), `formatArtifactTitle` edge cases, Validation schema ordering (`DPP Root → Shared / Core → Sector`), deprecated JSON Schema badge (`battery.schema.json`), stacked hub table column alignment, Context row non-duplication, Global Vocabulary Index → `core/` & `sectors/` links, module 3-step breadcrumbs, `/spec/contexts/index.html` Playwright coverage, and 100% on-disk hub file coverage.
    * [x] **3.1.3b (Green — CSS overflow & table alignment):** Updated `src/branding/css/spec-docs.css` (`overflow-wrap: anywhere` on `.spec-table td`/`.fact-table td`, `table-layout: fixed` scoped to percentage-`<colgroup>` tables so `col.col-symbol` stays shrink-to-fit, removed blanket `white-space: nowrap` on `class-properties`/`context-term-mappings` cells, `.spec-table td code { font-size: 0.85em; }`, plus consistent `<colgroup>` widths for hub tables).
    * [x] **3.1.3c (Green — Hub & navigation fixes):** Fixed `scripts/spec-docs/render-hub-pages.mjs` (`${escapeAttr(version)}` / `${escapeHtml(version)}` on line 187, `formatArtifactTitle` non-trailing `V\d+` / `SHACL Shapes` / CamelCase + `DoPC` / `Iron & Steel` / `to` / `EU` / `LMT`, reordered JSON Schemas to `DPP Root → Shared / Core → Sector`, surfaced `Deprecated` badge via `deprecatedSchemas` from schema JSON without adding untranslated prose descriptions, dropped redundant 3rd filename on `contexts/v3/index.html`, distinguished `contexts/v3/...` vs `contexts/...` links with a `.term-note` explanation, added `<colgroup>` + `data-table-id` on hub tables, cross-linked `core/` ↔ `sectors/`), linked `spec/ontology/v3/index.html` (`render-global-index-page.mjs`) to `./core/index.html` & `./sectors/index.html`, expanded module breadcrumbs in `render-module-page.mjs` to `Vocabulary Index (v3) / Core|Sector Modules / <Module>`, passed detected `deprecatedSchemas` from `scripts/generate-spec-docs.mjs`, and updated `testing/integration/latest-contexts.test.js`. *(Contexts remain flat for now so client URLs stay intact.)*

* [x] **[COMPLETED] Step 3.2: Streamline Root `index.html` & `scripts/update-index-html.mjs` (Zero Raw File Dumps)** *(verified green via full `npm test` & visually approved in browser)*
  * [x] **3.2.1:** Replaced the 100+ raw file/class lists on `index.html` with concise layer descriptions and crisp hub links to Global Vocabulary Index, Context Index (`v3`, renamed from "Context Descriptions", without redundant sub-directory/latest links on `index.html`), Validation Rules (`v3`), and Reference Examples.
  * [x] **3.2.2:** Handled `crawler.mjs` landmine for standalone DPP HTML example renderings (`spec/examples/html/*.html` inline CSS checked via `<style>` instead of `keystone-style.css` while keeping image/link checks active).
  * [x] **3.2.3:** Simplified `scripts/update-index-html.mjs` and updated `testing/integration/index-html-generation.test.js`, `testing/integration/latest-contexts.test.js`, `testing/integration/index-html-structure.test.js`, and `testing/integration/playwright/term-docs.spec.js`.

* [x] **[COMPLETED] Step 3.3: Retire Duplicate Per-Module `<Class>.html` Pages & Clean Up Legacy Generators** *(verified green via clean `npm test`, `crawler.test.js` 0 broken links, & full Playwright suite)*
  * [x] **3.3.1:** Stopped generating duplicate per-module `<Class>.html` files under `dist/spec/ontology/{{VERSION}}/<core|sectors>/<Module>/` and removed all dead legacy generators & parsers from `scripts/generate-spec-docs.mjs` (reduced from 1,411 → 392 lines).
  * [x] **3.3.2:** Updated obsolete assertions in `testing/integration/spec-docs-generation.test.js` (with full-build invariant asserting zero per-module `<Class>.html` duplicates remain), `testing/integration/class-links.test.js`, and `testing/integration/playwright/spec-docs-i18n.spec.js`, removed retired `testing/unit/mermaid-generator.test.js`, and verified full clean `npm test` (including `crawler.test.js` with 0 broken links).

* [x] **[COMPLETED] Step 3.4: Update Documentation (`scripts/README.md`)**
  * [x] **3.4.1:** Documented `scripts/spec-docs/` (all 9 ESM modules), hub page generators, streamlined `update-index-html.mjs`, and the canonical `dist/spec/{{VERSION}}/terms/` architecture in `scripts/README.md`.

---

### [COMPLETED] Step 4: UI Chrome Internationalization (24-Language Machine-Consensus Round)

* [x] **4.1: Audit UI Chrome Strings & Add Automated Crawler i18n Gate**
  * [x] **4.1.1:** Added untranslated UI string detector to `testing/scripts/crawler.mjs` + `testing/integration/crawler.test.js` and triaged all 952 live crawler findings against static audit across `index.html`, all 8 `scripts/spec-docs/` renderers, and `dist/util/index.html` (identifying 7 reusable keys, **165 new keys** in 17 batches of ≤10 keys, and 5 false-positive fixes 4A–4E).
* [x] **4.2: Translate All 165 Keys into 24 EU Languages via Machine-Consensus (`docs/translation-workflow.md`)**
  * [x] **4.2.1:** Ran 17 parallel Translation Workers (≤10 keys each into isolated `scratch/i18n-batch-01.json` … `i18n-batch-17.json`, built-in tools only, zero shell commands).
  * [x] **4.2.2:** Ran consecutive Auditor Workers per batch until all 17/17 batches reached zero-change consensus (`CONSENSUS: PERFECT`).
  * [x] **4.2.3:** Merged all 17 verified batches (165 keys × 24 EU languages = 3,960 entries) cleanly into root `index.i18n.json`.
* [x] **4.3: Wire `data-i18n-key` & `translate="no"` Attributes Across Renderers & Update Tests**
  * [x] **4.3.1:** Wired `data-i18n-key` (7 reused + 165 new keys) and `translate="no"` (fixes 4B–4E) across `index.html`, `scripts/update-index-html.mjs`, and all 8 `scripts/spec-docs/*.mjs` renderers (plus fix 4A in `testing/scripts/crawler.mjs`).
  * [x] **4.3.2:** Updated exact-markup assertions in `testing/integration/spec-docs-generation.test.js`, `testing/integration/index-html-generation.test.js`, `testing/integration/latest-contexts.test.js`, and `testing/integration/context-docs-generation.test.js`, and added the Step 4 Playwright UI-chrome localization suite in `testing/integration/playwright/term-docs.spec.js`.
* [x] **4.4: Final Verification & Design Doc Completion**
  * [x] **4.4.1:** Verified full `npm test` (`validate-ontology-integrity.mjs`, `validate-i18n.mjs`, all 54 Jest suites, `crawler.test.js` with **0 broken links and 0 untranslated UI strings**, and full Playwright E2E suite passing 100%). Ready to rename this design doc with `-COMPLETED.md`.
