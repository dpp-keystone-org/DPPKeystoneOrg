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
    escapeAttr,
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
    const { registry } = renderCtx;

    // Deduplicate Enumeration vs Instance of: if @type only repeats the owning EnumerationClass(es),
    // show it once under "Enumeration"; only show "Instance of" for non-enum classes or extra @types.
    const enumSet = new Set(term.memberOfEnums || []);
    const extraTypes = (term.rdfTypes || []).filter((t) => !enumSet.has(t));

    const unitSymbolHtml = term.unitSymbol
        ? `<span class="term-unit-symbol-badge">${escapeHtml(term.unitSymbol)}</span>`
        : '';

    const factTableHtml = renderFactTable([
        {
            label: 'Enumeration',
            valueHtml: renderRefGroup(term.memberOfEnums, renderCtx, 'enumerations')
        },
        {
            label: 'Instance of',
            valueHtml: renderRefGroup(extraTypes, renderCtx, 'types')
        },
        {
            label: 'Unit Symbol',
            labelHtml: renderAnnotationLabel('Unit Symbol', 'dppk:unitSymbol', renderCtx),
            valueHtml: unitSymbolHtml
        },
        {
            label: 'Used as value of',
            valueHtml: renderRefGroup(term.validValueForProperties, renderCtx, 'properties')
        }
    ]);

    const factsHeading = getDetailsHeading(term.kind);
    const factsSectionHtml = factTableHtml
        ? `<section class="term-section" data-section="facts">
            <h2>${factsHeading}</h2>
            ${factTableHtml}
        </section>`
        : '';

    // Generic structural predicate backlinks (dppk:unit, dppk:visibility, or any future registered predicate)
    const predicateEntries = Object.entries(term.referencedByPredicate || {})
        .filter(([, referrers]) => Array.isArray(referrers) && referrers.length > 0)
        .sort(([a], [b]) => {
            const localA = registry?.byCurie?.get(a)?.localName || a;
            const localB = registry?.byCurie?.get(b)?.localName || b;
            const cmp = localA.toLowerCase().localeCompare(localB.toLowerCase());
            return cmp !== 0 ? cmp : a.localeCompare(b);
        });

    const reversePredicateSectionsHtml = predicateEntries
        .map(([predCurie, referrerIds]) => {
            const predLabelHtml = renderTermLink(predCurie, renderCtx, { labelOnly: true });
            return `<section class="term-section" data-section="used-by-properties" data-predicate="${escapeAttr(predCurie)}">
                <h2>Used as ${predLabelHtml} in definitions of:</h2>
                ${renderCollapsibleList(
                    referrerIds.map((id) => renderTermLink(id, renderCtx, { className: 'pill-link' })),
                    { summaryLabel: 'terms' }
                )}
            </section>`;
        })
        .join('\n');

    const bodyHtml = [
        renderTermHeaderCard(term, renderCtx),
        factsSectionHtml,
        reversePredicateSectionsHtml,
        renderUniversalSections(term, renderCtx)
    ].filter(Boolean).join('\n');

    return {
        bodyHtml,
        includeMermaid: false
    };
}
