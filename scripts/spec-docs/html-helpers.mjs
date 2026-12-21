/**
 * @file html-helpers.mjs
 * @description Shared HTML rendering primitives, escaping utilities, universal
 * link resolver, base page shell, and universal sections for Schema.org-style
 * DPP Keystone canonical term pages.
 *
 * Implements Contracts 3, 4, 5, and 7 of
 * `designs/2026-12-10-schema-org-style-term-documentation.md`.
 */
import { dirname, join, relative } from 'path';
import {
    STANDARD_PREFIX_MAP,
    expandTermRef,
    isClassKind,
    resolveTermPathInfo
} from './term-registry.mjs';

export const COLLAPSE_THRESHOLD = 12;

const KIND_DISPLAY_META = Object.freeze({
    Class: { label: 'Class', modifier: 'class', i18nKey: 'spec-kind-class' },
    EnumerationClass: { label: 'Enumeration Class', modifier: 'enum', i18nKey: 'spec-kind-enumeration-class' },
    Datatype: { label: 'Datatype', modifier: 'datatype', i18nKey: 'spec-kind-datatype' },
    ObjectProperty: { label: 'Object Property', modifier: 'property', i18nKey: 'spec-kind-object-property' },
    DatatypeProperty: { label: 'Datatype Property', modifier: 'property', i18nKey: 'spec-kind-datatype-property' },
    AnnotationProperty: { label: 'Annotation Property', modifier: 'property', i18nKey: 'spec-kind-annotation-property' },
    Property: { label: 'Property', modifier: 'property', i18nKey: 'property-column' },
    Unit: { label: 'Unit', modifier: 'unit', i18nKey: 'spec-kind-unit' },
    EnumerationMember: { label: 'Enumeration Value', modifier: 'individual', i18nKey: 'spec-kind-enumeration-value' },
    NamedIndividual: { label: 'Named Individual', modifier: 'individual', i18nKey: 'spec-kind-named-individual' }
});

/**
 * Escapes HTML text content safely.
 * @param {any} value
 * @returns {string}
 */
export function escapeHtml(value) {
    if (value == null) return '';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * Escapes an HTML attribute value safely.
 * @param {any} value
 * @returns {string}
 */
export function escapeAttr(value) {
    return escapeHtml(value);
}

/**
 * Renders a localized 24-language span compatible with `LanguageManager.localizeDOM`.
 * Safely escapes both the `data-i18n` JSON attribute and the English fallback text.
 *
 * @param {{ text: string, raw: Array<{ '@language': string, '@value': string }> | null } | string | null | undefined} i18nData
 * @returns {string}
 */
export function renderI18nSpan(i18nData) {
    if (i18nData == null) return '';
    if (typeof i18nData === 'string') return escapeHtml(i18nData);
    const fallbackText = escapeHtml(i18nData.text || '');
    if (!Array.isArray(i18nData.raw) || i18nData.raw.length === 0) {
        return fallbackText;
    }
    const sanitizedRaw = i18nData.raw.map((entry) => ({
        '@language': entry['@language'],
        '@value': escapeHtml(entry['@value'])
    }));
    const jsonAttr = escapeAttr(JSON.stringify(sanitizedRaw));
    return `<span class="i18n-text" data-i18n="${jsonAttr}">${fallbackText}</span>`;
}

/**
 * Resolves any term reference (internal Keystone CURIE/IRI or external CURIE/IRI)
 * to a link target descriptor, honoring the staged-rollout `emittedTermIds` gate
 * (Contract 5) and non-HTTP URN rules (Contract 4).
 *
 * @param {string | { '@id': string }} targetIdOrUri
 * @param {object} options
 * @param {Record<string, string>} [options.context]
 * @param {string} options.currentHtmlPath
 * @param {string} options.termsRootDir
 * @param {{ version: string, byCurie: Map<string, any>, byIri: Map<string, any>, prefixMap: Record<string, string> }} options.registry
 * @param {Set<string> | null} [options.emittedTermIds]
 * @returns {{ kind: 'internal'|'pending'|'external'|'urn', href: string|null, curie: string, term: any|null }}
 */
export function resolveTermHref(targetIdOrUri, options) {
    const rawId = typeof targetIdOrUri === 'object' && targetIdOrUri !== null
        ? targetIdOrUri['@id']
        : targetIdOrUri;

    if (typeof rawId !== 'string' || !rawId.trim()) {
        return { kind: 'urn', href: null, curie: '', term: null };
    }

    const {
        context = {},
        currentHtmlPath,
        termsRootDir,
        registry,
        emittedTermIds = null
    } = options;

    const mergedContext = { ...STANDARD_PREFIX_MAP, ...(registry?.prefixMap || {}), ...context };
    const version = registry?.version;
    const pathInfo = resolveTermPathInfo(rawId, mergedContext, version);

    if (pathInfo) {
        if (registry?.byCurie?.has(pathInfo.curie)) {
            const term = registry.byCurie.get(pathInfo.curie);
            const targetPath = join(termsRootDir, pathInfo.relativeOutputPath);
            const href = relative(dirname(currentHtmlPath), targetPath).replace(/\\/g, '/');
            return { kind: 'internal', href, curie: pathInfo.curie, term };
        }
        // Undefined internal Keystone CURIE (e.g. fixture reference not in @graph): never emit dead link
        return { kind: 'unresolved', href: null, curie: pathInfo.curie, term: null };
    }

    const expanded = expandTermRef(rawId, mergedContext, version);
    if (expanded.startsWith('http://') || expanded.startsWith('https://')) {
        return { kind: 'external', href: expanded, curie: rawId, term: null };
    }

    return { kind: 'urn', href: null, curie: rawId, term: null };
}

/**
 * Renders a term reference as a clickable internal link, pending span, external link, or URN code tag.
 *
 * @param {string | { '@id': string }} targetIdOrUri
 * @param {object} options - Same options as `resolveTermHref`
 * @param {{ showLabel?: boolean, labelOnly?: boolean, stackCurie?: boolean, className?: string }} [displayOptions]
 * @returns {string}
 */
export function renderTermLink(targetIdOrUri, options, displayOptions = {}) {
    const { showLabel = false, labelOnly = false, stackCurie = false, className = '' } = displayOptions;
    const res = resolveTermHref(targetIdOrUri, options);
    if (!res.curie) return '';

    const clsAttr = className ? ` class="${escapeAttr(className)}"` : '';
    let innerHtml = escapeHtml(res.curie);

    if (res.term && (showLabel || labelOnly)) {
        const labelHtml = renderI18nSpan(res.term.label);
        if (labelOnly) {
            innerHtml = labelHtml || escapeHtml(res.curie);
        } else if (labelHtml) {
            const sep = stackCurie ? '<br>' : ' ';
            innerHtml = `${labelHtml}${sep}<code>(${escapeHtml(res.curie)})</code>`;
        }
    }

    if (res.kind === 'internal') {
        return `<a href="${escapeAttr(res.href)}"${clsAttr}>${innerHtml}</a>`;
    }
    if (res.kind === 'pending') {
        const pendingCls = className ? `pending-term-link ${className}` : 'pending-term-link';
        return `<span class="${escapeAttr(pendingCls)}" title="Term page generated in a subsequent step">${innerHtml}</span>`;
    }
    if (res.kind === 'external') {
        return `<a href="${escapeAttr(res.href)}" target="_blank" rel="noopener noreferrer"${clsAttr}>${innerHtml}</a>`;
    }
    return `<code>${escapeHtml(res.curie)}</code>`;
}

/**
 * Recursively formats any JSON-LD predicate value into safe HTML, guaranteeing zero `[object Object]`.
 * @param {any} value
 * @param {object} options - Same options as `resolveTermHref`
 * @returns {string}
 */
export function formatPredicateValue(value, options) {
    if (value == null) return '';

    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        const str = String(value);
        if (str.startsWith('http://') || str.startsWith('https://')) {
            return `<a href="${escapeAttr(str)}" target="_blank" rel="noopener noreferrer">${escapeHtml(str)}</a>`;
        }
        return `<span translate="no">${escapeHtml(str)}</span>`;
    }

    if (Array.isArray(value)) {
        const isLangArray = value.length > 0 && value.every(
            (item) => item && typeof item === 'object' && typeof item['@value'] === 'string' && typeof item['@language'] === 'string'
        );
        if (isLangArray) {
            const en = value.find((item) => item['@language'] === 'en') || value[0];
            return renderI18nSpan({ text: en['@value'], raw: value });
        }
        return value.map((item) => formatPredicateValue(item, options)).filter(Boolean).join(', ');
    }

    if (typeof value === 'object') {
        if (Array.isArray(value['@list'])) {
            return formatPredicateValue(value['@list'], options);
        }
        if (typeof value['@value'] === 'string') {
            const entry = value['@language']
                ? value
                : { '@language': 'en', '@value': value['@value'] };
            return renderI18nSpan({ text: value['@value'], raw: [entry] });
        }
        if (typeof value['@id'] === 'string') {
            if (value['rdfs:label']) {
                const labelObj = Array.isArray(value['rdfs:label'])
                    ? { text: (value['rdfs:label'].find((l) => l['@language'] === 'en') || value['rdfs:label'][0])?.['@value'] || value['@id'], raw: value['rdfs:label'] }
                    : { text: String(value['rdfs:label']), raw: null };
                const res = resolveTermHref(value['@id'], options);
                const labelHtml = renderI18nSpan(labelObj);
                if (res.kind === 'internal') {
                    return `<a href="${escapeAttr(res.href)}">${labelHtml}</a>`;
                }
                if (res.kind === 'external') {
                    return `<a href="${escapeAttr(res.href)}" target="_blank" rel="noopener noreferrer">${labelHtml}</a>`;
                }
                return `${labelHtml} (<code>${escapeHtml(value['@id'])}</code>)`;
            }
            return renderTermLink(value['@id'], options);
        }
        return `<code>${escapeHtml(JSON.stringify(value))}</code>`;
    }

    return `<span translate="no">${escapeHtml(String(value))}</span>`;
}

/**
 * Clones a JSON-LD node and projects 24-language arrays down to English-only
 * for compact, lightweight collapsible JSON-LD snippets (Contract 4).
 *
 * @param {any} value
 * @returns {any}
 */
export function projectJsonLdToEnglish(value) {
    if (value == null || typeof value !== 'object') return value;

    if (Array.isArray(value)) {
        const isLangArray = value.length > 0 && value.every(
            (item) => item && typeof item === 'object' && typeof item['@language'] === 'string' && typeof item['@value'] === 'string'
        );
        if (isLangArray) {
            const en = value.find((item) => item['@language'] === 'en') || value[0];
            return [en];
        }
        return value.map((item) => projectJsonLdToEnglish(item));
    }

    const out = {};
    for (const [k, v] of Object.entries(value)) {
        out[k] = projectJsonLdToEnglish(v);
    }
    return out;
}

/**
 * Renders a row/header label that links directly to a defining ontology annotation
 * property (e.g. `dppk:visibility`) when present in the registry, falling back to
 * escaped plain text otherwise.
 *
 * @param {string} fallbackLabel
 * @param {string} annotationCurie
 * @param {object} options - Same options as `resolveTermHref`
 * @returns {string}
 */
export function renderAnnotationLabel(fallbackLabel, annotationCurie, options) {
    if (options?.registry?.byCurie?.has(annotationCurie)) {
        return renderTermLink(annotationCurie, options, { labelOnly: true });
    }
    return escapeHtml(fallbackLabel);
}

/**
 * Renders a styled kind/status badge.
 * @param {string} label
 * @param {'class'|'enum'|'datatype'|'property'|'unit'|'individual'|'deprecated'} modifier
 * @param {string | null} [i18nKey=null]
 * @returns {string}
 */
export function renderBadge(label, modifier, i18nKey = null) {
    const i18nAttr = i18nKey ? ` data-i18n-key="${escapeAttr(i18nKey)}"` : '';
    return `<span class="term-badge term-badge--${escapeAttr(modifier)}"${i18nAttr}>${escapeHtml(label)}</span>`;
}

/**
 * Renders a 2-column key/value `.fact-table`, omitting empty rows.
 * @param {Array<{ label: string, labelHtml?: string | null, i18nKey?: string | null, valueHtml: string }>} rows
 * @returns {string}
 */
export function renderFactTable(rows) {
    const validRows = rows.filter((r) => r && r.valueHtml && String(r.valueHtml).trim() !== '');
    if (validRows.length === 0) return '';

    const tbody = validRows
        .map((r) => {
            if (r.labelHtml) {
                return `<tr><th scope="row">${r.labelHtml}</th><td>${r.valueHtml}</td></tr>`;
            }
            const i18nAttr = r.i18nKey ? ` data-i18n-key="${escapeAttr(r.i18nKey)}"` : '';
            return `<tr><th scope="row"${i18nAttr}>${escapeHtml(r.label)}</th><td>${r.valueHtml}</td></tr>`;
        })
        .join('\n');

    return `<table class="fact-table"><tbody>\n${tbody}\n</tbody></table>`;
}

/**
 * Renders a list of HTML items (e.g., pill links), automatically wrapping in a
 * collapsible `<details class="term-collapsible">` when item count exceeds `threshold`.
 *
 * @param {string[]} itemsHtml
 * @param {{ threshold?: number, summaryLabel?: string, asPills?: boolean }} [opts]
 * @returns {string}
 */
export function renderCollapsibleList(itemsHtml, opts = {}) {
    const {
        threshold = COLLAPSE_THRESHOLD,
        asPills = true
    } = opts;

    if (!itemsHtml || itemsHtml.length === 0) return '';

    const listHtml = asPills
        ? `<ul class="pill-list">${itemsHtml.map((html) => `<li>${html}</li>`).join('')}</ul>`
        : `<ul>${itemsHtml.map((html) => `<li>${html}</li>`).join('')}</ul>`;

    if (itemsHtml.length > threshold) {
        return `<details class="term-collapsible"><summary><span data-i18n-key="spec-show-all">Show all</span> (${itemsHtml.length})</summary>${listHtml}</details>`;
    }
    return listHtml;
}

/**
 * Renders 3-column Schema.org-style property rows (`Property | Expected Type | Description`).
 *
 * @param {string[]} propertyCuries
 * @param {object} options - Same options as `resolveTermHref`
 * @returns {string}
 */
function renderPropertyRowsHtml(propertyCuries, options) {
    if (!propertyCuries || propertyCuries.length === 0) return '';
    const { registry, addRowIds = false } = options;
    const seenRowIds = new Set();

    return propertyCuries
        .map((propCurie) => {
            const prop = registry.byCurie.get(propCurie);
            if (!prop) return '';

            const propLink = renderTermLink(prop.curie, options, { showLabel: true, stackCurie: true });
            const rangeHtml = prop.ranges.length > 0
                ? prop.ranges.map((r) => renderTermLink(r, options)).join(', ')
                : '—';
            const commentHtml = prop.comment?.text ? renderI18nSpan(prop.comment) : '—';
            let rowIdAttr = '';
            if (addRowIds && prop.localName && !seenRowIds.has(prop.localName)) {
                seenRowIds.add(prop.localName);
                rowIdAttr = ` id="${escapeAttr(prop.localName)}"`;
            }

            return `<tr${rowIdAttr}>
                <td>${propLink}</td>
                <td>${rangeHtml}</td>
                <td>${commentHtml}</td>
            </tr>`;
        })
        .filter(Boolean)
        .join('\n');
}

/**
 * Renders a 3-column Schema.org-style property table (`Property | Expected Type | Description`).
 *
 * @param {string[]} propertyCuries
 * @param {object} options - Same options as `resolveTermHref`
 * @returns {string}
 */
export function renderPropertyTable(propertyCuries, options) {
    return renderUnifiedPropertyTable({
        directProperties: propertyCuries || [],
        inheritedProperties: []
    }, options);
}

/**
 * Renders a unified Schema.org-style multi-`<tbody>` property table combining direct
 * and inherited properties in ONE `<table class="spec-table">` so all columns align
 * identically across ancestor groups (Step 1.8).
 *
 * @param {{ directProperties?: string[], inheritedProperties?: Array<{ fromClass: string, properties: string[] }> }} groups
 * @param {object} options - Same options as `resolveTermHref`
 * @returns {string}
 */
export function renderUnifiedPropertyTable({
    directProperties = [],
    inheritedProperties = []
}, options) {
    const tbodies = [];

    const directRowsHtml = renderPropertyRowsHtml(directProperties, options);
    if (directRowsHtml) {
        tbodies.push(`<tbody data-property-group="direct">
            ${directRowsHtml}
        </tbody>`);
    }

    for (const group of inheritedProperties || []) {
        const groupRowsHtml = renderPropertyRowsHtml(group.properties, options);
        if (!groupRowsHtml) continue;
        const ancestorLink = renderTermLink(group.fromClass, options);
        tbodies.push(`<tbody data-property-group="inherited" data-from-class="${escapeAttr(group.fromClass)}">
            <tr class="spec-table-group-row"><th colspan="3" scope="colgroup"><span data-i18n-key="spec-properties-from">Properties from</span> ${ancestorLink}</th></tr>
            ${groupRowsHtml}
        </tbody>`);
    }

    if (tbodies.length === 0) return '';

    return `<div class="table-scroll-wrapper"><table class="spec-table" data-table-id="class-properties">
        <colgroup>
            <col class="col-property">
            <col class="col-type">
            <col class="col-description">
        </colgroup>
        <thead>
            <tr>
                <th data-col-key="property"><span data-i18n-key="property-column">Property</span></th>
                <th data-col-key="expected-type" data-i18n-key="spec-col-expected-type">Expected Type</th>
                <th data-col-key="description"><span data-i18n-key="description-column">Description</span></th>
            </tr>
        </thead>
        ${tbodies.join('\n')}
    </table></div>`;
}

/**
 * Renders the standardized Term Header Card (`.term-card`) shared by all term kinds.
 *
 * @param {object} term - TermRecord from `term-registry.mjs`
 * @param {object} options - `{ context, currentHtmlPath, termsRootDir, ontologyDir, distDir, registry, emittedTermIds }`
 * @returns {string}
 */
export function renderTermHeaderCard(term, options) {
    const { currentHtmlPath, ontologyDir } = options;
    const kindMeta = KIND_DISPLAY_META[term.kind] || { label: term.kind, modifier: 'individual', i18nKey: null };

    const badges = [renderBadge(kindMeta.label, kindMeta.modifier, kindMeta.i18nKey)];
    if (term.deprecated) {
        badges.push(renderBadge('Deprecated', 'deprecated', 'spec-badge-deprecated'));
    }

    const deprecatedBanner = term.deprecated
        ? `<div class="term-deprecated-banner" role="alert" data-i18n-key="spec-deprecated-banner">Deprecated: This term is marked as deprecated in the ontology and should not be used in new implementations.</div>`
        : '';

    // Namespace breadcrumb
    const nsSegments = ['terms'];
    if (term.namespace) nsSegments.push(term.namespace);
    nsSegments.push(term.localName);
    const nsBreadcrumb = `<div class="term-breadcrumb-row" translate="no">${nsSegments.map((seg) => `<span>${escapeHtml(seg)}</span>`).join('<span class="term-breadcrumb-sep">/</span>')}</div>`;

    // Schema.org-style class hierarchy breadcrumbs (for classes with ancestors)
    let hierarchyBreadcrumbs = '';
    if (isClassKind(term.kind) && term.ancestorChain.length > 0) {
        const rows = term.ancestorChain
            .filter((chain) => chain.length > 1)
            .map((chain) => {
                const parts = chain.map((id, idx) =>
                    idx === chain.length - 1
                        ? `<strong>${escapeHtml(id)}</strong>`
                        : renderTermLink(id, options)
                );
                return `<div class="term-breadcrumb-row">${parts.join('<span class="term-breadcrumb-sep">&gt;</span>')}</div>`;
            });
        hierarchyBreadcrumbs = rows.join('\n');
    }

    // Defining ontology module links (overview page + raw .jsonld)
    const definedInLinks = term.definedInModules
        .map((mod) => {
            const moduleIndexPath = join(ontologyDir, mod.module, mod.dirName, 'index.html');
            const rawJsonLdPath = join(ontologyDir, mod.relativeOntologyPath);
            const moduleHref = relative(dirname(currentHtmlPath), moduleIndexPath).replace(/\\/g, '/');
            const rawHref = relative(dirname(currentHtmlPath), rawJsonLdPath).replace(/\\/g, '/');
            return `<a href="${escapeAttr(moduleHref)}">${renderI18nSpan(mod.title)}</a> (<a href="${escapeAttr(rawHref)}">JSON-LD</a>)`;
        })
        .join(', ');

    const descriptionHtml = term.comment?.text
        ? `<p class="term-description">${renderI18nSpan(term.comment)}</p>`
        : '';

    return `<section class="term-card" data-section="header">
        ${deprecatedBanner}
        <nav class="term-breadcrumbs" aria-label="Term hierarchy">
            ${nsBreadcrumb}
            ${hierarchyBreadcrumbs}
        </nav>
        <div class="term-header">
            <h1 class="term-title">
                <span class="term-curie">${escapeHtml(term.curie)}</span>
                <span class="term-label-subtitle">${renderI18nSpan(term.label)}</span>
            </h1>
            <div class="term-badges">${badges.join('')}</div>
        </div>
        <div class="term-meta-bar">
            <div class="term-iri"><strong><span data-i18n-key="spec-meta-canonical-iri">Canonical IRI</span>:</strong> <code>${escapeHtml(term.canonicalIri)}</code></div>
            ${definedInLinks ? `<div class="term-defined-in"><strong><span data-i18n-key="spec-meta-defined-in">Defined in</span>:</strong> ${definedInLinks}</div>` : ''}
        </div>
        ${descriptionHtml}
    </section>`;
}

/**
 * Renders the collapsible English-projected raw JSON-LD definition section (Contract 4).
 *
 * @param {object} term
 * @param {object} options
 * @returns {string}
 */
export function renderCollapsibleJsonLd(term, options) {
    const { currentHtmlPath, ontologyDir } = options;
    const projected = projectJsonLdToEnglish(term.rawNode);
    const jsonString = JSON.stringify(projected, null, 2);

    const rawSourceLinks = term.definedInModules
        .map((mod) => {
            const rawJsonLdPath = join(ontologyDir, mod.relativeOntologyPath);
            const rawHref = relative(dirname(currentHtmlPath), rawJsonLdPath).replace(/\\/g, '/');
            return `<a href="${escapeAttr(rawHref)}">${escapeHtml(mod.relativeOntologyPath)}</a>`;
        })
        .join(', ');

    return `<section class="term-section" data-section="raw-jsonld">
        <h2 data-i18n-key="spec-sec-jsonld-definition">JSON-LD Definition</h2>
        <details class="term-collapsible">
            <summary data-i18n-key="spec-jsonld-summary">View JSON-LD definition (English projection)</summary>
            <p class="term-note"><span data-i18n-key="spec-jsonld-note">English labels and comments are shown here for compactness. View the full 24-language ontology source:</span> ${rawSourceLinks}.</p>
            <pre class="jsonld-snippet"><code>${escapeHtml(jsonString)}</code></pre>
        </details>
    </section>`;
}

/**
 * Renders all universal sections that appear whenever present on any term kind:
 * - Mapped in JSON-LD Contexts (`context-mappings`)
 * - Normative & Legislative Sources + Governing Standards (`sources`)
 * - External Vocabulary Alignments (`alignments`)
 * - Additional Annotations (`additional-annotations`)
 * - Collapsible Raw JSON-LD Definition (`raw-jsonld`)
 *
 * @param {object} term
 * @param {object} options
 * @returns {string}
 */
export function renderUniversalSections(term, options) {
    const { currentHtmlPath, distDir, registry } = options;
    const sections = [];

    // 1. Mapped in JSON-LD Contexts
    if (term.contextMappings.length > 0) {
        const getExpandedEntries = (m) => {
            if (m.keywords && Object.keys(m.keywords).length > 0) {
                return Object.entries(m.keywords);
            }
            const entries = [];
            if (m.typeCoercion) entries.push(['@type', m.typeCoercion]);
            if (m.container) entries.push(['@container', m.container]);
            return entries;
        };

        const hasScopedUnder = term.contextMappings.some((m) => Boolean(m.scopedUnder));
        const hasExpandedBy = term.contextMappings.some((m) => getExpandedEntries(m).length > 0);

        const rows = term.contextMappings.map((m) => {
            const ctxIndexPath = join(distDir, 'contexts', registry.version, m.contextDirName, 'index.html');
            const ctxRawPath = join(distDir, 'contexts', registry.version, m.contextFile);
            const ctxHref = relative(dirname(currentHtmlPath), ctxIndexPath).replace(/\\/g, '/');
            const rawHref = relative(dirname(currentHtmlPath), ctxRawPath).replace(/\\/g, '/');

            const scopedCell = hasScopedUnder
                ? `<td>${m.scopedUnder ? renderTermLink(m.scopedUnder, options) : '—'}</td>`
                : '';

            let expandedCell = '';
            if (hasExpandedBy) {
                const directives = getExpandedEntries(m).map(
                    ([kw, kwVal]) => `<code>${escapeHtml(kw)}: ${escapeHtml(String(kwVal))}</code>`
                );
                expandedCell = `<td>${directives.length > 0 ? directives.join(', ') : '—'}</td>`;
            }

            return `<tr>
                <td><a href="${escapeAttr(ctxHref)}">${escapeHtml(m.contextFile)}</a> (<a href="${escapeAttr(rawHref)}" data-i18n-key="spec-link-raw">raw</a>)</td>
                <td><code>${escapeHtml(m.jsonPath)}</code></td>
                ${scopedCell}
                ${expandedCell}
            </tr>`;
        }).join('\n');

        const tableHtml = `<div class="table-scroll-wrapper"><table class="spec-table" data-table-id="context-mappings">
                <thead>
                    <tr>
                        <th data-col-key="context-file" data-i18n-key="spec-col-context-file">Context File</th>
                        <th data-col-key="json-path" data-i18n-key="spec-col-json-key-path">JSON Key Path</th>
                        ${hasScopedUnder ? '<th data-col-key="scoped-under" data-i18n-key="spec-col-scoped-under">Scoped Under</th>' : ''}
                        ${hasExpandedBy ? '<th data-col-key="expanded-by" data-i18n-key="spec-col-expanded-by">Expanded By</th>' : ''}
                    </tr>
                </thead>
                <tbody>${rows}</tbody>
            </table></div>`;

        const contentHtml = term.contextMappings.length > COLLAPSE_THRESHOLD
            ? `<details class="term-collapsible"><summary><span data-i18n-key="spec-show-all">Show all</span> (${term.contextMappings.length})</summary>${tableHtml}</details>`
            : tableHtml;

        sections.push(`<section class="term-section" data-section="context-mappings">
            <h2 data-i18n-key="spec-sec-mapped-in-contexts">Mapped in JSON-LD Contexts</h2>
            ${contentHtml}
        </section>`);
    }

    // 2. Legislative Sources (dcterms:source — public legislation, typically EUR-Lex)
    if (term.sources.length > 0) {
        const sourceItems = term.sources.map((src) => {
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
            <h2 data-i18n-key="spec-sec-legislative-sources">Legislative Sources</h2>
            <ul>${sourceItems}</ul>
        </section>`);
    }

    // 2b. Governing Standards (dppk:governedBy — non-linked technical standard identifiers/clauses)
    if (term.governedBy.length > 0) {
        const standardItems = term.governedBy
            .map((g) => `<li><code>${escapeHtml(g)}</code></li>`)
            .join('\n');

        sections.push(`<section class="term-section" data-section="governing-standards">
            <h2 data-i18n-key="spec-sec-governing-standards">Governing Standards</h2>
            <ul>${standardItems}</ul>
        </section>`);
    }

    // 3. External Vocabulary Alignments
    const alignmentRows = [];
    const alignmentDefs = [
        ['skos:exactMatch', term.skosMatches.exactMatch],
        ['skos:closeMatch', term.skosMatches.closeMatch],
        ['skos:broadMatch', term.skosMatches.broadMatch],
        ['skos:narrowMatch', term.skosMatches.narrowMatch],
        ['skos:relatedMatch', term.skosMatches.relatedMatch],
        ['owl:equivalentClass', term.equivalentClasses],
        ['owl:equivalentProperty', term.equivalentProperties],
        ['owl:sameAs', term.sameAs],
        ['rdfs:seeAlso', term.seeAlso]
    ];

    for (const [relation, targets] of alignmentDefs) {
        if (targets && targets.length > 0) {
            const links = targets.map((t) => renderTermLink(t, options)).join(', ');
            alignmentRows.push(`<tr><td><code>${escapeHtml(relation)}</code></td><td>${links}</td></tr>`);
        }
    }

    if (alignmentRows.length > 0) {
        sections.push(`<section class="term-section" data-section="alignments">
            <h2 data-i18n-key="spec-sec-alignments">Vocabulary Alignments &amp; Mappings</h2>
            <div class="table-scroll-wrapper"><table class="spec-table" data-table-id="alignments">
                <thead>
                    <tr>
                        <th data-col-key="relation" data-i18n-key="spec-col-relation">Relation</th>
                        <th data-col-key="target" data-i18n-key="spec-col-target-term">Target Term</th>
                    </tr>
                </thead>
                <tbody>${alignmentRows.join('\n')}</tbody>
            </table></div>
        </section>`);
    }

    // 4. Additional Annotations (catch-all so no predicate is ever dropped)
    const extraEntries = Object.entries(term.extraPredicates || {});
    if (extraEntries.length > 0) {
        const extraRows = extraEntries
            .map(([pred, val]) => `<tr><td><code>${escapeHtml(pred)}</code></td><td>${formatPredicateValue(val, options)}</td></tr>`)
            .join('\n');

        sections.push(`<section class="term-section" data-section="additional-annotations">
            <h2 data-i18n-key="spec-sec-additional-annotations">Additional Annotations</h2>
            <div class="table-scroll-wrapper"><table class="spec-table" data-table-id="additional-annotations">
                <thead>
                    <tr>
                        <th data-col-key="predicate" data-i18n-key="spec-col-predicate">Predicate</th>
                        <th data-col-key="value" data-i18n-key="spec-col-value">Value</th>
                    </tr>
                </thead>
                <tbody>${extraRows}</tbody>
            </table></div>
        </section>`);
    }

    // Optional section injected directly above JSON-LD Definition (e.g., Class Details on Class pages)
    if (options.beforeJsonLdHtml) {
        sections.push(options.beforeJsonLdHtml);
    }

    // 5. Collapsible Raw JSON-LD Definition
    sections.push(renderCollapsibleJsonLd(term, options));

    return sections.join('\n');
}

/**
 * Wraps term body HTML in the full standalone HTML document shell (Contracts 3 & 7).
 *
 * @param {object} params
 * @param {object} params.term - TermRecord
 * @param {string} params.bodyHtml - Inner HTML for `<main>` (header card + kind sections + universal sections)
 * @param {string} params.currentHtmlPath - Absolute path where this HTML file will be written
 * @param {string} params.distDir - Path to `dist/spec`
 * @returns {string}
 */
export function renderTermPageShell({
    term,
    bodyHtml,
    currentHtmlPath,
    distDir
}) {
    const siteRootDir = join(distDir, '..');
    const relativePathToRoot = relative(dirname(currentHtmlPath), siteRootDir).replace(/\\/g, '/');
    const kindMeta = KIND_DISPLAY_META[term.kind] || { label: term.kind };
    const pageTitle = `${term.curie} — ${term.label.text || term.localName} (${kindMeta.label}) | DPP Keystone`;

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
        <main class="term-page" data-term-id="${escapeAttr(term.curie)}" data-term-kind="${escapeAttr(term.kind)}" data-term-namespace="${escapeAttr(term.namespace || 'default')}">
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
