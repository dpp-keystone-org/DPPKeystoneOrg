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
    renderPropertyTable,
    renderTermHeaderCard,
    renderTermLink,
    renderUniversalSections,
    resolveTermHref
} from './html-helpers.mjs';

export const MERMAID_MAX_PROPERTIES = 10;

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
 * Produces a safe Mermaid node identifier prefixed with `n_<ns|core>_`
 * to avoid digit-prefixed IDs (e.g. `21DegC`) and Mermaid reserved keywords (e.g. `Class`).
 *
 * @param {{ namespace: string, localName: string }} termRecord
 * @returns {string}
 */
export function toMermaidNodeId(termRecord) {
    const ns = (termRecord.namespace || 'core').replace(/[^A-Za-z0-9_]/g, '_');
    const sanitizedLocal = String(termRecord.localName || '').replace(/[^A-Za-z0-9_]/g, '_');
    return `n_${ns}_${sanitizedLocal}`;
}

/**
 * Builds the readability-capped Mermaid class diagram section (Contract 6).
 * Returns `{ diagramSectionHtml: '', includeMermaid: false }` when the class
 * has no internal structural relationships.
 *
 * @param {object} term
 * @param {object} renderCtx
 * @returns {{ diagramSectionHtml: string, includeMermaid: boolean }}
 */
function buildClassDiagramSection(term, renderCtx) {
    const { registry } = renderCtx;

    const internalParents = term.subClassOf
        .filter((parentId) => parentId !== term.curie && registry?.byCurie?.has(parentId))
        .map((parentId) => registry.byCurie.get(parentId));

    const internalSubClasses = term.subClasses
        .filter((subId) => subId !== term.curie && registry?.byCurie?.has(subId))
        .map((subId) => registry.byCurie.get(subId));

    const internalObjectPropEdges = [];
    const seenEdges = new Set();
    for (const propCurie of term.directProperties) {
        const prop = registry?.byCurie?.get(propCurie);
        if (!prop || (prop.kind !== 'ObjectProperty' && prop.kind !== 'Property')) continue;
        for (const rangeId of prop.ranges) {
            const rangeTerm = registry?.byCurie?.get(rangeId);
            if (!rangeTerm || rangeTerm.kind === 'Datatype') continue;
            const edgeKey = `${rangeTerm.curie}::${prop.localName}`;
            if (!seenEdges.has(edgeKey)) {
                seenEdges.add(edgeKey);
                internalObjectPropEdges.push({
                    propLocalName: prop.localName,
                    rangeTerm
                });
            }
        }
    }

    const hasStructuralRelations =
        internalParents.length > 0 ||
        internalSubClasses.length > 0 ||
        internalObjectPropEdges.length > 0;

    if (!hasStructuralRelations) {
        return { diagramSectionHtml: '', includeMermaid: false };
    }

    const nodesByCurie = new Map();
    nodesByCurie.set(term.curie, term);
    for (const p of internalParents) nodesByCurie.set(p.curie, p);
    for (const s of internalSubClasses) nodesByCurie.set(s.curie, s);
    for (const e of internalObjectPropEdges) nodesByCurie.set(e.rangeTerm.curie, e.rangeTerm);

    const mainNodeId = toMermaidNodeId(term);
    const lines = ['classDiagram'];

    // Node declarations with readable CURIE labels
    for (const nodeTerm of nodesByCurie.values()) {
        const nodeId = toMermaidNodeId(nodeTerm);
        const label = nodeTerm.curie.replace(/"/g, "'");
        lines.push(`    class ${nodeId}["${label}"]`);
    }

    // Main class direct properties (capped at MERMAID_MAX_PROPERTIES for readability)
    const displayedProps = term.directProperties.slice(0, MERMAID_MAX_PROPERTIES);
    for (const propCurie of displayedProps) {
        const prop = registry?.byCurie?.get(propCurie);
        const propLabel = prop ? prop.localName : propCurie.split(':').pop();
        lines.push(`    ${mainNodeId} : +${propLabel}`);
    }
    if (term.directProperties.length > MERMAID_MAX_PROPERTIES) {
        const remaining = term.directProperties.length - MERMAID_MAX_PROPERTIES;
        lines.push(`    ${mainNodeId} : +... (${remaining} more properties)`);
    }

    // Superclass and subclass inheritance edges
    for (const parentTerm of internalParents) {
        lines.push(`    ${toMermaidNodeId(parentTerm)} <|-- ${mainNodeId}`);
    }
    for (const subTerm of internalSubClasses) {
        lines.push(`    ${mainNodeId} <|-- ${toMermaidNodeId(subTerm)}`);
    }

    // Internal object-property range edges
    for (const { propLocalName, rangeTerm } of internalObjectPropEdges) {
        lines.push(`    ${mainNodeId} --> ${toMermaidNodeId(rangeTerm)} : ${propLocalName}`);
    }

    // Click directives for all linked internal nodes (excluding current class itself)
    for (const nodeTerm of nodesByCurie.values()) {
        if (nodeTerm.curie === term.curie) continue;
        const resolved = resolveTermHref(nodeTerm.curie, renderCtx);
        if (resolved.kind === 'internal' && resolved.href) {
            const nodeId = toMermaidNodeId(nodeTerm);
            const tooltip = nodeTerm.curie.replace(/"/g, "'");
            lines.push(`    click ${nodeId} href "${resolved.href}" "${tooltip}"`);
        }
    }

    const diagramText = lines.join('\n');
    const diagramSectionHtml = `<section class="term-section" data-section="diagram">
        <h2>Class Diagram</h2>
        <div class="mermaid-wrapper"><pre class="mermaid">${diagramText}</pre></div>
    </section>`;

    return { diagramSectionHtml, includeMermaid: true };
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

    const factsHeading = term.kind === 'Datatype' ? 'Datatype Details' : 'Class Details';
    const factsSectionHtml = factTableHtml
        ? `<section class="term-section" data-section="facts">
            <h2>${factsHeading}</h2>
            ${factTableHtml}
        </section>`
        : '';

    // Step 1.5 hook: Enumeration Values (`data-section="enum-values"`) will render here for EnumerationClass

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

    // Mermaid Class Diagram (Contract 6)
    const { diagramSectionHtml, includeMermaid } = buildClassDiagramSection(term, renderCtx);

    const bodyHtml = [
        renderTermHeaderCard(term, renderCtx),
        factsSectionHtml,
        directPropsSectionHtml,
        inheritedPropsSectionHtml,
        subtypesSectionHtml,
        usedAsRangeSectionHtml,
        diagramSectionHtml,
        renderUniversalSections(term, renderCtx)
    ].filter(Boolean).join('\n');

    return {
        bodyHtml,
        includeMermaid
    };
}
