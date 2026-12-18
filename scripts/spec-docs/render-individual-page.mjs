/**
 * @file render-individual-page.mjs
 * @description Renders canonical Schema.org-style HTML body content for
 * ontology individual and unit terms (`Unit`, `EnumerationMember`, and
 * `NamedIndividual`).
 *
 * Implements Contracts 1–5, 7 and Step 1.6 of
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
        return `<details class="term-collapsible"><summary>Show all ${refs.length} ${escapeHtml(summaryLabel)}</summary>${listHtml}</details>`;
    }
    return listHtml;
}

/**
 * Resolves the Details section heading for an individual term kind.
 * @param {string} kind
 * @returns {string}
 */
function getDetailsHeading(kind) {
    if (kind === 'Unit') return 'Unit Details';
    if (kind === 'EnumerationMember') return 'Enumeration Value Details';
    return 'Individual Details';
}

/**
 * Renders the canonical body HTML for an individual or unit term (`Unit`,
 * `EnumerationMember`, or `NamedIndividual`).
 *
 * @param {object} term - TermRecord from `term-registry.mjs`
 * @param {object} renderCtx - Locked Contract 1 render context
 * @returns {{ bodyHtml: string, includeMermaid: boolean }}
 */
export function renderIndividualPage(term, renderCtx) {
    const unitSymbolHtml = term.unitSymbol
        ? `<span class="term-unit-symbol-badge">${escapeHtml(term.unitSymbol)}</span>`
        : '';

    const factTableHtml = renderFactTable([
        {
            label: 'Instance of',
            valueHtml: renderRefGroup(term.rdfTypes, renderCtx, 'types')
        },
        {
            label: 'Unit Symbol',
            labelHtml: renderAnnotationLabel('Unit Symbol', 'dppk:unitSymbol', renderCtx),
            valueHtml: unitSymbolHtml
        },
        {
            label: 'Part of Enumeration',
            valueHtml: renderRefGroup(term.memberOfEnums, renderCtx, 'enumerations')
        }
    ]);

    const factsHeading = getDetailsHeading(term.kind);
    const factsSectionHtml = factTableHtml
        ? `<section class="term-section" data-section="facts">
            <h2>${factsHeading}</h2>
            ${factTableHtml}
        </section>`
        : '';

    const usedAsUnitSectionHtml = term.usedAsUnitBy.length > 0
        ? `<section class="term-section" data-section="used-by-properties">
            <h2>Used as Unit By</h2>
            ${renderCollapsibleList(
                term.usedAsUnitBy.map((id) => renderTermLink(id, renderCtx, { className: 'pill-link' })),
                { summaryLabel: 'properties' }
            )}
        </section>`
        : '';

    const usedAsVisibilitySectionHtml = term.usedAsVisibilityBy.length > 0
        ? `<section class="term-section" data-section="used-by-properties">
            <h2>Used as Visibility By</h2>
            ${renderCollapsibleList(
                term.usedAsVisibilityBy.map((id) => renderTermLink(id, renderCtx, { className: 'pill-link' })),
                { summaryLabel: 'terms' }
            )}
        </section>`
        : '';

    const bodyHtml = [
        renderTermHeaderCard(term, renderCtx),
        factsSectionHtml,
        usedAsUnitSectionHtml,
        usedAsVisibilitySectionHtml,
        renderUniversalSections(term, renderCtx)
    ].filter(Boolean).join('\n');

    return {
        bodyHtml,
        includeMermaid: false
    };
}
