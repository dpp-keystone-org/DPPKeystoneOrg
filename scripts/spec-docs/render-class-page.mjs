/**
 * @file render-class-page.mjs
 * @description Renders canonical Schema.org-style HTML body content for
 * ontology class and datatype terms (`Class`, `Datatype`, and `EnumerationClass`).
 *
 * Implements Contracts 1–6 and Steps 1.3–1.5, 1.8 of
 * `designs/2026-12-10-schema-org-style-term-documentation.md`.
 */
import {
    COLLAPSE_THRESHOLD,
    escapeHtml,
    renderAnnotationLabel,
    renderCollapsibleList,
    renderFactTable,
    renderI18nSpan,
    renderTermHeaderCard,
    renderTermLink,
    renderUnifiedPropertyTable,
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
 * Renders the Enumeration Values table (`data-section="enum-values"`) for
 * `EnumerationClass` terms (`owl:oneOf` + any additional `@type` instances).
 *
 * Preserves `term.oneOf` declaration order first (important for ordered scales
 * such as tyre label grades A -> E or granularity levels Model -> Batch -> Item),
 * then appends any additional typed instances from `term.instances` not already
 * listed in `owl:oneOf`.
 *
 * @param {object} term
 * @param {object} renderCtx
 * @returns {string}
 */
function renderEnumValuesSection(term, renderCtx) {
    if (term.kind !== 'EnumerationClass' && !term.isEnumeration) {
        return '';
    }

    const combinedIds = [];
    const seen = new Set();
    for (const memberId of term.oneOf || []) {
        if (!seen.has(memberId)) {
            seen.add(memberId);
            combinedIds.push(memberId);
        }
    }
    for (const instId of term.instances || []) {
        if (!seen.has(instId)) {
            seen.add(instId);
            combinedIds.push(instId);
        }
    }

    if (combinedIds.length === 0) {
        return '';
    }

    const { registry } = renderCtx;
    const memberEntries = combinedIds.map((memberId) => ({
        id: memberId,
        record: registry?.byCurie?.get(memberId) || null
    }));

    const hasSymbols = memberEntries.some((entry) => Boolean(entry.record?.unitSymbol));

    const rowsHtml = memberEntries
        .map(({ id, record }) => {
            const valueLink = renderTermLink(id, renderCtx, { showLabel: true });
            const symbolCell = hasSymbols
                ? `<td class="col-symbol-cell">${record?.unitSymbol ? `<span class="term-unit-symbol-badge">${escapeHtml(record.unitSymbol)}</span>` : '—'}</td>`
                : '';
            const descHtml = record?.comment?.text ? renderI18nSpan(record.comment) : '—';

            return `<tr>
                <td>${valueLink}</td>
                ${symbolCell}
                <td>${descHtml}</td>
            </tr>`;
        })
        .join('\n');

    return `<section class="term-section" data-section="enum-values">
        <h2 data-i18n-key="spec-sec-enumeration-values">Enumeration Values</h2>
        <div class="table-scroll-wrapper"><table class="spec-table" data-table-id="enum-values">
            <colgroup>
                <col class="col-value">
                ${hasSymbols ? '<col class="col-symbol">' : ''}
                <col class="col-description">
            </colgroup>
            <thead>
                <tr>
                    <th data-col-key="value" data-i18n-key="spec-col-value">Value</th>
                    ${hasSymbols ? '<th data-col-key="symbol" data-i18n-key="spec-col-symbol">Symbol</th>' : ''}
                    <th data-col-key="description"><span data-i18n-key="description-column">Description</span></th>
                </tr>
            </thead>
            <tbody>
                ${rowsHtml}
            </tbody>
        </table></div>
    </section>`;
}

/**
 * Renders the typed Instances table (`data-section="instances"`) for non-enumeration
 * classes that have `@type` instantiations (e.g., `dppk:Unit` -> `Percent`, `Kilogram`, `KilowattHour`).
 *
 * Includes an optional `Symbol` column when at least one instance defines `dppk:unitSymbol`.
 *
 * @param {object} term
 * @param {object} renderCtx
 * @returns {string}
 */
function renderInstancesSection(term, renderCtx) {
    if (term.kind === 'EnumerationClass' || term.isEnumeration || !term.instances || term.instances.length === 0) {
        return '';
    }

    const { registry } = renderCtx;
    const instanceEntries = term.instances
        .map((instId) => ({
            id: instId,
            record: registry?.byCurie?.get(instId) || null
        }));

    const hasSymbols = instanceEntries.some((entry) => Boolean(entry.record?.unitSymbol));

    const rowsHtml = instanceEntries
        .map(({ id, record }) => {
            const instLink = renderTermLink(id, renderCtx, { showLabel: true });
            const symbolCell = hasSymbols
                ? `<td class="col-symbol-cell">${record?.unitSymbol ? `<span class="term-unit-symbol-badge">${escapeHtml(record.unitSymbol)}</span>` : '—'}</td>`
                : '';
            const descHtml = record?.comment?.text ? renderI18nSpan(record.comment) : '—';

            return `<tr>
                <td>${instLink}</td>
                ${symbolCell}
                <td>${descHtml}</td>
            </tr>`;
        })
        .join('\n');

    return `<section class="term-section" data-section="instances">
        <h2 data-i18n-key="spec-sec-instances">Instances</h2>
        <div class="table-scroll-wrapper"><table class="spec-table" data-table-id="class-instances">
            <colgroup>
                <col class="col-instance">
                ${hasSymbols ? '<col class="col-symbol">' : ''}
                <col class="col-description">
            </colgroup>
            <thead>
                <tr>
                    <th data-col-key="instance" data-i18n-key="spec-col-instance">Instance</th>
                    ${hasSymbols ? '<th data-col-key="symbol" data-i18n-key="spec-col-symbol">Symbol</th>' : ''}
                    <th data-col-key="description"><span data-i18n-key="description-column">Description</span></th>
                </tr>
            </thead>
            <tbody>
                ${rowsHtml}
            </tbody>
        </table></div>
    </section>`;
}

/**
 * Renders the canonical body HTML for a class or datatype term (`Class`,
 * `Datatype`, or `EnumerationClass`).
 *
 * @param {object} term - TermRecord from `term-registry.mjs`
 * @param {object} renderCtx - Locked Contract 1 render context
 * @returns {{ bodyHtml: string, includeMermaid: boolean }}
 */
export function renderClassPage(term, renderCtx) {
    const { registry } = renderCtx;

    // Unit row (e.g. dppk:KgWeightLiteral, dppk:MetersLengthLiteral)
    let unitValueHtml = '';
    if (term.unit) {
        const unitTerm = registry?.byCurie?.get(term.unit);
        const unitLink = renderTermLink(term.unit, renderCtx, { showLabel: true });
        unitValueHtml = unitTerm?.unitSymbol
            ? `${unitLink} <span class="term-unit-symbol-badge">${escapeHtml(unitTerm.unitSymbol)}</span>`
            : unitLink;
    }

    // Visibility row (e.g. dppk:Component)
    const visibilityHtml = term.visibility
        ? renderTermLink(term.visibility, renderCtx, { showLabel: true })
        : '';

    const rdfTypesHtml = term.rdfTypes.length > 0
        ? term.rdfTypes.map((t) => renderTermLink(t, renderCtx)).join(', ')
        : '';

    const factTableHtml = renderFactTable([
        {
            label: 'Sub-class of',
            i18nKey: 'spec-fact-sub-class-of',
            valueHtml: renderRefGroup(term.subClassOf, renderCtx, 'superclasses')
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
            label: 'RDF Type',
            i18nKey: 'spec-fact-rdf-type',
            valueHtml: rdfTypesHtml
        }
    ]);

    const isDatatype = term.kind === 'Datatype';
    const factsHeading = isDatatype ? 'Datatype Details' : 'Class Details';
    const factsHeadingKey = isDatatype ? 'spec-sec-datatype-details' : 'spec-sec-class-details';
    const factsSectionHtml = factTableHtml
        ? `<section class="term-section" data-section="facts">
            <h2 data-i18n-key="${factsHeadingKey}">${factsHeading}</h2>
            ${factTableHtml}
        </section>`
        : '';

    // Enumeration Values (`data-section="enum-values"`) for EnumerationClass
    const enumValuesSectionHtml = renderEnumValuesSection(term, renderCtx);

    // Unified 3-column Schema.org-style Properties table (Direct + Inherited in one multi-<tbody> table)
    const unifiedPropsTableHtml = renderUnifiedPropertyTable({
        directProperties: term.directProperties,
        inheritedProperties: term.inheritedProperties
    }, renderCtx);
    const propertiesSectionHtml = unifiedPropsTableHtml
        ? `<section class="term-section" data-section="properties">
            <h2><span data-i18n-key="properties-header">Properties</span></h2>
            ${unifiedPropsTableHtml}
        </section>`
        : '';

    // Typed Instances (e.g. dppk:Unit -> Percent, Kilogram, KilowattHour, ...)
    const instancesSectionHtml = renderInstancesSection(term, renderCtx);

    // Subtypes (reverse of rdfs:subClassOf)
    const subtypesSectionHtml = term.subClasses.length > 0
        ? `<section class="term-section" data-section="subtypes">
            <h2 data-i18n-key="spec-sec-more-specific-types">More Specific Types</h2>
            ${renderCollapsibleList(
                term.subClasses.map((subId) => renderTermLink(subId, renderCtx, { className: 'pill-link' })),
                { summaryLabel: 'subtypes' }
            )}
        </section>`
        : '';

    // Referenced as Value Type By (reverse of rdfs:range / schema:rangeIncludes)
    const usedAsRangeSectionHtml = term.usedAsRangeBy.length > 0
        ? `<section class="term-section" data-section="used-as-range">
            <h2 data-i18n-key="spec-sec-referenced-as-value-type">Referenced as Value Type By</h2>
            ${renderCollapsibleList(
                term.usedAsRangeBy.map((propId) => renderTermLink(propId, renderCtx, { className: 'pill-link' })),
                { summaryLabel: 'properties' }
            )}
        </section>`
        : '';

    // Contract 6: Datatype Details stays right below header; Class Details moves directly above JSON-LD Definition
    const universalHtml = renderUniversalSections(
        term,
        isDatatype ? renderCtx : { ...renderCtx, beforeJsonLdHtml: factsSectionHtml }
    );

    const bodyHtml = [
        renderTermHeaderCard(term, renderCtx),
        isDatatype ? factsSectionHtml : '',
        enumValuesSectionHtml,
        propertiesSectionHtml,
        instancesSectionHtml,
        subtypesSectionHtml,
        usedAsRangeSectionHtml,
        universalHtml
    ].filter(Boolean).join('\n');

    return {
        bodyHtml,
        includeMermaid: false
    };
}
