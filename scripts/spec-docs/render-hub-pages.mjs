/**
 * @file render-hub-pages.mjs
 * @description Renders styled Schema.org-consistent hub index pages for
 * Ontology Module Directories (`core/`, `sectors/`), Context Descriptions
 * (`contexts/v3/`, `contexts/`), Validation Rules (`validation/v3/`), and
 * Reference Examples (`examples/`) (Step 3.1).
 */
import { basename, dirname, extname, join, relative } from 'path';
import {
    escapeAttr,
    escapeHtml,
    renderBadge,
    renderI18nSpan
} from './html-helpers.mjs';

/**
 * Formats a hyphenated/camel filename into a readable English title.
 * e.g. `dpp-tyre.context.jsonld` -> `DPP Tyre Context`
 *      `battery-ev.schema.json` -> `Battery EV Schema`
 *      `tyre-dpp-v1.json` -> `Tyre DPP`
 */
function formatArtifactTitle(fileName) {
    let stem = basename(fileName, extname(fileName))
        .replace(/-shapes\.shacl$/i, ' SHACL Shapes')
        .replace(/\.schema$/i, ' Schema')
        .replace(/\.context$/i, ' Context')
        .replace(/\.shacl$/i, ' SHACL')
        .replace(/-shapes$/i, ' Shapes');

    // Protect mixed-case DoPC acronym before CamelCase splitting
    stem = stem.replace(/DoPC/g, ' \x01 ');

    stem = stem
        .replace(/[-_]+/g, ' ')
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
        .replace(/\bv\d+\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim();

    return stem
        .replace(/\b[a-z]/g, (c) => c.toUpperCase())
        .replace(/\x01/g, 'DoPC')
        .replace(/\bDpp\b/gi, 'DPP')
        .replace(/\bEpd\b/gi, 'EPD')
        .replace(/\bEprel\b/gi, 'EPREL')
        .replace(/\bDopc\b/gi, 'DoPC')
        .replace(/\bMtc\b/gi, 'MTC')
        .replace(/\bEc\b/gi, 'EC')
        .replace(/\bEv\b/gi, 'EV')
        .replace(/\bLmv\b/gi, 'LMV')
        .replace(/\bLmt\b/gi, 'LMT')
        .replace(/\bEu\b/gi, 'EU')
        .replace(/\bEpcis\b/gi, 'EPCIS')
        .replace(/\bShacl\b/gi, 'SHACL')
        .replace(/\bJson Ld\b/gi, 'JSON-LD')
        .replace(/\bJsonld\b/gi, 'JSON-LD')
        .replace(/\bIron Steel\b/g, 'Iron & Steel')
        .replace(/(\S)\s+To\b/g, '$1 to')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Shared standalone HTML shell for all Step 3.1 hub index pages.
 */
function renderHubPageShell({
    title,
    pageKind,
    dataAttrs = '',
    bodyHtml,
    currentHtmlPath,
    distDir
}) {
    const siteRootDir = join(distDir, '..');
    const relativePathToRoot = relative(dirname(currentHtmlPath), siteRootDir).replace(/\\/g, '/');

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(title)} | DPP Keystone</title>
    <link rel="stylesheet" href="${escapeAttr(relativePathToRoot)}/branding/css/keystone-style.css">
    <link rel="stylesheet" href="${escapeAttr(relativePathToRoot)}/branding/css/spec-docs.css">
</head>
<body>
    <div class="container">
        <div id="dpp-header-container"></div>
        <main class="term-page" data-page-kind="${escapeAttr(pageKind)}"${dataAttrs}>
            ${bodyHtml}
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

/**
 * Renders `dist/spec/ontology/{{VERSION}}/<core|sectors>/index.html`.
 */
export function renderOntologyDirectoryIndexPage({
    moduleType,
    modules,
    currentHtmlPath,
    distDir,
    version
}) {
    const isSectors = moduleType === 'sectors';
    const heading = isSectors ? 'Sector Ontology Modules' : 'Core Ontology Modules';
    const headingKey = isSectors ? 'spec-sector-ontology-modules' : 'spec-core-ontology-modules';
    const badgeLabel = isSectors ? 'Sector Modules' : 'Core Modules';
    const badgeKey = isSectors ? 'spec-sector-modules' : 'spec-core-modules';
    const badgeMod = isSectors ? 'enum' : 'class';
    const subtitleText = isSectors
        ? 'Industry-specific DPP vocabulary extensions'
        : 'Shared cross-sector DPP building blocks';
    const subtitleKey = isSectors ? 'spec-hub-sectors-subtitle' : 'spec-hub-core-subtitle';

    const sortedModules = [...modules].sort((a, b) => a.dirName.localeCompare(b.dirName));

    const siblingLinkHtml = isSectors
        ? '<div class="term-defined-in"><strong><span data-i18n-key="spec-core-modules">Core Modules</span>:</strong> <a href="../core/index.html" data-i18n-key="spec-core-ontology-modules">Core Ontology Modules</a></div>'
        : '<div class="term-defined-in"><strong><span data-i18n-key="spec-sector-modules">Sector Modules</span>:</strong> <a href="../sectors/index.html" data-i18n-key="spec-sector-ontology-modules">Sector Ontology Modules</a></div>';

    const headerHtml = `<section class="term-card" data-section="header">
        <nav class="term-breadcrumbs" aria-label="Ontology hierarchy">
            <div class="term-breadcrumb-row"><a href="../index.html"><span data-i18n-key="spec-vocabulary-index">Vocabulary Index</span> (${escapeHtml(version)})</a><span class="term-breadcrumb-sep">/</span><span data-i18n-key="${headingKey}">${escapeHtml(heading)}</span></div>
        </nav>
        <div class="term-header">
            <h1 class="term-title">
                <span data-i18n-key="${headingKey}">${escapeHtml(heading)}</span>
                <span class="term-label-subtitle"><span data-i18n-key="${subtitleKey}">${escapeHtml(subtitleText)}</span> (${escapeHtml(version)})</span>
            </h1>
            <div class="term-badges">${renderBadge(badgeLabel, badgeMod, badgeKey)}</div>
        </div>
        <div class="term-meta-bar">
            <div class="term-defined-in"><strong><span data-i18n-key="spec-modules">Modules</span>:</strong> ${sortedModules.length}</div>
            <div class="term-defined-in"><strong><span data-i18n-key="spec-meta-all-terms">All Terms</span>:</strong> <a href="../index.html"><span data-i18n-key="spec-global-vocab-index">Global Vocabulary Index</span> (${escapeHtml(version)})</a></div>
            ${siblingLinkHtml}
        </div>
    </section>`;

    const rowsHtml = sortedModules.map((mod) => {
        const overviewHref = `./${mod.dirName}/index.html`;
        const rawHref = `./${mod.fileName}`;
        const descHtml = mod.description?.text ? renderI18nSpan(mod.description) : '—';
        return `<tr>
            <td><a href="${escapeAttr(overviewHref)}">${renderI18nSpan(mod.title)}</a></td>
            <td><a href="${escapeAttr(rawHref)}"><code>${escapeHtml(mod.fileName)}</code></a></td>
            <td>${descHtml}</td>
        </tr>`;
    }).join('\n');

    const tableSectionHtml = `<section class="term-section" data-section="modules">
        <h2 data-i18n-key="${headingKey}">${escapeHtml(heading)}</h2>
        <div class="table-scroll-wrapper"><table class="spec-table" data-table-id="hub-modules">
            <colgroup>
                <col class="col-hub-module">
                <col class="col-hub-file">
                <col class="col-description">
            </colgroup>
            <thead>
                <tr>
                    <th data-col-key="module" data-i18n-key="spec-col-module-overview">Module Overview</th>
                    <th data-col-key="raw-file" data-i18n-key="spec-col-jsonld-source">JSON-LD Source</th>
                    <th data-col-key="description" data-i18n-key="description-column">Description</th>
                </tr>
            </thead>
            <tbody>
                ${rowsHtml}
            </tbody>
        </table></div>
    </section>`;

    return renderHubPageShell({
        title: `${heading} (${version})`,
        pageKind: 'ontology-directory-index',
        dataAttrs: ` data-module-type="${escapeAttr(moduleType)}"`,
        bodyHtml: `${headerHtml}\n${tableSectionHtml}`,
        currentHtmlPath,
        distDir
    });
}

/**
 * Renders `dist/spec/contexts/{{VERSION}}/index.html` (Context Descriptions Hub).
 */
export function renderContextDirectoryIndexPage({
    files,
    latestFilesSet = new Set(),
    currentHtmlPath,
    distDir,
    version
}) {
    const sortedFiles = [...files].sort((a, b) => a.name.localeCompare(b.name));
    const hasLatest = sortedFiles.some((f) => latestFilesSet.has(basename(f.name)));

    const headerHtml = `<section class="term-card" data-section="header">
        <div class="term-header">
            <h1 class="term-title">
                <span data-i18n-key="spec-context-index">Context Index</span> (${escapeHtml(version)})
                <span class="term-label-subtitle" data-i18n-key="spec-hub-contexts-subtitle">JSON-LD implementation contexts and canonical term mappings</span>
            </h1>
            <div class="term-badges">${renderBadge(version, 'class')}</div>
        </div>
        <div class="term-meta-bar">
            <div class="term-defined-in"><strong><span data-i18n-key="spec-contexts">Contexts</span>:</strong> ${sortedFiles.length}</div>
            ${hasLatest ? '<div class="term-defined-in"><strong><span data-i18n-key="spec-meta-unversioned-aliases">Unversioned Aliases</span>:</strong> <a href="../index.html" data-i18n-key="spec-latest-context-files">Latest Context Files</a></div>' : ''}
            <div class="term-defined-in"><strong><span data-i18n-key="spec-meta-vocabulary">Vocabulary</span>:</strong> <a href="../../ontology/${escapeAttr(version)}/index.html"><span data-i18n-key="spec-global-vocab-index">Global Vocabulary Index</span> (${escapeHtml(version)})</a></div>
        </div>
    </section>`;

    const rowsHtml = sortedFiles.map((file) => {
        const fileName = basename(file.name);
        const dirName = file.dirName || fileName.replace(/\.jsonld$/, '');
        const descHref = `./${dirName}/index.html`;
        const rawHref = `./${fileName}`;
        const latestCell = hasLatest
            ? (latestFilesSet.has(fileName)
                ? `<td><a href="../${escapeAttr(fileName)}"><code>contexts/${escapeHtml(fileName)}</code></a></td>`
                : '<td>—</td>')
            : '';

        return `<tr>
            <td><a href="${escapeAttr(descHref)}"><span translate="no">${escapeHtml(formatArtifactTitle(fileName))}</span></a></td>
            <td><a href="${escapeAttr(rawHref)}"><code>contexts/${escapeHtml(version)}/${escapeHtml(fileName)}</code></a></td>
            ${latestCell}
        </tr>`;
    }).join('\n');

    const colgroupHtml = hasLatest
        ? `<colgroup>
                <col class="col-hub-title">
                <col class="col-hub-file">
                <col class="col-hub-latest">
            </colgroup>`
        : `<colgroup>
                <col class="col-hub-title-wide">
                <col class="col-hub-file-wide">
            </colgroup>`;

    const versionedNoteHtml = hasLatest
        ? `<p class="term-note"><span data-i18n-key="spec-hub-contexts-version-note">Use a versioned URL to pin a DPP payload to a specific release, or an unversioned latest alias to always track the newest published release</span> (<code>spec/contexts/${escapeHtml(version)}/...</code> / <code>spec/contexts/...</code>).</p>`
        : '';

    const tableSectionHtml = `<section class="term-section" data-section="contexts">
        <h2 data-i18n-key="spec-sec-jsonld-contexts">JSON-LD Contexts</h2>
        ${versionedNoteHtml}
        <div class="table-scroll-wrapper"><table class="spec-table" data-table-id="hub-contexts">
            ${colgroupHtml}
            <thead>
                <tr>
                    <th data-col-key="context-description" data-i18n-key="spec-kind-context">Context</th>
                    <th data-col-key="versioned-file"><span data-i18n-key="spec-col-versioned-jsonld">Versioned JSON-LD</span> (${escapeHtml(version)})</th>
                    ${hasLatest ? '<th data-col-key="latest-file" data-i18n-key="spec-col-latest-alias">Latest Alias</th>' : ''}
                </tr>
            </thead>
            <tbody>
                ${rowsHtml}
            </tbody>
        </table></div>
    </section>`;

    return renderHubPageShell({
        title: `Context Index (${version})`,
        pageKind: 'context-directory-index',
        dataAttrs: ` data-version="${escapeAttr(version)}"`,
        bodyHtml: `${headerHtml}\n${tableSectionHtml}`,
        currentHtmlPath,
        distDir
    });
}

/**
 * Renders `dist/spec/contexts/index.html` (Latest Unversioned Context Files Hub).
 */
export function renderLatestContextsIndexPage({
    files,
    versionedFilesSet = new Set(),
    currentHtmlPath,
    distDir,
    version
}) {
    const sortedFiles = [...files].sort((a, b) => a.name.localeCompare(b.name));

    const headerHtml = `<section class="term-card" data-section="header">
        <div class="term-header">
            <h1 class="term-title">
                <span data-i18n-key="spec-hub-latest-contexts-title">Latest JSON-LD Context Files</span>
                <span class="term-label-subtitle"><span data-i18n-key="spec-hub-latest-contexts-subtitle">Unversioned context URLs tracking the current release</span> (${escapeHtml(version)})</span>
            </h1>
            <div class="term-badges">${renderBadge('Latest', 'property', 'spec-badge-latest')}</div>
        </div>
        <div class="term-meta-bar">
            <div class="term-defined-in"><strong><span data-i18n-key="spec-context-files">Context Files</span>:</strong> ${sortedFiles.length}</div>
            <div class="term-defined-in"><strong><span data-i18n-key="spec-meta-index">Index</span>:</strong> <a href="./${escapeAttr(version)}/index.html"><span data-i18n-key="spec-context-index">Context Index</span> (${escapeHtml(version)})</a></div>
        </div>
        <p class="term-description"><span data-i18n-key="spec-hub-latest-contexts-desc">These unversioned URLs always resolve to the latest published version of the DPP Keystone JSON-LD contexts</span> (${escapeHtml(version)}).</p>
    </section>`;

    const rowsHtml = sortedFiles.map((file) => {
        const fileName = basename(file.name);
        const dirName = fileName.replace(/\.jsonld$/, '');
        const descCell = versionedFilesSet.has(fileName)
            ? `<a href="./${escapeAttr(version)}/${escapeAttr(dirName)}/index.html"><span translate="no">${escapeHtml(formatArtifactTitle(fileName))}</span></a>`
            : '—';
        return `<tr>
            <td><a href="./${escapeAttr(fileName)}"><code>${escapeHtml(fileName)}</code></a></td>
            <td>${descCell}</td>
        </tr>`;
    }).join('\n');

    const tableSectionHtml = `<section class="term-section" data-section="latest-contexts">
        <h2 data-i18n-key="spec-context-files">Context Files</h2>
        <div class="table-scroll-wrapper"><table class="spec-table" data-table-id="hub-latest-contexts">
            <colgroup>
                <col class="col-hub-file">
                <col class="col-hub-title">
            </colgroup>
            <thead>
                <tr>
                    <th data-col-key="latest-file" data-i18n-key="spec-col-latest-jsonld-file">Latest JSON-LD File</th>
                    <th data-col-key="context-description"><span data-i18n-key="spec-col-context-description">Context Description</span> (${escapeHtml(version)})</th>
                </tr>
            </thead>
            <tbody>
                ${rowsHtml}
            </tbody>
        </table></div>
    </section>`;

    return renderHubPageShell({
        title: 'Latest JSON-LD Context Files',
        pageKind: 'latest-contexts-index',
        bodyHtml: `${headerHtml}\n${tableSectionHtml}`,
        currentHtmlPath,
        distDir
    });
}

/**
 * Renders `dist/spec/validation/{{VERSION}}/index.html` (Validation Rules Hub: JSON Schemas + SHACL Shapes).
 */
export function renderValidationHubPage({
    dppSchemas = [],
    sectorSchemas = [],
    sharedSchemas = [],
    deprecatedSchemas = new Set(),
    coreShacl = [],
    sectorShacl = [],
    currentHtmlPath,
    distDir,
    version
}) {
    const totalSchemas = dppSchemas.length + sectorSchemas.length + sharedSchemas.length;
    const totalShacl = coreShacl.length + sectorShacl.length;

    const jumpLinks = [];
    if (totalSchemas > 0) jumpLinks.push({ href: '#json-schemas', key: 'spec-json-schemas', label: 'JSON Schemas', count: totalSchemas });
    if (totalShacl > 0) jumpLinks.push({ href: '#shacl-shapes', key: 'shacl-shapes', label: 'SHACL Shapes', count: totalShacl });

    const jumpNavHtml = jumpLinks.length > 0
        ? `<nav class="term-jump-nav" aria-label="Jump to section">
            <ul class="pill-list">${jumpLinks.map((j) => `<li><a href="${escapeAttr(j.href)}" class="pill-link"><span data-i18n-key="${j.key}">${escapeHtml(j.label)}</span> (${j.count})</a></li>`).join('')}</ul>
        </nav>`
        : '';

    const headerHtml = `<section class="term-card" data-section="header">
        <div class="term-header">
            <h1 class="term-title">
                <span data-i18n-key="validation-rules">Validation Rules</span> (${escapeHtml(version)})
                <span class="term-label-subtitle" data-i18n-key="spec-hub-validation-subtitle">JSON Schemas and SHACL shapes for structural and semantic validation</span>
            </h1>
            <div class="term-badges">${renderBadge(version, 'class')}</div>
        </div>
        <div class="term-meta-bar">
            <div class="term-defined-in"><strong><span data-i18n-key="spec-json-schemas">JSON Schemas</span>:</strong> ${totalSchemas}</div>
            <div class="term-defined-in"><strong><span data-i18n-key="shacl-shapes">SHACL Shapes</span>:</strong> ${totalShacl}</div>
        </div>
        ${jumpNavHtml}
    </section>`;

    const renderFileRows = (items, hrefPrefix, subPathPrefix = null) => [...items]
        .sort((a, b) => a.localeCompare(b))
        .map((fileName) => {
            const isDeprecated = subPathPrefix !== null && (
                deprecatedSchemas.has(`${subPathPrefix}${fileName}`)
                || deprecatedSchemas.has(fileName)
            );
            const badgeHtml = isDeprecated ? ` ${renderBadge('Deprecated', 'deprecated', 'spec-badge-deprecated')}` : '';
            return `<tr>
            <td><span translate="no">${escapeHtml(formatArtifactTitle(fileName))}</span>${badgeHtml}</td>
            <td><a href="${escapeAttr(`${hrefPrefix}${fileName}`)}"><code>${escapeHtml(fileName)}</code></a></td>
        </tr>`;
        }).join('\n');

    const renderSubgroupTable = (heading, headingKey, items, hrefPrefix, subPathPrefix = null) => {
        if (items.length === 0) return '';
        return `<h3 class="term-subsection-heading" data-i18n-key="${headingKey}">${escapeHtml(heading)}</h3>
        <div class="table-scroll-wrapper"><table class="spec-table" data-table-id="hub-artifacts">
            <colgroup>
                <col class="col-hub-title">
                <col class="col-hub-file">
            </colgroup>
            <thead>
                <tr>
                    <th data-i18n-key="spec-col-artifact">Artifact</th>
                    <th data-i18n-key="spec-col-raw-file">Raw File</th>
                </tr>
            </thead>
            <tbody>
                ${renderFileRows(items, hrefPrefix, subPathPrefix)}
            </tbody>
        </table></div>`;
    };

    const sections = [headerHtml];

    if (totalSchemas > 0) {
        const schemaContent = [
            renderSubgroupTable('DPP Root Schema', 'spec-hub-dpp-root-schema', dppSchemas, './json-schema/', ''),
            renderSubgroupTable('Shared / Core Schemas', 'spec-hub-shared-core-schemas', sharedSchemas, './json-schema/shared/', 'shared/'),
            renderSubgroupTable('Sector Content Specification Schemas', 'spec-hub-sector-schemas', sectorSchemas, './json-schema/sector/', 'sector/')
        ].filter(Boolean).join('\n');

        sections.push(`<section class="term-section" id="json-schemas" data-section="json-schemas">
        <h2 data-i18n-key="dpp-json-schemas">DPP JSON Schemas</h2>
        ${schemaContent}
    </section>`);
    }

    if (totalShacl > 0) {
        const shaclContent = [
            renderSubgroupTable('Core SHACL Shapes', 'spec-hub-core-shacl', coreShacl, './shacl/core/'),
            renderSubgroupTable('Sector SHACL Shapes', 'spec-hub-sector-shacl', sectorShacl, './shacl/sectors/')
        ].filter(Boolean).join('\n');

        sections.push(`<section class="term-section" id="shacl-shapes" data-section="shacl-shapes">
        <h2 data-i18n-key="shacl-shapes">SHACL Shapes</h2>
        ${shaclContent}
    </section>`);
    }

    return renderHubPageShell({
        title: `Validation Rules (${version})`,
        pageKind: 'validation-hub',
        dataAttrs: ` data-version="${escapeAttr(version)}"`,
        bodyHtml: sections.join('\n'),
        currentHtmlPath,
        distDir
    });
}

/**
 * Renders `dist/spec/examples/index.html` (Reference DPP Examples & EPCIS Integration Hub).
 */
export function renderExamplesHubPage({
    exampleFiles = [],
    htmlPreviewSet = new Set(),
    epcisFiles = [],
    currentHtmlPath,
    distDir
}) {
    const sortedExamples = [...exampleFiles].sort((a, b) => a.localeCompare(b));
    const sortedEpcis = [...epcisFiles].sort((a, b) => a.localeCompare(b));

    const headerHtml = `<section class="term-card" data-section="header">
        <div class="term-header">
            <h1 class="term-title">
                <span data-i18n-key="spec-hub-examples-title">Reference DPP Examples</span>
                <span class="term-label-subtitle" data-i18n-key="spec-hub-examples-subtitle">Illustrative JSON-LD Digital Product Passports and EPCIS 2.0 integration examples</span>
            </h1>
            <div class="term-badges">${renderBadge('Examples', 'property', 'spec-badge-examples')}</div>
        </div>
        <div class="term-meta-bar">
            <div class="term-defined-in"><strong><span data-i18n-key="spec-meta-dpp-examples">DPP Examples</span>:</strong> ${sortedExamples.length}</div>
            <div class="term-defined-in"><strong><span data-i18n-key="spec-meta-epcis-examples">EPCIS Examples</span>:</strong> ${sortedEpcis.length}</div>
        </div>
    </section>`;

    const sections = [headerHtml];

    if (sortedExamples.length > 0) {
        const hasPreviews = sortedExamples.some((f) => htmlPreviewSet.has(`${basename(f, extname(f))}.html`));
        const rowsHtml = sortedExamples.map((fileName) => {
            const stem = basename(fileName, extname(fileName));
            const previewFile = `${stem}.html`;
            const previewCell = hasPreviews
                ? (htmlPreviewSet.has(previewFile)
                    ? `<td><a href="./html/${escapeAttr(previewFile)}" data-i18n-key="spec-link-rendered-html">Rendered HTML</a></td>`
                    : '<td>—</td>')
                : '';

            return `<tr>
                <td><span translate="no">${escapeHtml(formatArtifactTitle(fileName))}</span></td>
                <td><a href="./${escapeAttr(fileName)}"><code>${escapeHtml(fileName)}</code></a></td>
                ${previewCell}
            </tr>`;
        }).join('\n');

        const colgroupHtml = hasPreviews
            ? `<colgroup>
                <col class="col-hub-title">
                <col class="col-hub-file">
                <col class="col-hub-preview">
            </colgroup>`
            : `<colgroup>
                <col class="col-hub-title-wide">
                <col class="col-hub-file-wide">
            </colgroup>`;

        sections.push(`<section class="term-section" id="reference-examples" data-section="reference-examples">
        <h2 data-i18n-key="spec-sec-reference-dpp-examples">Reference DPP JSON-LD Examples</h2>
        <div class="table-scroll-wrapper"><table class="spec-table" data-table-id="hub-examples">
            ${colgroupHtml}
            <thead>
                <tr>
                    <th data-i18n-key="spec-col-example">Example</th>
                    <th data-i18n-key="spec-col-jsonld-file">JSON-LD File</th>
                    ${hasPreviews ? '<th data-i18n-key="spec-col-html-preview">HTML Preview</th>' : ''}
                </tr>
            </thead>
            <tbody>
                ${rowsHtml}
            </tbody>
        </table></div>
    </section>`);
    }

    const epcisItems = sortedEpcis.map((fileName) =>
        `<li><a href="./epcis/${escapeAttr(fileName)}"><span translate="no">${escapeHtml(formatArtifactTitle(fileName))}</span> (<code>${escapeHtml(fileName)}</code>)</a></li>`
    );
    epcisItems.push('<li><a href="https://gs1-epcis-reg.org/const/examples/dpp_rail_example_V3dhu_dh_mit%20URI.json" target="_blank" rel="noopener noreferrer"><span data-i18n-key="event-subject-dpp-json">Event Subject DPP JSON</span> (<span translate="no">GS1 EPCIS Registry</span>)</a></li>');

    sections.push(`<section class="term-section" id="epcis-integration" data-section="epcis-integration">
        <h2 data-i18n-key="spec-sec-epcis-integration">EPCIS 2.0 Integration</h2>
        <p class="term-note" data-i18n-key="spec-hub-epcis-note">Example showing how a Digital Product Passport can be referenced and shared via EPCIS 2.0 events.</p>
        <ul>
            ${epcisItems.join('\n')}
        </ul>
    </section>`);

    return renderHubPageShell({
        title: 'Reference DPP Examples',
        pageKind: 'examples-hub',
        bodyHtml: sections.join('\n'),
        currentHtmlPath,
        distDir
    });
}
