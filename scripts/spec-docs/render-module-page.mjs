/**
 * @file render-module-page.mjs
 * @description Renders Schema.org-style Module & Sector Overview pages
 * (`dist/spec/ontology/{{VERSION}}/<core|sectors>/<Module>/index.html`) powered
 * by `TermRegistry`, `html-helpers.mjs`, and `spec-docs.css` (Step 2.2).
 *
 * Replaces the legacy flat Classes bullet list + unlinked Properties table with
 * cohesive, cleanly categorized tables where every Class, Datatype, Enumeration,
 * Enumeration Value, Property, Annotation Property, Unit, and Individual links
 * directly to its canonical term page under `dist/spec/{{VERSION}}/terms/`.
 */
import { dirname, join, relative } from 'path';
import {
    escapeAttr,
    escapeHtml,
    renderBadge,
    renderI18nSpan,
    renderPropertyTable,
    renderTermLink
} from './html-helpers.mjs';

const MODULE_IMPORT_PATH_REGEX = /\/(core|sectors)\/([^/#?]+\.jsonld)$/;

/**
 * Sorts TermRecords alphabetically by `localName` (case-insensitive), matching Schema.org
 * and Step 1.3–1.8 canonical term page ordering.
 */
function compareTermsByLocalName(a, b) {
    const cmp = a.localName.toLowerCase().localeCompare(b.localName.toLowerCase());
    return cmp !== 0 ? cmp : a.curie.localeCompare(b.curie);
}

/**
 * Resolves an `owl:imports` IRI to a registered `ModuleRecord` in `registry.modules` if present.
 */
function findImportedModule(importIri, registry) {
    if (!importIri || !registry?.modules) return null;
    for (const mod of registry.modules.values()) {
        if (mod.canonicalIri === importIri) {
            return mod;
        }
    }
    const pathMatch = importIri.match(MODULE_IMPORT_PATH_REGEX);
    if (pathMatch) {
        const relKey = `${pathMatch[1]}/${pathMatch[2]}`;
        if (registry.modules.has(relKey)) {
            return registry.modules.get(relKey);
        }
    }
    return null;
}

/**
 * Renders a complete standalone Module or Sector Overview HTML page
 * (`dist/spec/ontology/{{VERSION}}/<core|sectors>/<Module>/index.html`).
 *
 * @param {object} params
 * @param {object} params.moduleRecord - Module record from `registry.modules`
 * @param {string} params.currentHtmlPath - Output HTML file path
 * @param {string} params.termsRootDir - Path to `dist/spec/{{VERSION}}/terms`
 * @param {string} params.ontologyDir - Path to `dist/spec/ontology/{{VERSION}}`
 * @param {string} params.distDir - Path to `dist/spec`
 * @param {object} params.registry - Built `TermRegistry` from `term-registry.mjs`
 * @returns {string}
 */
export function renderModuleOverviewPage({
    moduleRecord,
    currentHtmlPath,
    termsRootDir,
    ontologyDir,
    distDir,
    registry
}) {
    const version = registry?.version || 'v3';
    const isSector = moduleRecord.module === 'sectors';
    const parentHubLabel = isSector ? 'Sector Ontology Modules' : 'Core Ontology Modules';
    const parentHubKey = isSector ? 'spec-sector-ontology-modules' : 'spec-core-ontology-modules';

    const siteRootDir = join(distDir, '..');
    const relativePathToRoot = relative(dirname(currentHtmlPath), siteRootDir).replace(/\\/g, '/');
    const vocabIndexHref = relative(
        dirname(currentHtmlPath),
        join(ontologyDir, 'index.html')
    ).replace(/\\/g, '/');
    const parentIndexHref = relative(
        dirname(currentHtmlPath),
        join(ontologyDir, moduleRecord.module, 'index.html')
    ).replace(/\\/g, '/');
    const rawFileHref = relative(
        dirname(currentHtmlPath),
        join(ontologyDir, moduleRecord.relativeOntologyPath)
    ).replace(/\\/g, '/');

    const linkOpts = {
        context: registry?.prefixMap || {},
        currentHtmlPath,
        termsRootDir,
        ontologyDir,
        distDir,
        registry
    };

    // 1. Header Card
    const moduleBadge = isSector
        ? renderBadge('Sector Module', 'enum', 'spec-badge-sector-module')
        : renderBadge('Core Module', 'class', 'spec-badge-core-module');
    const descriptionHtml = moduleRecord.description?.text
        ? `<p class="term-description">${renderI18nSpan(moduleRecord.description)}</p>`
        : '';

    const headerCardHtml = `<section class="term-card" data-section="header">
        <nav class="term-breadcrumbs" aria-label="Ontology module hierarchy">
            <div class="term-breadcrumb-row"><a href="${escapeAttr(vocabIndexHref)}"><span data-i18n-key="spec-vocabulary-index">Vocabulary Index</span> (${escapeHtml(version)})</a><span class="term-breadcrumb-sep">/</span><a href="${escapeAttr(parentIndexHref)}" data-i18n-key="${parentHubKey}">${escapeHtml(parentHubLabel)}</a><span class="term-breadcrumb-sep">/</span><span translate="no">${escapeHtml(moduleRecord.dirName)}</span></div>
        </nav>
        <div class="term-header">
            <h1 class="term-title">
                ${renderI18nSpan(moduleRecord.title)}
                <span class="term-label-subtitle">${escapeHtml(moduleRecord.relativeOntologyPath)}</span>
            </h1>
            <div class="term-badges">${moduleBadge}</div>
        </div>
        <div class="term-meta-bar">
            <div class="term-iri"><strong><span data-i18n-key="spec-meta-canonical-iri">Canonical IRI</span>:</strong> <code>${escapeHtml(moduleRecord.canonicalIri)}</code></div>
            <div class="term-defined-in"><strong><span data-i18n-key="spec-meta-raw-ontology-file">Raw Ontology File</span>:</strong> <a href="${escapeAttr(rawFileHref)}">${escapeHtml(moduleRecord.fileName)}</a></div>
        </div>
        ${descriptionHtml}
    </section>`;

    // 2. Categorize terms defined in this module
    const moduleTerms = (moduleRecord.termCuries || [])
        .map((curie) => registry.byCurie.get(curie))
        .filter(Boolean);

    const classes = moduleTerms
        .filter((t) => t.kind === 'Class' || t.kind === 'Datatype')
        .sort(compareTermsByLocalName);
    const enumerations = moduleTerms
        .filter((t) => t.kind === 'EnumerationClass')
        .sort(compareTermsByLocalName);
    const properties = moduleTerms
        .filter((t) => t.kind === 'ObjectProperty' || t.kind === 'DatatypeProperty' || t.kind === 'Property')
        .sort(compareTermsByLocalName);
    const annotationProperties = moduleTerms
        .filter((t) => t.kind === 'AnnotationProperty')
        .sort(compareTermsByLocalName);
    const units = moduleTerms
        .filter((t) => t.kind === 'Unit')
        .sort(compareTermsByLocalName);

    // Track enumeration values already surfaced inline inside this module's Enumerations table
    const coveredEnumMembers = new Set();
    for (const enumTerm of enumerations) {
        for (const m of enumTerm.oneOf || []) coveredEnumMembers.add(m);
        for (const inst of enumTerm.instances || []) coveredEnumMembers.add(inst);
    }

    const otherIndividuals = moduleTerms
        .filter((t) =>
            (t.kind === 'EnumerationMember' || t.kind === 'NamedIndividual')
            && !coveredEnumMembers.has(t.curie)
        )
        .sort(compareTermsByLocalName);

    const sectionPrefix = isSector ? 'Sector-Specific ' : '';
    const sections = [headerCardHtml];

    // 3. Classes & Datatypes
    if (classes.length > 0) {
        const hasDatatypes = classes.some((t) => t.kind === 'Datatype');
        const headingText = `${sectionPrefix}${hasDatatypes ? 'Classes &amp; Datatypes' : 'Classes'}`;
        const headingKey = isSector
            ? (hasDatatypes ? 'spec-sec-sector-classes-datatypes' : 'spec-sec-sector-classes')
            : (hasDatatypes ? 'spec-sec-classes-datatypes' : 'spec-sec-classes');
        const classRowsHtml = classes.map((cls) => {
            const nameHtml = renderTermLink(cls.curie, linkOpts, { showLabel: true, stackCurie: true });
            let superHtml = '—';
            if (cls.subClassOf.length > 0) {
                superHtml = cls.subClassOf.map((sc) => renderTermLink(sc, linkOpts)).join(', ');
            } else if (cls.kind === 'Datatype') {
                superHtml = renderTermLink('rdfs:Datatype', linkOpts);
            }
            const descHtml = cls.comment?.text ? renderI18nSpan(cls.comment) : '—';
            return `<tr>
                <td>${nameHtml}</td>
                <td>${superHtml}</td>
                <td>${descHtml}</td>
            </tr>`;
        }).join('\n');

        sections.push(`<section class="term-section" data-section="classes">
        <h2 data-i18n-key="${headingKey}">${headingText}</h2>
        <div class="table-scroll-wrapper"><table class="spec-table" data-table-id="module-classes">
            <colgroup>
                <col class="col-class">
                <col class="col-superclass">
                <col class="col-description">
            </colgroup>
            <thead>
                <tr>
                    <th data-col-key="class" data-i18n-key="spec-kind-class">Class</th>
                    <th data-col-key="superclass" data-i18n-key="spec-fact-sub-class-of">Sub-class of</th>
                    <th data-col-key="description" data-i18n-key="description-column">Description</th>
                </tr>
            </thead>
            <tbody>
                ${classRowsHtml}
            </tbody>
        </table></div>
    </section>`);
    }

    // 4. Enumerations (with inline linked owl:oneOf values in declaration order)
    if (enumerations.length > 0) {
        const enumRowsHtml = enumerations.map((enumTerm) => {
            const nameHtml = renderTermLink(enumTerm.curie, linkOpts, { showLabel: true, stackCurie: true });
            const orderedMembers = [...(enumTerm.oneOf || [])];
            for (const inst of enumTerm.instances || []) {
                if (!orderedMembers.includes(inst)) {
                    orderedMembers.push(inst);
                }
            }
            const valuesHtml = orderedMembers.length > 0
                ? `<ul class="pill-list">${orderedMembers.map((m) => `<li>${renderTermLink(m, linkOpts, { labelOnly: true, className: 'pill-link' })}</li>`).join('')}</ul>`
                : '—';
            const descHtml = enumTerm.comment?.text ? renderI18nSpan(enumTerm.comment) : '—';
            return `<tr>
                <td>${nameHtml}</td>
                <td>${valuesHtml}</td>
                <td>${descHtml}</td>
            </tr>`;
        }).join('\n');

        sections.push(`<section class="term-section" data-section="enumerations">
        <h2 data-i18n-key="${isSector ? 'spec-sec-sector-enumerations' : 'spec-sec-enumerations'}">${sectionPrefix}Enumerations</h2>
        <div class="table-scroll-wrapper"><table class="spec-table" data-table-id="module-enumerations">
            <colgroup>
                <col class="col-enumeration">
                <col class="col-values">
                <col class="col-description">
            </colgroup>
            <thead>
                <tr>
                    <th data-col-key="enumeration" data-i18n-key="spec-col-enumeration">Enumeration</th>
                    <th data-col-key="values" data-i18n-key="spec-col-values">Values</th>
                    <th data-col-key="description" data-i18n-key="description-column">Description</th>
                </tr>
            </thead>
            <tbody>
                ${enumRowsHtml}
            </tbody>
        </table></div>
    </section>`);
    }

    // 5. Properties (3-column Schema.org table linked to canonical pages, preserving row anchor IDs)
    if (properties.length > 0) {
        const propsTableHtml = renderPropertyTable(
            properties.map((p) => p.curie),
            { ...linkOpts, addRowIds: true }
        );
        const propsHeadingKey = isSector ? 'spec-sec-sector-properties' : 'properties-header';
        const propsHeadingText = isSector ? 'Sector-Specific Properties' : 'Properties';
        sections.push(`<section class="term-section" data-section="properties">
        <h2 data-i18n-key="${propsHeadingKey}">${propsHeadingText}</h2>
        ${propsTableHtml}
    </section>`);
    }

    // 6. Annotation Properties
    if (annotationProperties.length > 0) {
        const annotTableHtml = renderPropertyTable(
            annotationProperties.map((p) => p.curie),
            { ...linkOpts, addRowIds: true }
        );
        sections.push(`<section class="term-section" data-section="annotation-properties">
        <h2 data-i18n-key="${isSector ? 'spec-sec-sector-annotation-properties' : 'spec-sec-annotation-properties'}">${sectionPrefix}Annotation Properties</h2>
        ${annotTableHtml}
    </section>`);
    }

    // 7. Units (with single-line symbol badges)
    if (units.length > 0) {
        const unitRowsHtml = units.map((u) => {
            const nameHtml = renderTermLink(u.curie, linkOpts, { showLabel: true, stackCurie: true });
            const symbolHtml = u.unitSymbol
                ? `<span class="term-unit-symbol-badge">${escapeHtml(u.unitSymbol)}</span>`
                : '—';
            const descHtml = u.comment?.text ? renderI18nSpan(u.comment) : '—';
            return `<tr>
                <td>${nameHtml}</td>
                <td class="col-symbol-cell">${symbolHtml}</td>
                <td>${descHtml}</td>
            </tr>`;
        }).join('\n');

        sections.push(`<section class="term-section" data-section="units">
        <h2 data-i18n-key="${isSector ? 'spec-sec-sector-units' : 'spec-sec-units'}">${sectionPrefix}Units</h2>
        <div class="table-scroll-wrapper"><table class="spec-table" data-table-id="module-units">
            <colgroup>
                <col class="col-instance">
                <col class="col-symbol">
                <col class="col-description">
            </colgroup>
            <thead>
                <tr>
                    <th data-col-key="unit" data-i18n-key="spec-kind-unit">Unit</th>
                    <th data-col-key="symbol" data-i18n-key="spec-col-symbol">Symbol</th>
                    <th data-col-key="description" data-i18n-key="description-column">Description</th>
                </tr>
            </thead>
            <tbody>
                ${unitRowsHtml}
            </tbody>
        </table></div>
    </section>`);
    }

    // 8. Other Individuals (safety net for standalone NamedIndividuals or cross-module enum members)
    if (otherIndividuals.length > 0) {
        const indRowsHtml = otherIndividuals.map((ind) => {
            const nameHtml = renderTermLink(ind.curie, linkOpts, { showLabel: true, stackCurie: true });
            const typesHtml = ind.rdfTypes.length > 0
                ? ind.rdfTypes.map((rt) => renderTermLink(rt, linkOpts)).join(', ')
                : '—';
            const descHtml = ind.comment?.text ? renderI18nSpan(ind.comment) : '—';
            return `<tr>
                <td>${nameHtml}</td>
                <td>${typesHtml}</td>
                <td>${descHtml}</td>
            </tr>`;
        }).join('\n');

        sections.push(`<section class="term-section" data-section="individuals">
        <h2 data-i18n-key="${isSector ? 'spec-sec-sector-individuals' : 'spec-sec-individuals'}">${sectionPrefix}Individuals</h2>
        <div class="table-scroll-wrapper"><table class="spec-table" data-table-id="module-individuals">
            <colgroup>
                <col class="col-instance">
                <col class="col-type">
                <col class="col-description">
            </colgroup>
            <thead>
                <tr>
                    <th data-col-key="individual" data-i18n-key="spec-col-individual">Individual</th>
                    <th data-col-key="type" data-i18n-key="spec-col-type">Type</th>
                    <th data-col-key="description" data-i18n-key="description-column">Description</th>
                </tr>
            </thead>
            <tbody>
                ${indRowsHtml}
            </tbody>
        </table></div>
    </section>`);
    }

    // 9. Imported Modules (owl:imports linked to sibling/cross-directory Module Overview pages)
    if (moduleRecord.imports && moduleRecord.imports.length > 0) {
        const importItemsHtml = moduleRecord.imports.map((impIri) => {
            const targetMod = findImportedModule(impIri, registry);
            if (targetMod) {
                const targetOverviewHref = relative(
                    dirname(currentHtmlPath),
                    join(ontologyDir, targetMod.module, targetMod.dirName, 'index.html')
                ).replace(/\\/g, '/');
                const targetRawHref = relative(
                    dirname(currentHtmlPath),
                    join(ontologyDir, targetMod.relativeOntologyPath)
                ).replace(/\\/g, '/');
                return `<li><a href="${escapeAttr(targetOverviewHref)}">${renderI18nSpan(targetMod.title)}</a> (<a href="${escapeAttr(targetRawHref)}">JSON-LD</a>)</li>`;
            }
            if (impIri.startsWith('http://') || impIri.startsWith('https://')) {
                return `<li><a href="${escapeAttr(impIri)}" target="_blank" rel="noopener noreferrer">${escapeHtml(impIri)}</a></li>`;
            }
            return `<li><code>${escapeHtml(impIri)}</code></li>`;
        }).join('\n');

        sections.push(`<section class="term-section" data-section="imports">
        <h2 data-i18n-key="spec-sec-imported-modules">Imported Modules</h2>
        <ul>
            ${importItemsHtml}
        </ul>
    </section>`);
    }

    // 10. Module-level Sources & Attribution (dcterms:source)
    if (moduleRecord.sources && moduleRecord.sources.length > 0) {
        const sourceItemsHtml = moduleRecord.sources.map((src) => {
            if (src.id && src.label) {
                if (src.id.startsWith('http://') || src.id.startsWith('https://')) {
                    return `<li><a href="${escapeAttr(src.id)}" target="_blank" rel="noopener noreferrer">${renderI18nSpan(src.label)}</a></li>`;
                }
                return `<li>${renderI18nSpan(src.label)} (<code>${escapeHtml(src.id)}</code>)</li>`;
            }
            if (src.id) {
                if (src.id.startsWith('http://') || src.id.startsWith('https://')) {
                    return `<li><a href="${escapeAttr(src.id)}" target="_blank" rel="noopener noreferrer">${escapeHtml(src.id)}</a></li>`;
                }
                return `<li><code>${escapeHtml(src.id)}</code></li>`;
            }
            return `<li>${renderI18nSpan(src.label)}</li>`;
        }).join('\n');

        sections.push(`<section class="term-section" data-section="sources">
        <h2 data-i18n-key="spec-sec-sources-attribution">Sources &amp; Attribution</h2>
        <ul>
            ${sourceItemsHtml}
        </ul>
    </section>`);
    }

    // 11. Module-level Governing Standards (dppk:governedBy)
    if (moduleRecord.governedBy && moduleRecord.governedBy.length > 0) {
        const govItemsHtml = moduleRecord.governedBy
            .map((g) => `<li><code>${escapeHtml(g)}</code></li>`)
            .join('\n');
        sections.push(`<section class="term-section" data-section="governing-standards">
        <h2 data-i18n-key="spec-sec-governing-standards">Governing Standards</h2>
        <ul>
            ${govItemsHtml}
        </ul>
    </section>`);
    }

    const pageTitle = `${moduleRecord.title?.text || moduleRecord.dirName} | DPP Keystone`;

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(pageTitle)}</title>
    <link rel="stylesheet" href="${escapeAttr(relativePathToRoot)}/branding/css/keystone-style.css">
    <link rel="stylesheet" href="${escapeAttr(relativePathToRoot)}/branding/css/spec-docs.css">
</head>
<body>
    <div class="container">
        <div id="dpp-header-container"></div>
        <main class="term-page" data-page-kind="module-overview" data-module-type="${escapeAttr(moduleRecord.module)}" data-module-path="${escapeAttr(moduleRecord.relativeOntologyPath)}">
            ${sections.join('\n')}
        </main>
        <footer>
            <p><small><a href="${escapeAttr(relativePathToRoot)}/index.html" data-i18n-key="spec-footer-part-of">Part of the DPP Keystone project</a> | <a href="${escapeAttr(relativePathToRoot)}/impressum.html" data-i18n-key="spec-footer-legal-notice">Impressum / Legal Notice</a></small></p>
        </footer>
    </div>
    <script type="module">
        import { loadHeader } from '${escapeAttr(relativePathToRoot)}/branding/header.js';
        import { LanguageManager } from '${escapeAttr(relativePathToRoot)}/lib/language-manager.js';
        loadHeader('dpp-header-container', '${escapeAttr(relativePathToRoot)}');
        LanguageManager.init('${escapeAttr(relativePathToRoot)}/index.i18n.json');
    </script>
</body>
</html>
`;
}
