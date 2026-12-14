/**
 * @file render-class-page.mjs
 * @description Renders canonical Schema.org-style HTML body content for
 * ontology class and datatype terms (`Class`, `Datatype`, and `EnumerationClass`
 * in Step 1.5).
 *
 * Implements Contracts 1–6 and Steps 1.3–1.5 of
 * `designs/2026-12-10-schema-org-style-term-documentation.md`.
 */
import {
    COLLAPSE_THRESHOLD,
    escapeHtml,
    renderAnnotationLabel,
    renderCollapsibleList,
    renderFactTable,
    renderI18nSpan,
    renderPropertyTable,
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
                ? `<td>${record?.unitSymbol ? `<span class="term-unit-symbol-badge">${escapeHtml(record.unitSymbol)}</span>` : '—'}</td>`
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
        <h2>Enumeration Values</h2>
        <table class="spec-table">
            <thead>
                <tr>
                    <th>Value</th>
                    ${hasSymbols ? '<th>Symbol</th>' : ''}
                    <th><span data-i18n-key="description-column">Description</span></th>
                </tr>
            </thead>
            <tbody>
                ${rowsHtml}
            </tbody>
        </table>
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
    if (term.isEnumeration || term.kind === 'EnumerationClass' || !term.instances || term.instances.length === 0) {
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
                ? `<td>${record?.unitSymbol ? `<span class="term-unit-symbol-badge">${escapeHtml(record.unitSymbol)}</span>` : '—'}</td>`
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
        <h2>Instances</h2>
        <table class="spec-table">
            <thead>
                <tr>
                    <th>Instance</th>
                    ${hasSymbols ? '<th>Symbol</th>' : ''}
                    <th><span data-i18n-key="description-column">Description</span></th>
                </tr>
            </thead>
            <tbody>
                ${rowsHtml}
            </tbody>
        </table>
    </section>`;
}

/**
 * Renders the canonical body HTML for a class or datatype term (`Class`,
 * `Datatype`, and `EnumerationClass` in Step 1.5).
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
            valueHtml: renderRefGroup(term.subClassOf, renderCtx, 'superclasses')
        },
        {
            label: 'Unit',
            labelHtml: renderAnnotationLabel('Unit', 'dppk:unit', renderCtx),
            valueHtml: unitValueHtml
        },
        {
            label: 'Visibility',
            labelHtml: renderAnnotationLabel('Visibility', 'dppk:visibility', renderCtx),
            valueHtml: visibilityHtml
        },
        {
            label: 'RDF Type',
            valueHtml: rdfTypesHtml
        }
    ]);

    const isDatatype = term.kind === 'Datatype';
    const factsHeading = isDatatype ? 'Datatype Details' : 'Class Details';
    const factsSectionHtml = factTableHtml
        ? `<section class="term-section" data-section="facts">
            <h2>${factsHeading}</h2>
            ${factTableHtml}
        </section>`
        : '';

    // Enumeration Values (`data-section="enum-values"`) for EnumerationClass terms (Step 1.5)
    const enumValuesSectionHtml = renderEnumValuesSection(term, renderCtx);

    // Direct Properties
    const directPropsTableHtml = term.directProperties.length > 0
        ? renderPropertyTable(term.directProperties, renderCtx)
        : '';
    const directPropsSectionHtml = directPropsTableHtml
        ? `<section class="term-section" data-section="direct-properties">
            <h2><span data-i18n-key="properties-header">Properties</span></h2>
            ${directPropsTableHtml}
        </section>`
        : '';

    // Inherited Properties grouped by superclass (Schema.org style)
    let inheritedPropsSectionHtml = '';
    if (term.inheritedProperties.length > 0) {
        const groupsHtml = term.inheritedProperties
            .map((group) => {
                const tableHtml = renderPropertyTable(group.properties, renderCtx);
                if (!tableHtml) return '';
                const ancestorLink = renderTermLink(group.fromClass, renderCtx);
                return `<h3 class="term-subsection-heading">Properties from ${ancestorLink}</h3>\n${tableHtml}`;
            })
            .filter(Boolean)
            .join('\n');

        if (groupsHtml) {
            inheritedPropsSectionHtml = `<section class="term-section" data-section="inherited-properties">
                <h2>Inherited Properties</h2>
                ${groupsHtml}
            </section>`;
        }
    }

    // Typed Instances (e.g. dppk:Unit -> Percent, Kilogram, KilowattHour, ...)
    const instancesSectionHtml = renderInstancesSection(term, renderCtx);

    // Subtypes (reverse of rdfs:subClassOf)
    const subtypesSectionHtml = term.subClasses.length > 0
        ? `<section class="term-section" data-section="subtypes">
            <h2>More Specific Types</h2>
            ${renderCollapsibleList(
                term.subClasses.map((subId) => renderTermLink(subId, renderCtx, { className: 'pill-link' })),
                { summaryLabel: 'subtypes' }
            )}
        </section>`
        : '';

    // Referenced as Value Type By (reverse of rdfs:range / schema:rangeIncludes)
    const usedAsRangeSectionHtml = term.usedAsRangeBy.length > 0
        ? `<section class="term-section" data-section="used-as-range">
            <h2>Referenced as Value Type By</h2>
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
        directPropsSectionHtml,
        inheritedPropsSectionHtml,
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
