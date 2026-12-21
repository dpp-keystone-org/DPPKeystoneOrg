/**
 * @file render-context-page.mjs
 * @description Renders canonical Schema.org-style HTML Context Description pages
 * (`dist/spec/contexts/{{VERSION}}/<ctx>/index.html`) powered by `TermRegistry`,
 * linking every mapped Keystone term directly to its canonical term page under
 * `dist/spec/{{VERSION}}/terms/` (Step 2.1).
 */
import { basename, dirname, join, relative } from 'path';
import { parse as jsoncParse } from 'jsonc-parser';
import {
    escapeAttr,
    escapeHtml,
    renderBadge,
    renderI18nSpan,
    renderTermLink,
    resolveTermHref
} from './html-helpers.mjs';

/**
 * Extracts namespace prefix entries from a JSON-LD `@context` object into `targetMap`
 * and optionally appends them to `orderedPrefixes` preserving declaration order.
 */
function collectPrefixes(ctxObj, version, targetMap, orderedPrefixes = null, seenPrefixes = null) {
    if (!ctxObj || typeof ctxObj !== 'object' || Array.isArray(ctxObj)) return;
    for (const [key, val] of Object.entries(ctxObj)) {
        if (key.startsWith('@')) continue;
        if (typeof val === 'string' && (val.endsWith('#') || val.endsWith('/'))) {
            const expanded = val.replace(/\{\{VERSION\}\}/g, version);
            targetMap[key] = expanded;
            if (orderedPrefixes && seenPrefixes && !seenPrefixes.has(key)) {
                seenPrefixes.add(key);
                orderedPrefixes.push({ prefix: key, iri: expanded });
            }
        }
    }
}

/**
 * Parses a JSON-LD context document into structured `imports`, `prefixes`, and
 * flattened dotted-path `mappings` (including nested scoped `@context` definitions).
 *
 * @param {string} rawContent
 * @param {string} version
 * @param {Record<string, string>} [basePrefixMap={}]
 * @returns {{ imports: string[], prefixes: Array<{ prefix: string, iri: string }>, mappings: Array<object> }}
 */
export function extractContextDescriptionData(rawContent, version, basePrefixMap = {}) {
    const data = jsoncParse(rawContent) || {};
    const contextValue = data['@context'];

    const imports = [];
    const seenImports = new Set();
    const prefixes = [];
    const seenPrefixes = new Set();
    const mappings = [];

    const addImport = (url) => {
        if (typeof url !== 'string' || !url.trim()) return;
        if (!seenImports.has(url)) {
            seenImports.add(url);
            imports.push(url);
        }
    };

    function walkContext(ctx, activePrefixes, pathPrefix = '') {
        if (!ctx) return;

        if (typeof ctx === 'string') {
            if (!pathPrefix) addImport(ctx);
            return;
        }

        if (Array.isArray(ctx)) {
            const merged = { ...activePrefixes };
            for (const item of ctx) {
                if (typeof item === 'string' && !pathPrefix) {
                    addImport(item);
                } else if (item && typeof item === 'object') {
                    collectPrefixes(item, version, merged, pathPrefix ? null : prefixes, pathPrefix ? null : seenPrefixes);
                }
            }
            for (const item of ctx) {
                if (item && typeof item === 'object') {
                    walkContext(item, merged, pathPrefix);
                }
            }
            return;
        }

        if (typeof ctx !== 'object') return;

        const localPrefixes = { ...activePrefixes };
        collectPrefixes(ctx, version, localPrefixes, pathPrefix ? null : prefixes, pathPrefix ? null : seenPrefixes);

        if (ctx['@import']) {
            const impList = Array.isArray(ctx['@import']) ? ctx['@import'] : [ctx['@import']];
            impList.forEach(addImport);
        }

        for (const [key, val] of Object.entries(ctx)) {
            if (key.startsWith('@')) continue;

            const jsonPath = pathPrefix ? `${pathPrefix}.${key}` : key;

            if (typeof val === 'string') {
                // Skip namespace prefix definitions
                if (val.endsWith('#') || val.endsWith('/')) continue;

                // JSON-LD keyword alias (e.g. "type": "@type", "id": "@id")
                if (val.startsWith('@')) {
                    mappings.push({
                        jsonKey: key,
                        jsonPath,
                        isKeywordAlias: true,
                        keywordTarget: val,
                        rawTarget: null,
                        keywords: {},
                        prefixes: localPrefixes
                    });
                    continue;
                }

                mappings.push({
                    jsonKey: key,
                    jsonPath,
                    isKeywordAlias: false,
                    keywordTarget: null,
                    rawTarget: val.replace(/\{\{VERSION\}\}/g, version),
                    keywords: {},
                    prefixes: localPrefixes
                });
                continue;
            }

            if (val && typeof val === 'object' && !Array.isArray(val)) {
                const rawId = typeof val['@id'] === 'string'
                    ? val['@id'].replace(/\{\{VERSION\}\}/g, version)
                    : null;

                // Skip expanded prefix declarations if any
                if (rawId && (rawId.endsWith('#') || rawId.endsWith('/'))) continue;

                const keywords = {};
                for (const [kw, kwVal] of Object.entries(val)) {
                    if (!kw.startsWith('@') || kw === '@id' || kw === '@context') continue;
                    keywords[kw] = Array.isArray(kwVal) ? kwVal.join(', ') : String(kwVal);
                }

                if (rawId && rawId.startsWith('@')) {
                    mappings.push({
                        jsonKey: key,
                        jsonPath,
                        isKeywordAlias: true,
                        keywordTarget: rawId,
                        rawTarget: null,
                        keywords,
                        prefixes: localPrefixes
                    });
                } else {
                    mappings.push({
                        jsonKey: key,
                        jsonPath,
                        isKeywordAlias: false,
                        keywordTarget: null,
                        rawTarget: rawId,
                        keywords,
                        prefixes: localPrefixes
                    });
                }

                if (val['@context']) {
                    walkContext(val['@context'], localPrefixes, jsonPath);
                }
            }
        }
    }

    walkContext(contextValue, { ...basePrefixMap }, '');

    return { imports, prefixes, mappings };
}

/**
 * Renders a complete standalone Context Description HTML page
 * (`dist/spec/contexts/{{VERSION}}/<ctx>/index.html`).
 *
 * @param {object} params
 * @param {string} params.contextFileName - e.g. `'dpp-tyre.context.jsonld'`
 * @param {string} params.rawContent - Raw JSON-LD/JSONC content of the context file
 * @param {string} params.currentHtmlPath - Output HTML file path
 * @param {string} params.termsRootDir - Path to `dist/spec/{{VERSION}}/terms`
 * @param {string} params.distDir - Path to `dist/spec`
 * @param {object} params.registry - Built `TermRegistry` from `term-registry.mjs`
 * @param {Set<string>} [params.siblingContextFiles] - Set of context filenames in the same version dir
 * @returns {string}
 */
export function renderContextDescriptionPage({
    contextFileName,
    rawContent,
    currentHtmlPath,
    termsRootDir,
    distDir,
    registry,
    siblingContextFiles = new Set()
}) {
    const version = registry?.version || 'v3';
    const siteRootDir = join(distDir, '..');
    const relativePathToRoot = relative(dirname(currentHtmlPath), siteRootDir).replace(/\\/g, '/');
    const parentIndexHref = relative(dirname(currentHtmlPath), join(distDir, 'contexts', version, 'index.html')).replace(/\\/g, '/');
    const rawFileBase = basename(contextFileName);
    const rawFileHref = `../${rawFileBase}`;
    const canonicalContextUrl = `https://dpp-keystone.org/spec/contexts/${version}/${rawFileBase}`;

    const { imports, prefixes, mappings } = extractContextDescriptionData(
        rawContent,
        version,
        registry?.prefixMap || {}
    );

    // 1. Header Card
    const headerCardHtml = `<section class="term-card" data-section="header">
        <nav class="term-breadcrumbs" aria-label="Context hierarchy">
            <div class="term-breadcrumb-row"><a href="${escapeAttr(parentIndexHref)}"><span data-i18n-key="spec-contexts">Contexts</span> (${escapeHtml(version)})</a><span class="term-breadcrumb-sep">/</span><span translate="no">${escapeHtml(rawFileBase)}</span></div>
        </nav>
        <div class="term-header">
            <h1 class="term-title">
                <span class="term-curie">${escapeHtml(rawFileBase)}</span>
                <span class="term-label-subtitle" data-i18n-key="spec-context-description-subtitle">JSON-LD Context Description</span>
            </h1>
            <div class="term-badges">${renderBadge('Context', 'class', 'spec-kind-context')}</div>
        </div>
        <div class="term-meta-bar">
            <div class="term-iri"><strong><span data-i18n-key="spec-meta-canonical-url">Canonical URL</span>:</strong> <code>${escapeHtml(canonicalContextUrl)}</code></div>
            <div class="term-defined-in"><strong><span data-i18n-key="spec-meta-raw-context-file">Raw Context File</span>:</strong> <a href="${escapeAttr(rawFileHref)}">${escapeHtml(rawFileBase)}</a></div>
        </div>
    </section>`;

    // 2. Imported Contexts
    let importsSectionHtml = '';
    if (imports.length > 0) {
        const importItemsHtml = imports.map((impUrl) => {
            const impBase = basename(impUrl.split('?')[0].split('#')[0]);
            if (siblingContextFiles.has(impBase)) {
                const siblingDir = impBase.replace(/\.jsonld$/, '');
                return `<li><a href="../${escapeAttr(siblingDir)}/index.html">${escapeHtml(impBase)}</a> (<a href="../${escapeAttr(impBase)}" data-i18n-key="spec-link-raw">raw</a>)</li>`;
            }
            if (impUrl.startsWith('http://') || impUrl.startsWith('https://')) {
                return `<li><a href="${escapeAttr(impUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(impUrl)}</a></li>`;
            }
            return `<li><code>${escapeHtml(impUrl)}</code></li>`;
        }).join('\n');

        importsSectionHtml = `<section class="term-section" data-section="imports">
        <h2 data-i18n-key="spec-sec-imported-contexts">Imported Contexts</h2>
        <ul>
            ${importItemsHtml}
        </ul>
    </section>`;
    }

    // 3. Namespace Prefixes
    let prefixesSectionHtml = '';
    if (prefixes.length > 0) {
        const prefixRowsHtml = prefixes.map(({ prefix, iri }) => `<tr>
            <td><code>${escapeHtml(prefix)}</code></td>
            <td><code>${escapeHtml(iri)}</code></td>
        </tr>`).join('\n');

        prefixesSectionHtml = `<section class="term-section" data-section="prefixes">
        <h2 data-i18n-key="spec-sec-namespace-prefixes">Namespace Prefixes</h2>
        <div class="table-scroll-wrapper"><table class="spec-table" data-table-id="context-prefixes">
            <thead>
                <tr>
                    <th data-col-key="prefix" data-i18n-key="spec-col-prefix">Prefix</th>
                    <th data-col-key="namespace-iri" data-i18n-key="spec-col-namespace-iri">Namespace IRI</th>
                </tr>
            </thead>
            <tbody>
                ${prefixRowsHtml}
            </tbody>
        </table></div>
    </section>`;
    }

    // 4. Term Mappings
    let mappingsSectionHtml = '';
    if (mappings.length > 0) {
        const hasExpandedBy = mappings.some((m) => Object.keys(m.keywords).length > 0);

        const mappingRowsHtml = mappings.map((m) => {
            let targetHtml = '—';
            let labelHtml = '—';

            if (m.isKeywordAlias) {
                targetHtml = `<code>${escapeHtml(m.keywordTarget)}</code>`;
                labelHtml = `<span data-i18n-key="spec-jsonld-keyword-alias">JSON-LD keyword alias for</span> <code>${escapeHtml(m.keywordTarget)}</code>`;
            } else if (m.rawTarget) {
                const linkOpts = {
                    context: m.prefixes,
                    currentHtmlPath,
                    termsRootDir,
                    registry
                };
                const resolved = resolveTermHref(m.rawTarget, linkOpts);
                targetHtml = renderTermLink(m.rawTarget, linkOpts);
                if (resolved.term?.label?.text) {
                    labelHtml = renderI18nSpan(resolved.term.label);
                }
            }

            let expandedCellHtml = '';
            if (hasExpandedBy) {
                const directives = Object.entries(m.keywords).map(
                    ([kw, kwVal]) => `<code>${escapeHtml(kw)}: ${escapeHtml(kwVal)}</code>`
                );
                expandedCellHtml = `<td>${directives.length > 0 ? directives.join(', ') : '—'}</td>`;
            }

            return `<tr>
                <td><code>${escapeHtml(m.jsonPath)}</code></td>
                <td>${targetHtml}</td>
                ${expandedCellHtml}
                <td>${labelHtml}</td>
            </tr>`;
        }).join('\n');

        mappingsSectionHtml = `<section class="term-section" data-section="term-mappings">
        <h2 data-i18n-key="spec-sec-term-mappings">Term Mappings</h2>
        <div class="table-scroll-wrapper"><table class="spec-table" data-table-id="context-term-mappings">
            <colgroup>
                <col class="col-json-path">
                <col class="col-mapped-term">
                ${hasExpandedBy ? '<col class="col-expanded-by">' : ''}
                <col class="col-label">
            </colgroup>
            <thead>
                <tr>
                    <th data-col-key="json-path" data-i18n-key="spec-col-json-key-path">JSON Key Path</th>
                    <th data-col-key="mapped-term" data-i18n-key="spec-col-mapped-term">Mapped Term</th>
                    ${hasExpandedBy ? '<th data-col-key="expanded-by" data-i18n-key="spec-col-expanded-by">Expanded By</th>' : ''}
                    <th data-col-key="label" data-i18n-key="spec-col-label">Label</th>
                </tr>
            </thead>
            <tbody>
                ${mappingRowsHtml}
            </tbody>
        </table></div>
    </section>`;
    }

    const bodyHtml = [
        headerCardHtml,
        importsSectionHtml,
        prefixesSectionHtml,
        mappingsSectionHtml
    ].filter(Boolean).join('\n');

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Context Description: ${escapeHtml(rawFileBase)} | DPP Keystone</title>
    <link rel="stylesheet" href="${escapeAttr(relativePathToRoot)}/branding/css/keystone-style.css">
    <link rel="stylesheet" href="${escapeAttr(relativePathToRoot)}/branding/css/spec-docs.css">
</head>
<body>
    <div class="container">
        <div id="dpp-header-container"></div>
        <main class="term-page" data-page-kind="context-description" data-context-file="${escapeAttr(rawFileBase)}">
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
