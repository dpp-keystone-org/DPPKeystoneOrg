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
    const stem = basename(fileName, extname(fileName))
        .replace(/\.schema$/, ' Schema')
        .replace(/\.context$/, ' Context')
        .replace(/\.shacl$/, ' SHACL')
        .replace(/-shapes$/, ' Shapes');
    return stem
        .replace(/-/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase())
        .replace(/\bDpp\b/g, 'DPP')
        .replace(/\bEpd\b/g, 'EPD')
        .replace(/\bEprel\b/g, 'EPREL')
        .replace(/\bDopc\b/g, 'DoPC')
        .replace(/\bMtc\b/g, 'MTC')
        .replace(/\bEc\b/g, 'EC')
        .replace(/\bEv\b/g, 'EV')
        .replace(/\bLmv\b/g, 'LMV')
        .replace(/\bEpcis\b/g, 'EPCIS')
        .replace(/\bShacl\b/g, 'SHACL')
        .replace(/ V\d+$/, '')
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
            <p><small>Part of the <a href="${escapeAttr(relativePathToRoot)}/index.html">DPP Keystone</a> project. | <a href="${escapeAttr(relativePathToRoot)}/impressum.html">Impressum / Legal Notice</a></small></p>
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
    const badgeLabel = isSectors ? 'Sector Modules' : 'Core Modules';
    const badgeMod = isSectors ? 'enum' : 'class';
    const subtitle = isSectors
        ? `Industry-specific DPP vocabulary extensions (${version})`
        : `Shared cross-sector DPP building blocks (${version})`;

    const sortedModules = [...modules].sort((a, b) => a.dirName.localeCompare(b.dirName));

    const headerHtml = `<section class="term-card" data-section="header">
        <nav class="term-breadcrumbs" aria-label="Ontology hierarchy">
            <div class="term-breadcrumb-row"><a href="../index.html">Vocabulary Index (${escapeHtml(version)})</a><span class="term-breadcrumb-sep">/</span><span>${escapeHtml(heading)}</span></div>
        </nav>
        <div class="term-header">
            <h1 class="term-title">
                ${escapeHtml(heading)}
                <span class="term-label-subtitle">${escapeHtml(subtitle)}</span>
            </h1>
            <div class="term-badges">${renderBadge(badgeLabel, badgeMod)}</div>
        </div>
        <div class="term-meta-bar">
            <div class="term-defined-in"><strong>Modules:</strong> ${sortedModules.length}</div>
            <div class="term-defined-in"><strong>All Terms:</strong> <a href="../index.html">Global Vocabulary Index (${escapeHtml(version)})</a></div>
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
        <h2>${escapeHtml(heading)}</h2>
        <div class="table-scroll-wrapper"><table class="spec-table" data-table-id="hub-modules">
            <thead>
                <tr>
                    <th data-col-key="module">Module Overview</th>
                    <th data-col-key="raw-file">JSON-LD Source</th>
                    <th data-col-key="description"><span data-i18n-key="description-column">Description</span></th>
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
                Context Descriptions (${escapeHtml(version)})
                <span class="term-label-subtitle">JSON-LD implementation contexts and canonical term mappings</span>
            </h1>
            <div class="term-badges">${renderBadge(version, 'class')}</div>
        </div>
        <div class="term-meta-bar">
            <div class="term-defined-in"><strong>Contexts:</strong> ${sortedFiles.length}</div>
            ${hasLatest ? '<div class="term-defined-in"><strong>Unversioned Aliases:</strong> <a href="../index.html">Latest Context Files</a></div>' : ''}
            <div class="term-defined-in"><strong>Vocabulary:</strong> <a href="../../ontology/' + escapeAttr(version) + '/index.html">Global Vocabulary Index (' + escapeHtml(version) + ')</a></div>
        </div>
    </section>`;

    const rowsHtml = sortedFiles.map((file) => {
        const fileName = basename(file.name);
        const dirName = file.dirName || fileName.replace(/\.jsonld$/, '');
        const descHref = `./${dirName}/index.html`;
        const rawHref = `./${fileName}`;
        const latestCell = hasLatest
            ? (latestFilesSet.has(fileName)
                ? `<td><a href="../${escapeAttr(fileName)}"><code>${escapeHtml(fileName)}</code></a></td>`
                : '<td>—</td>')
            : '';

        return `<tr>
            <td><a href="${escapeAttr(descHref)}">${escapeHtml(formatArtifactTitle(fileName))}</a><br><code>${escapeHtml(fileName)}</code></td>
            <td><a href="${escapeAttr(rawHref)}"><code>${escapeHtml(fileName)}</code></a></td>
            ${latestCell}
        </tr>`;
    }).join('\n');

    const tableSectionHtml = `<section class="term-section" data-section="contexts">
        <h2>JSON-LD Contexts</h2>
        <div class="table-scroll-wrapper"><table class="spec-table" data-table-id="hub-contexts">
            <thead>
                <tr>
                    <th data-col-key="context-description">Context Description</th>
                    <th data-col-key="versioned-file">Versioned JSON-LD (${escapeHtml(version)})</th>
                    ${hasLatest ? '<th data-col-key="latest-file">Latest Alias</th>' : ''}
                </tr>
            </thead>
            <tbody>
                ${rowsHtml}
            </tbody>
        </table></div>
    </section>`;

    return renderHubPageShell({
        title: `Context Descriptions (${version})`,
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
                Latest JSON-LD Context Files
                <span class="term-label-subtitle">Unversioned context URLs tracking the current release (${escapeHtml(version)})</span>
            </h1>
            <div class="term-badges">${renderBadge('Latest', 'property')}</div>
        </div>
        <div class="term-meta-bar">
            <div class="term-defined-in"><strong>Context Files:</strong> ${sortedFiles.length}</div>
            <div class="term-defined-in"><strong>Descriptions:</strong> <a href="./${escapeAttr(version)}/index.html">Context Descriptions (${escapeHtml(version)})</a></div>
        </div>
        <p class="term-description">These unversioned URLs always resolve to the latest published version (${escapeHtml(version)}) of the DPP Keystone JSON-LD contexts.</p>
    </section>`;

    const rowsHtml = sortedFiles.map((file) => {
        const fileName = basename(file.name);
        const dirName = fileName.replace(/\.jsonld$/, '');
        const descCell = versionedFilesSet.has(fileName)
            ? `<a href="./${escapeAttr(version)}/${escapeAttr(dirName)}/index.html">${escapeHtml(formatArtifactTitle(fileName))}</a>`
            : '—';
        return `<tr>
            <td><a href="./${escapeAttr(fileName)}"><code>${escapeHtml(fileName)}</code></a></td>
            <td>${descCell}</td>
        </tr>`;
    }).join('\n');

    const tableSectionHtml = `<section class="term-section" data-section="latest-contexts">
        <h2>Context Files</h2>
        <div class="table-scroll-wrapper"><table class="spec-table" data-table-id="hub-latest-contexts">
            <thead>
                <tr>
                    <th data-col-key="latest-file">Latest JSON-LD File</th>
                    <th data-col-key="context-description">Context Description (${escapeHtml(version)})</th>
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
    coreShacl = [],
    sectorShacl = [],
    currentHtmlPath,
    distDir,
    version
}) {
    const totalSchemas = dppSchemas.length + sectorSchemas.length + sharedSchemas.length;
    const totalShacl = coreShacl.length + sectorShacl.length;

    const jumpLinks = [];
    if (totalSchemas > 0) jumpLinks.push({ href: '#json-schemas', label: `JSON Schemas (${totalSchemas})` });
    if (totalShacl > 0) jumpLinks.push({ href: '#shacl-shapes', label: `SHACL Shapes (${totalShacl})` });

    const jumpNavHtml = jumpLinks.length > 0
        ? `<nav class="term-jump-nav" aria-label="Jump to section">
            <ul class="pill-list">${jumpLinks.map((j) => `<li><a href="${escapeAttr(j.href)}" class="pill-link">${escapeHtml(j.label)}</a></li>`).join('')}</ul>
        </nav>`
        : '';

    const headerHtml = `<section class="term-card" data-section="header">
        <div class="term-header">
            <h1 class="term-title">
                Validation Rules (${escapeHtml(version)})
                <span class="term-label-subtitle">JSON Schemas and SHACL shapes for structural and semantic validation</span>
            </h1>
            <div class="term-badges">${renderBadge(version, 'class')}</div>
        </div>
        <div class="term-meta-bar">
            <div class="term-defined-in"><strong>JSON Schemas:</strong> ${totalSchemas}</div>
            <div class="term-defined-in"><strong>SHACL Shapes:</strong> ${totalShacl}</div>
        </div>
        ${jumpNavHtml}
    </section>`;

    const renderFileRows = (items, hrefPrefix) => [...items]
        .sort((a, b) => a.localeCompare(b))
        .map((fileName) => `<tr>
            <td>${escapeHtml(formatArtifactTitle(fileName))}</td>
            <td><a href="${escapeAttr(`${hrefPrefix}${fileName}`)}"><code>${escapeHtml(fileName)}</code></a></td>
        </tr>`).join('\n');

    const renderSubgroupTable = (heading, items, hrefPrefix) => {
        if (items.length === 0) return '';
        return `<h3 class="term-subsection-heading">${escapeHtml(heading)}</h3>
        <div class="table-scroll-wrapper"><table class="spec-table">
            <thead>
                <tr>
                    <th>Artifact</th>
                    <th>Raw File</th>
                </tr>
            </thead>
            <tbody>
                ${renderFileRows(items, hrefPrefix)}
            </tbody>
        </table></div>`;
    };

    const sections = [headerHtml];

    if (totalSchemas > 0) {
        const schemaContent = [
            renderSubgroupTable('DPP Root Schema', dppSchemas, './json-schema/'),
            renderSubgroupTable('Content Specification Schemas (Sector)', sectorSchemas, './json-schema/sector/'),
            renderSubgroupTable('Auxiliary / Shared Schemas', sharedSchemas, './json-schema/shared/')
        ].filter(Boolean).join('\n');

        sections.push(`<section class="term-section" id="json-schemas" data-section="json-schemas">
        <h2>DPP JSON Schemas</h2>
        ${schemaContent}
    </section>`);
    }

    if (totalShacl > 0) {
        const shaclContent = [
            renderSubgroupTable('Core SHACL Shapes', coreShacl, './shacl/core/'),
            renderSubgroupTable('Sector SHACL Shapes', sectorShacl, './shacl/sectors/')
        ].filter(Boolean).join('\n');

        sections.push(`<section class="term-section" id="shacl-shapes" data-section="shacl-shapes">
        <h2>SHACL Shapes</h2>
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
                Reference DPP Examples
                <span class="term-label-subtitle">Illustrative JSON-LD Digital Product Passports and EPCIS 2.0 integration examples</span>
            </h1>
            <div class="term-badges">${renderBadge('Examples', 'property')}</div>
        </div>
        <div class="term-meta-bar">
            <div class="term-defined-in"><strong>DPP Examples:</strong> ${sortedExamples.length}</div>
            <div class="term-defined-in"><strong>EPCIS Examples:</strong> ${sortedEpcis.length}</div>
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
                    ? `<td><a href="./html/${escapeAttr(previewFile)}">Rendered HTML</a></td>`
                    : '<td>—</td>')
                : '';

            return `<tr>
                <td>${escapeHtml(formatArtifactTitle(fileName))}</td>
                <td><a href="./${escapeAttr(fileName)}"><code>${escapeHtml(fileName)}</code></a></td>
                ${previewCell}
            </tr>`;
        }).join('\n');

        sections.push(`<section class="term-section" id="reference-examples" data-section="reference-examples">
        <h2>Reference DPP JSON-LD Examples</h2>
        <div class="table-scroll-wrapper"><table class="spec-table">
            <thead>
                <tr>
                    <th>Example</th>
                    <th>JSON-LD File</th>
                    ${hasPreviews ? '<th>HTML Preview</th>' : ''}
                </tr>
            </thead>
            <tbody>
                ${rowsHtml}
            </tbody>
        </table></div>
    </section>`);
    }

    const epcisItems = sortedEpcis.map((fileName) =>
        `<li><a href="./epcis/${escapeAttr(fileName)}">${escapeHtml(formatArtifactTitle(fileName))} (<code>${escapeHtml(fileName)}</code>)</a></li>`
    );
    epcisItems.push('<li><a href="https://gs1-epcis-reg.org/const/examples/dpp_rail_example_V3dhu_dh_mit%20URI.json" target="_blank" rel="noopener noreferrer">Event Subject DPP JSON (GS1 EPCIS Registry)</a></li>');

    sections.push(`<section class="term-section" id="epcis-integration" data-section="epcis-integration">
        <h2>EPCIS 2.0 Integration</h2>
        <p class="term-note">Example showing how a Digital Product Passport can be referenced and shared via EPCIS 2.0 events.</p>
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
