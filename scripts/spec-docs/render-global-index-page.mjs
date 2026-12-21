/**
 * @file render-global-index-page.mjs
 * @description Renders the upgraded Schema.org-style Global Vocabulary Index
 * (`dist/spec/ontology/{{VERSION}}/index.html`) powered by `TermRegistry`,
 * `html-helpers.mjs`, and `spec-docs.css` (Step 2.3).
 *
 * Fixes broken legacy 2-level asset paths and links 100% of all registered
 * ontology terms across all namespaces directly to their canonical term pages
 * under `dist/spec/{{VERSION}}/terms/`.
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

function compareTermsByLocalName(a, b) {
    const cmp = a.localName.toLowerCase().localeCompare(b.localName.toLowerCase());
    return cmp !== 0 ? cmp : a.curie.localeCompare(b.curie);
}

/**
 * Renders the complete Global Vocabulary Index HTML page
 * (`dist/spec/ontology/{{VERSION}}/index.html`).
 *
 * @param {object} params
 * @param {string} params.currentHtmlPath - Output HTML file path
 * @param {string} params.termsRootDir - Path to `dist/spec/{{VERSION}}/terms`
 * @param {string} params.ontologyDir - Path to `dist/spec/ontology/{{VERSION}}`
 * @param {string} params.distDir - Path to `dist/spec`
 * @param {object} params.registry - Built `TermRegistry` from `term-registry.mjs`
 * @returns {string}
 */
export function renderGlobalVocabularyIndexPage({
    currentHtmlPath,
    termsRootDir,
    ontologyDir,
    distDir,
    registry,
    hasMasterOntology = false
}) {
    const version = registry?.version || 'v3';
    const siteRootDir = join(distDir, '..');
    const relativePathToRoot = relative(dirname(currentHtmlPath), siteRootDir).replace(/\\/g, '/');

    const linkOpts = {
        context: registry?.prefixMap || {},
        currentHtmlPath,
        termsRootDir,
        ontologyDir,
        distDir,
        registry
    };

    const allTerms = registry?.allTerms || [];
    const classes = allTerms
        .filter((t) => t.kind === 'Class' || t.kind === 'Datatype')
        .sort(compareTermsByLocalName);
    const enumerations = allTerms
        .filter((t) => t.kind === 'EnumerationClass')
        .sort(compareTermsByLocalName);
    const properties = allTerms
        .filter((t) => t.kind === 'ObjectProperty' || t.kind === 'DatatypeProperty' || t.kind === 'Property')
        .sort(compareTermsByLocalName);
    const annotationProperties = allTerms
        .filter((t) => t.kind === 'AnnotationProperty')
        .sort(compareTermsByLocalName);
    const units = allTerms
        .filter((t) => t.kind === 'Unit')
        .sort(compareTermsByLocalName);

    const coveredEnumMembers = new Set();
    for (const enumTerm of enumerations) {
        for (const m of enumTerm.oneOf || []) coveredEnumMembers.add(m);
        for (const inst of enumTerm.instances || []) coveredEnumMembers.add(inst);
    }

    const otherIndividuals = allTerms
        .filter((t) =>
            (t.kind === 'EnumerationMember' || t.kind === 'NamedIndividual')
            && !coveredEnumMembers.has(t.curie)
        )
        .sort(compareTermsByLocalName);

    const allModules = registry?.modules ? Array.from(registry.modules.values()) : [];
    const coreModules = allModules
        .filter((m) => m.module === 'core')
        .sort((a, b) => a.dirName.localeCompare(b.dirName));
    const sectorModules = allModules
        .filter((m) => m.module === 'sectors')
        .sort((a, b) => a.dirName.localeCompare(b.dirName));

    // Jump navigation pills with live item counts
    const jumpLinks = [];
    if (allModules.length > 0) jumpLinks.push({ href: '#modules', key: 'spec-modules', label: 'Modules', count: allModules.length });
    if (classes.length > 0) jumpLinks.push({ href: '#classes', key: 'spec-sec-classes', label: 'Classes', count: classes.length });
    if (enumerations.length > 0) jumpLinks.push({ href: '#enumerations', key: 'spec-sec-enumerations', label: 'Enumerations', count: enumerations.length });
    if (properties.length > 0) jumpLinks.push({ href: '#properties', key: 'properties-header', label: 'Properties', count: properties.length });
    if (annotationProperties.length > 0) jumpLinks.push({ href: '#annotation-properties', key: 'spec-sec-annotation-properties', label: 'Annotation Properties', count: annotationProperties.length });
    if (units.length > 0) jumpLinks.push({ href: '#units', key: 'spec-sec-units', label: 'Units', count: units.length });
    if (otherIndividuals.length > 0) jumpLinks.push({ href: '#individuals', key: 'spec-sec-individuals', label: 'Individuals', count: otherIndividuals.length });

    const jumpNavHtml = jumpLinks.length > 0
        ? `<nav class="term-jump-nav" aria-label="Jump to section">
            <ul class="pill-list">${jumpLinks.map((j) => `<li><a href="${escapeAttr(j.href)}" class="pill-link"><span data-i18n-key="${j.key}">${escapeHtml(j.label)}</span> (${j.count})</a></li>`).join('')}</ul>
        </nav>`
        : '';

    // 1. Header Card
    const coreCountHtml = coreModules.length > 0
        ? `<a href="./core/index.html">${coreModules.length} <span data-i18n-key="spec-core">Core</span></a>`
        : `${coreModules.length} <span data-i18n-key="spec-core">Core</span>`;
    const sectorCountHtml = sectorModules.length > 0
        ? `<a href="./sectors/index.html">${sectorModules.length} <span data-i18n-key="spec-sector">Sector</span></a>`
        : `${sectorModules.length} <span data-i18n-key="spec-sector">Sector</span>`;

    const headerCardHtml = `<section class="term-card" data-section="header">
        <div class="term-header">
            <h1 class="term-title">
                <span data-i18n-key="spec-global-vocab-title">DPP Keystone Vocabulary Index</span>
                <span class="term-label-subtitle"><span data-i18n-key="spec-global-vocab-subtitle">Complete Reference of Ontology Terms</span> (${escapeHtml(version)})</span>
            </h1>
            <div class="term-badges">${renderBadge(version, 'class')}</div>
        </div>
        <div class="term-meta-bar">
            <div class="term-defined-in"><strong><span data-i18n-key="spec-meta-total-terms">Total Terms</span>:</strong> ${allTerms.length}</div>
            <div class="term-defined-in"><strong><span data-i18n-key="spec-modules">Modules</span>:</strong> ${coreCountHtml}, ${sectorCountHtml}</div>
            ${hasMasterOntology ? '<div class="term-defined-in"><strong><span data-i18n-key="spec-meta-master-ontology">Master Ontology</span>:</strong> <a href="./dpp-ontology.jsonld">dpp-ontology.jsonld</a></div>' : ''}
            <div class="term-defined-in"><strong><span data-i18n-key="spec-meta-interactive-search">Interactive Search</span>:</strong> <a href="${escapeAttr(relativePathToRoot)}/explorer/index.html" data-i18n-key="spec-ontology-explorer-plain">Ontology Explorer</a></div>
        </div>
        ${jumpNavHtml}
    </section>`;

    const sections = [headerCardHtml];

    // 2. Ontology Modules
    if (allModules.length > 0) {
        const renderModuleList = (mods) => mods.map((mod) => {
            const overviewHref = `./${mod.module}/${mod.dirName}/index.html`;
            const rawHref = `./${mod.relativeOntologyPath}`;
            return `<li><a href="${escapeAttr(overviewHref)}">${renderI18nSpan(mod.title)}</a> (<a href="${escapeAttr(rawHref)}">JSON-LD</a>)</li>`;
        }).join('\n');

        const coreBlock = coreModules.length > 0
            ? `<h3 class="term-subsection-heading"><a href="./core/index.html" data-i18n-key="spec-core-modules">Core Modules</a></h3><ul>${renderModuleList(coreModules)}</ul>`
            : '';
        const sectorBlock = sectorModules.length > 0
            ? `<h3 class="term-subsection-heading"><a href="./sectors/index.html" data-i18n-key="spec-sector-modules">Sector Modules</a></h3><ul>${renderModuleList(sectorModules)}</ul>`
            : '';

        sections.push(`<section class="term-section" id="modules" data-section="modules">
        <h2 data-i18n-key="spec-sec-ontology-modules">Ontology Modules</h2>
        ${coreBlock}
        ${sectorBlock}
    </section>`);
    }

    // 3. Classes & Datatypes
    if (classes.length > 0) {
        const hasDatatypes = classes.some((t) => t.kind === 'Datatype');
        const headingText = hasDatatypes ? 'Classes &amp; Datatypes' : 'Classes';
        const headingKey = hasDatatypes ? 'spec-sec-classes-datatypes' : 'spec-sec-classes';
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

        sections.push(`<section class="term-section" id="classes" data-section="classes">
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

    // 4. Enumerations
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

        sections.push(`<section class="term-section" id="enumerations" data-section="enumerations">
        <h2 data-i18n-key="spec-sec-enumerations">Enumerations</h2>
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

    // 5. Properties
    if (properties.length > 0) {
        const propsTableHtml = renderPropertyTable(
            properties.map((p) => p.curie),
            linkOpts
        );
        sections.push(`<section class="term-section" id="properties" data-section="properties">
        <h2><span data-i18n-key="properties-header">Properties</span></h2>
        ${propsTableHtml}
    </section>`);
    }

    // 6. Annotation Properties
    if (annotationProperties.length > 0) {
        const annotTableHtml = renderPropertyTable(
            annotationProperties.map((p) => p.curie),
            linkOpts
        );
        sections.push(`<section class="term-section" id="annotation-properties" data-section="annotation-properties">
        <h2 data-i18n-key="spec-sec-annotation-properties">Annotation Properties</h2>
        ${annotTableHtml}
    </section>`);
    }

    // 7. Units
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

        sections.push(`<section class="term-section" id="units" data-section="units">
        <h2 data-i18n-key="spec-sec-units">Units</h2>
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

    // 8. Other Individuals (guarantees 100% coverage of registry.allTerms)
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

        sections.push(`<section class="term-section" id="individuals" data-section="individuals">
        <h2 data-i18n-key="spec-sec-individuals">Individuals</h2>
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

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>DPP Keystone Vocabulary Index (${escapeHtml(version)}) | DPP Keystone</title>
    <link rel="stylesheet" href="${escapeAttr(relativePathToRoot)}/branding/css/keystone-style.css">
    <link rel="stylesheet" href="${escapeAttr(relativePathToRoot)}/branding/css/spec-docs.css">
</head>
<body>
    <div class="container">
        <div id="dpp-header-container"></div>
        <main class="term-page" data-page-kind="global-vocabulary-index" data-version="${escapeAttr(version)}">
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
