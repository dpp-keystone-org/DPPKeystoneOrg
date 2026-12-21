/**
 * @file render-property-page.mjs
 * @description Renders canonical Schema.org-style HTML body content for
 * ontology property terms (`ObjectProperty`, `DatatypeProperty`,
 * `AnnotationProperty`, `Property`).
 *
 * Implements Contracts 1–5 and Steps 1.1–1.2 of
 * `designs/2026-12-10-schema-org-style-term-documentation.md`.
 */
import {
    COLLAPSE_THRESHOLD,
    escapeHtml,
    renderAnnotationLabel,
    renderCollapsibleList,
    renderFactTable,
    renderTermHeaderCard,
    renderTermLink,
    renderUniversalSections
} from './html-helpers.mjs';

/**
 * Formats an array of term references:
 * - 1 item: single inline link
 * - 2..COLLAPSE_THRESHOLD items: clean vertical `<ul class="term-ref-list">` (one per line)
 * - > COLLAPSE_THRESHOLD items: collapsible `<details>` wrapping `<ul class="term-ref-list">`
 */
function renderRefGroup(refs, renderCtx, summaryLabel) {
    if (!refs || refs.length === 0) return '';
    if (refs.length === 1) {
        return renderTermLink(refs[0], renderCtx, { showLabel: true });
    }
    const itemsHtml = refs
        .map((ref) => `<li>${renderTermLink(ref, renderCtx, { showLabel: true })}</li>`)
        .join('\n');
    const listHtml = `<ul class="term-ref-list">\n${itemsHtml}\n</ul>`;
    if (refs.length > COLLAPSE_THRESHOLD) {
        return `<details class="term-collapsible"><summary><span data-i18n-key="spec-show-all">Show all</span> (${refs.length})</summary>${listHtml}</details>`;
    }
    return listHtml;
}

/**
 * Renders the canonical body HTML for a property term (`ObjectProperty`,
 * `DatatypeProperty`, `AnnotationProperty`, or `Property`).
 *
 * @param {object} term - TermRecord from `term-registry.mjs`
 * @param {object} renderCtx - Locked Contract 1 render context
 * @returns {{ bodyHtml: string, includeMermaid: boolean }}
 */
export function renderPropertyPage(term, renderCtx) {
    const { registry } = renderCtx;

    // Unit row: linked unit term + pure inline unitSymbol badge (preserves exact row height & baseline)
    let unitValueHtml = '';
    if (term.unit) {
        const unitTerm = registry?.byCurie?.get(term.unit);
        const unitLink = renderTermLink(term.unit, renderCtx, { showLabel: true });
        unitValueHtml = unitTerm?.unitSymbol
            ? `${unitLink} <span class="term-unit-symbol-badge">${escapeHtml(unitTerm.unitSymbol)}</span>`
            : unitLink;
    }

    // Visibility row: linked visibility value with localized label
    const visibilityHtml = term.visibility
        ? renderTermLink(term.visibility, renderCtx, { showLabel: true })
        : '';

    // Sub-properties (reverse of rdfs:subPropertyOf)
    const subPropsHtml = term.subProperties.length > 0
        ? renderCollapsibleList(
            term.subProperties.map((p) => renderTermLink(p, renderCtx, { className: 'pill-link' })),
            { summaryLabel: 'sub-properties' }
        )
        : '';

    const rdfTypesHtml = term.rdfTypes.length > 0
        ? term.rdfTypes.map((t) => renderTermLink(t, renderCtx)).join(', ')
        : '';

    const factTableHtml = renderFactTable([
        {
            label: 'Used on types',
            i18nKey: 'spec-fact-used-on-types',
            valueHtml: renderRefGroup(term.domains, renderCtx, 'types')
        },
        {
            label: 'Expected value type',
            i18nKey: 'spec-fact-expected-value-type',
            valueHtml: renderRefGroup(term.ranges, renderCtx, 'types')
        },
        {
            label: 'Unit',
            labelHtml: registry?.byCurie?.has('dppk:unit') ? renderAnnotationLabel('Unit', 'dppk:unit', renderCtx) : null,
            i18nKey: 'spec-kind-unit',
            valueHtml: unitValueHtml
        },
        {
            label: 'Visibility',
            labelHtml: registry?.byCurie?.has('dppk:visibility') ? renderAnnotationLabel('Visibility', 'dppk:visibility', renderCtx) : null,
            i18nKey: 'spec-fact-visibility',
            valueHtml: visibilityHtml
        },
        {
            label: 'Sub-property of',
            i18nKey: 'spec-fact-sub-property-of',
            valueHtml: renderRefGroup(term.subPropertyOf, renderCtx, 'super-properties')
        },
        {
            label: 'Sub-properties',
            i18nKey: 'spec-fact-sub-properties',
            valueHtml: subPropsHtml
        },
        {
            label: 'Inverse of',
            i18nKey: 'spec-fact-inverse-of',
            valueHtml: renderRefGroup(term.inverseOf, renderCtx, 'inverse properties')
        },
        {
            label: 'RDF Type',
            i18nKey: 'spec-fact-rdf-type',
            valueHtml: rdfTypesHtml
        }
    ]);

    const factsSectionHtml = factTableHtml
        ? `<section class="term-section" data-section="facts">
            <h2 data-i18n-key="spec-sec-property-details">Property Details</h2>
            ${factTableHtml}
        </section>`
        : '';

    const bodyHtml = [
        renderTermHeaderCard(term, renderCtx),
        factsSectionHtml,
        renderUniversalSections(term, renderCtx)
    ].filter(Boolean).join('\n');

    return {
        bodyHtml,
        includeMermaid: false
    };
}
