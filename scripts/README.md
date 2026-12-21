# Scripts Directory

This directory contains all the automation, build, validation, and maintenance scripts for the DPP Keystone project.

## General Workflow

> **CRITICAL WORKFLOW RULE:** Between any file changes, the only command you need to run to update the build targets is `npm run build` (which invokes `build-and-clean.mjs`). This is automatically run when executing `npm test` to ensure tests always run against the latest code.
> 
> **CRITICAL AI INSTRUCTION:** AI Agents MUST NOT independently run `npm run build`, `npm test`, or execute these scripts directly in a shell. Always ask the user to run the appropriate commands in the terminal.

> **STYLE GUIDELINE:** All Node.js scripts in this repository must consistently use ES Modules syntax (`import`/`export`) and the `.mjs` file extension. Avoid CommonJS (`require`) and `.cjs` or `.js` extensions for scripts.

Detailed documentation for each script is located directly within the scripts themselves as header comments. Use the following index to determine which script is relevant to your current task, and then read the script file for implementation details.

### Build and Deployment
*   [`build-and-clean.mjs`](build-and-clean.mjs): The primary build orchestrator. Cleans targets, lints JSON, strips comments, and generates the `dist/` folder.
*   [`clean.mjs`](clean.mjs): Utility to remove the `dist/` directory.
*   [`bundle-vendor.mjs`](bundle-vendor.mjs): Bundles Node dependencies (AJV, PapaParse) into browser-compatible ESM modules inside `src/lib/vendor/`.

### Formatting and Linting
*   [`compact-json.mjs`](compact-json.mjs): Standardizes the visual layout of JSON/JSON-LD source files without stripping comments.

### HTML Generation & Documentation
*   [`generate-example-html.mjs`](generate-example-html.mjs): Renders standalone HTML example pages under `src/examples/html/` from JSON/JSONC DPP examples under `src/examples/`, reusing `api/src/lib/html-generator-server.js` (including Schema.org JSON-LD embedding and ontology label/unit lookup).
*   [`generate-spec-docs.mjs`](generate-spec-docs.mjs): **CRITICAL SCRIPT.** Orchestrator for all static HTML specification documentation. Builds the unified `TermRegistry` once from the ontology and context files and delegates rendering to the modular ESM renderers under [`spec-docs/`](spec-docs/) (all sharing [`../src/branding/css/spec-docs.css`](../src/branding/css/spec-docs.css)) to generate:
    *   **Canonical Schema.org-style Term Pages** (`dist/spec/{{VERSION}}/terms/[<ns>/]<LocalName>.html`) for 100% of ontology terms (classes, datatypes, enumerations, enumeration values, properties, annotation properties, units, and individuals — replacing the legacy per-module `<Class>.html` duplicates).
    *   **Module & Sector Overviews** (`dist/spec/ontology/{{VERSION}}/<core|sectors>/<Module>/index.html`), **Ontology Module Directories** (`core/index.html`, `sectors/index.html`), and the **Global Vocabulary Index** (`dist/spec/ontology/{{VERSION}}/index.html`).
    *   **Context Index** (`dist/spec/contexts/{{VERSION}}/index.html`), **Latest Contexts Index** (`dist/spec/contexts/index.html`), and per-context **Context Description** pages (`dist/spec/contexts/{{VERSION}}/<ctx>/index.html`).
    *   **Validation Rules Hub** (`dist/spec/validation/{{VERSION}}/index.html`) and **Reference Examples Hub** (`dist/spec/examples/index.html`).
    > **MAINTENANCE RULE:** You MUST update this orchestrator (and its `spec-docs/` modules) and add corresponding tests any time a new convention is introduced, a new external dependency is added, a new type of JSON-LD vocabulary/annotation is used, or if the directory structure changes in any way.
    *   **`spec-docs/` Modules:**
        *   [`spec-docs/term-registry.mjs`](spec-docs/term-registry.mjs): Unified `TermRegistry` builder, namespace/path resolver, term kind classifier, duplicate-`@id` merger, JSON-LD context reverse-indexer, and cross-reference graph builder.
        *   [`spec-docs/html-helpers.mjs`](spec-docs/html-helpers.mjs): Shared HTML escaping, 24-language `renderI18nSpan`, universal link resolver, base page shell, badges, fact/property tables, collapsible reverse lists, and universal sections (context mappings, legislative sources, governing standards, alignments, additional annotations, English-projected JSON-LD).
        *   [`spec-docs/render-property-page.mjs`](spec-docs/render-property-page.mjs): Renders canonical term pages for `ObjectProperty`, `DatatypeProperty`, `AnnotationProperty`, and `Property` terms.
        *   [`spec-docs/render-class-page.mjs`](spec-docs/render-class-page.mjs): Renders canonical term pages for `Class`, `Datatype`, and `EnumerationClass` terms (hierarchy breadcrumbs, unified direct & inherited properties, enumeration values, instances, subtypes, and range backlinks).
        *   [`spec-docs/render-individual-page.mjs`](spec-docs/render-individual-page.mjs): Renders canonical term pages for `Unit`, `EnumerationMember`, and `NamedIndividual` terms (unit symbols, enumeration membership, and reverse predicate usage).
        *   [`spec-docs/render-context-page.mjs`](spec-docs/render-context-page.mjs): Renders per-context Description pages (`dist/spec/contexts/{{VERSION}}/<ctx>/index.html`) with imported contexts, prefixes, and dotted-path term mappings linked to canonical term pages.
        *   [`spec-docs/render-module-page.mjs`](spec-docs/render-module-page.mjs): Renders Module & Sector Overview pages (`dist/spec/ontology/{{VERSION}}/<core|sectors>/<Module>/index.html`) with categorized tables linked to canonical term pages.
        *   [`spec-docs/render-global-index-page.mjs`](spec-docs/render-global-index-page.mjs): Renders the Global Vocabulary Index (`dist/spec/ontology/{{VERSION}}/index.html`) linking 100% of registered ontology terms across all namespaces to their canonical term pages.
        *   [`spec-docs/render-hub-pages.mjs`](spec-docs/render-hub-pages.mjs): Renders styled hub index pages for Ontology Module Directories (`core/`, `sectors/`), Context Index (`contexts/{{VERSION}}/`), Latest Contexts Index (`contexts/`), Validation Rules (`validation/{{VERSION}}/`), and Reference Examples (`examples/`).
*   [`update-index-html.mjs`](update-index-html.mjs): Streamlined root page builder invoked by `build-and-clean.mjs`. Expands `{{VERSION}}` placeholders, rewrites the `language-manager.js` import path, injects baseline English translations from `index.i18n.json` into `dist/index.html`, and generates `dist/util/index.html` for public JavaScript utilities (no longer injecting raw file or class list dumps onto root `index.html`).

### Diagnostics & Utilities
*   [`scan-schema-types.mjs`](scan-schema-types.mjs): A helpful debugging utility that scans all compiled JSON Schemas to list every unique `type` and `format` currently in use. Highly useful when expanding the Wizard UI to ensure you've built widgets for all required data types.
*   [`tag-html.mjs`](tag-html.mjs): Automates i18n extraction. **Workflow tip:** build a regular hardcoded HTML page, verify it looks good in the browser, and then run this script to automatically inject `data-i18n-key` tags and extract the strings to a JSON file.

### Ontology Utilities
*   [`strip-ontology-annotations.mjs`](strip-ontology-annotations.mjs): Strips all non-English `rdfs:label` and `rdfs:comment` translations from the source ontology, creating a lightweight `_stripped` copy. **Crucial workflow step for AI agents to save context window space when researching ontologies.**

### Validation & Integrity
*   [`validate-i18n.mjs`](validate-i18n.mjs): Ensures every `data-i18n-key` referenced in HTML or JS has a corresponding entry in the translation resource files.
*   [`validate-ontology-integrity.mjs`](validate-ontology-integrity.mjs): The ultimate gatekeeper script. Loads the entire 3-layer architecture (Ontologies, Contexts, Schemas) and audits it for type consistency, correct cross-referencing, metadata completeness, and strict 24-language translation enforcement.
*   [`verify-live-preview.mjs`](verify-live-preview.mjs): Manually-invoked live HTTPS verification script (`npm run test:live-preview`, or `node scripts/verify-live-preview.mjs [branch|main]`). Verifies HTTP 200 resolution of deployed contexts/ontologies/schemas, meta-refresh redirects for all vocabulary term namespaces, pure-network JSON-LD expansion of example DPPs, and live SHACL validation against deployed shapes.

### Remote Live API Verification
*   [`test-remote-api.mjs`](test-remote-api.mjs): Core parameterized runner that performs a `/health` preflight check and executes all remote-feasible HTTP API integration suites (`api-health`, `api-keystone-validate`, `api-ec-validate`, `api-ec-adapt`, `api-render`, and the HTTP tests in `api-security-hardening`) against any target `http://` or `https://` API base URL (`node scripts/test-remote-api.mjs <baseUrl>`).
*   [`test-remote-api-test.mjs`](test-remote-api-test.mjs): Wrapper targeting the live Cloud Run staging deployment (`https://dpp-keystone-api-staging-603578230716.europe-west1.run.app`, shortcut: `npm run test:api:test-env`).
*   [`test-remote-api-prod.mjs`](test-remote-api-prod.mjs): Wrapper targeting the permanent production API domain (`https://api.dpp-keystone.org`, shortcut: `npm run test:api:prod`).

*(More scripts will be documented here as we analyze them...)*
