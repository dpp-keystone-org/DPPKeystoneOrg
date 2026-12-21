/**
 * @file generate-spec-docs.mjs
 * @description The core engine for generating the HTML specification documentation from the raw JSON-LD ontology and context files.
 * 
 * IMPORTANT NOTES FOR SESSIONS MODIFYING THIS SCRIPT:
 * - This script performs deep graph traversal and custom parsing of JSON-LD structures (e.g., `parseOntologyMetadata`, `parseContextMetadata`).
 * - It handles multi-language extraction (`getI18nData`) and UI translation wrapping (`renderI18nSpan`).
 * - Because it transforms complex JSON-LD into static HTML (including Mermaid.js diagrams), it is highly sensitive to changes in the ontology structure, vocabulary usage, or directory layout.
 */
import { readdir, readFile, writeFile, mkdir, access } from 'fs/promises';
import { join, basename, dirname, resolve, relative } from 'path';
import { parse as jsoncParse } from 'jsonc-parser';
import { KEYSTONE_VERSION } from '../src/lib/keystone-version.js';
import { buildTermRegistry, isPropertyKind, isClassKind } from './spec-docs/term-registry.mjs';
import { renderTermPageShell } from './spec-docs/html-helpers.mjs';
import { renderPropertyPage } from './spec-docs/render-property-page.mjs';
import { renderClassPage } from './spec-docs/render-class-page.mjs';
import { renderIndividualPage } from './spec-docs/render-individual-page.mjs';
import { renderContextDescriptionPage } from './spec-docs/render-context-page.mjs';
import { renderModuleOverviewPage } from './spec-docs/render-module-page.mjs';
import { renderGlobalVocabularyIndexPage } from './spec-docs/render-global-index-page.mjs';
import {
    renderOntologyDirectoryIndexPage,
    renderContextDirectoryIndexPage,
    renderLatestContextsIndexPage,
    renderValidationHubPage,
    renderExamplesHubPage
} from './spec-docs/render-hub-pages.mjs';

const DPPK_PREFIX_REGEX = /^dppk(?:-[A-Za-z0-9_-]+)?:/;
const isDppkCurie = (value) => typeof value === 'string' && DPPK_PREFIX_REGEX.test(value);
const PROPERTY_TYPES = new Set([
    'owl:ObjectProperty',
    'owl:DatatypeProperty',
    'owl:AnnotationProperty',
    'rdf:Property'
]);

export const getFragment = (id) => {
    if (id.includes('#')) {
        return id.substring(id.lastIndexOf('#') + 1);
    }
    const parts = id.split(':');
    if (parts.length > 1) {
        return parts[parts.length - 1];
    }
    return id.replace(/:/g, '_');
};

export function getI18nData(label, fallback) {
    let text = fallback || (label && label['@id']) || (typeof label === 'string' ? label : JSON.stringify(label));
    let raw = null;

    if (typeof label === 'string') {
        text = label;
        raw = [{ "@language": "en", "@value": label }];
    } else if (Array.isArray(label)) {
        raw = label;
        const enLabel = label.find(l => l['@language'] === 'en');
        if (enLabel) {
            text = enLabel['@value'];
        } else if (label.length > 0 && label[0]['@value']) {
            text = label[0]['@value'];
        }
    } else if (typeof label === 'object' && label !== null && label['@value']) {
        text = label['@value'];
        raw = [label];
    }
    return { text, raw };
}

export function renderI18nSpan(i18nData) {
    if (!i18nData) return '';
    if (typeof i18nData === 'string') return i18nData; // Fallback
    if (!i18nData.raw) return i18nData.text || '';
    
    // Escape quotes for data attribute
    const jsonStr = JSON.stringify(i18nData.raw).replace(/&/g, '&amp;').replace(/'/g, '&#39;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return `<span class="i18n-text" data-i18n="${jsonStr}">${i18nData.text}</span>`;
}

async function listFilesInDir(dir, predicate) {
    try {
        const dirents = await readdir(dir, { withFileTypes: true });
        return dirents
            .filter((d) => d.isFile() && !d.name.startsWith('.') && predicate(d.name))
            .map((d) => d.name)
            .sort((a, b) => a.localeCompare(b));
    } catch (err) {
        if (err.code === 'ENOENT') return [];
        throw err;
    }
}

async function fileExists(filePath) {
    try {
        await access(filePath);
        return true;
    } catch {
        return false;
    }
}

async function getJsonLdFiles(dir) {
    const files = [];
    async function traverse(currentDir) {
        try {
            const dirents = await readdir(currentDir, { withFileTypes: true });
            for (const dirent of dirents) {
                const fullPath = join(currentDir, dirent.name);
                if (dirent.isDirectory()) {
                    await traverse(fullPath);
                } else if (dirent.isFile() && dirent.name.endsWith('.jsonld')) {
                    files.push(fullPath);
                }
            }
        } catch (error) {
            if (error.code === 'ENOENT') {
                console.warn(`[getJsonLdFiles] Directory not found: ${currentDir}. Skipping.`);
            } else {
                throw error;
            }
        }
    }
    await traverse(dir);
    return files;
}


export function parseOntologyMetadata(content) {
    const data = jsoncParse(content);
    const context = data['@context'] || {};
    const graph = data['@graph'] || [];

    let ontologyInfo = graph.find(node => node['@type'] === 'owl:Ontology');
    
    // If not found in the graph, check if the root object is the ontology
    if (!ontologyInfo && data['@type'] === 'owl:Ontology') {
        ontologyInfo = data;
    }

    const title = getI18nData(ontologyInfo?.['dcterms:title'], 'No title found');
    const description = getI18nData(ontologyInfo?.['dcterms:description'], 'No description found.');

    const properties = graph
        .filter(p => p['@type'] && (p['@type'].includes('owl:ObjectProperty') || p['@type'].includes('owl:DatatypeProperty')))
        .map(p => {
            const label = getI18nData(p['rdfs:label'], p['@id']);

            const annotations = {};
            const annotationKeys = ['dppk:governedBy', 'owl:equivalentProperty', 'rdfs:subPropertyOf'];
            for (const key of annotationKeys) {
                if (p[key]) {
                    annotations[key] = p[key];
                }
            }
            
            // Collect all domains from rdfs:domain and schema:domainIncludes
            const domains = [];
            const domainSources = ['rdfs:domain', 'schema:domainIncludes'];
            for (const source of domainSources) {
                if (p[source]) {
                    if (Array.isArray(p[source])) {
                        domains.push(...p[source].map(d => d['@id']));
                    } else if (p[source]['@id']) {
                        domains.push(p[source]['@id']);
                    }
                }
            }

            return {
                id: p['@id'],
                label: label,
                comment: getI18nData(p['rdfs:comment'], ''),
                domains: [...new Set(domains)], // Ensure uniqueness
                range: p['rdfs:range'] ? (p['rdfs:range']['@id'] || p['rdfs:range']) : '',
                annotations: annotations
            };
        });

    const classes = graph
        .filter(node => {
            const t = node['@type'];
            if (!t) return false;
            const types = Array.isArray(t) ? t : [t];
            if (types.some(type => PROPERTY_TYPES.has(type))) return false;
            return types.some(type =>
                type === 'rdfs:Class' ||
                type === 'owl:NamedIndividual' ||
                (isDppkCurie(type) && type !== 'dppk:governedBy')
            );
        })
        .map(node => {
            const classId = node['@id'];
            
            const classAttributes = {};
            const allowedKeys = ['rdfs:subClassOf', 'owl:equivalentClass', 'owl:oneOf'];
            
            if (node['@type'] && node['@type'] !== 'rdfs:Class') {
                classAttributes['type'] = node['@type'];
            }

            for (const key of allowedKeys) {
                if (node[key]) {
                    classAttributes[key] = node[key];
                }
            }
            
            // Find properties that have this class as a range
            const propertiesWithThisRange = graph.filter(p => p['rdfs:range'] && p['rdfs:range']['@id'] === classId);
            for (const p of propertiesWithThisRange) {
                if (p['dppk:governedBy']) {
                    if (!classAttributes['dppk:governedBy']) {
                        classAttributes['dppk:governedBy'] = [];
                    }
                    classAttributes['dppk:governedBy'].push(p['dppk:governedBy']);
                }
            }

            return {
                id: classId,
                label: getI18nData(node['rdfs:label'], classId),
                comment: getI18nData(node['rdfs:comment'], ''),
                type: node['@type'],
                // Find properties whose domain includes this class OR properties with NO domain (assumed to belong to the module/class)
                properties: properties.filter(p => {
                    if (p.domains.length === 0) return true;
                    return p.domains.includes(classId);
                }),
                attributes: classAttributes
            };
        });

    return { title, description, classes, properties, context };
}

async function getOntologyMetadata(filePath) {
    const content = await readFile(filePath, 'utf-8');
    return parseOntologyMetadata(content);
}

export function parseContextMetadata(content, termDictionary, prefixMap = {}) {
    const data = JSON.parse(content);
    const contextValue = data['@context'];

    let imports = [];
    let fullContextMap = { ...prefixMap };

    // Pass 1: Collect imports and build a full map for resolution (flattened view)
    function collectTerms(ctx) {
        if (Array.isArray(ctx)) {
            for (const item of ctx) {
                collectTerms(item);
            }
        } else if (typeof ctx === 'object' && ctx !== null) {
            for (const [key, value] of Object.entries(ctx)) {
                if (key === '@import') continue;
                
                if (typeof value === 'string') {
                     fullContextMap[key] = value;
                } else if (typeof value === 'object' && value !== null) {
                     if (value['@id']) {
                         fullContextMap[key] = value['@id'];
                     }
                     if (value['@context']) {
                         collectTerms(value['@context']);
                     }
                }
            }
        } else if (typeof ctx === 'string') {
            imports.push(ctx);
        }
    }
    
    collectTerms(contextValue);

    // Pass 2: Build the tree
    function buildTree(ctx, depth = 0) {
        let terms = [];
        if (Array.isArray(ctx)) {
            for (const item of ctx) {
                if (typeof item === 'object') {
                    terms.push(...buildTree(item, depth));
                }
            }
        } else if (typeof ctx === 'object' && ctx !== null) {
            for (const [key, value] of Object.entries(ctx)) {
                if (key === '@import') continue;
                
                let isPrefix = false;
                let uri = null;
                let nestedContext = null;

                if (typeof value === 'string') {
                    if (value.endsWith('/') || value.endsWith('#')) isPrefix = true;
                    uri = value;
                } else if (typeof value === 'object' && value !== null) {
                    if (value['@id']) {
                        uri = value['@id'];
                        if (uri.endsWith('/') || uri.endsWith('#')) isPrefix = true;
                    }
                    nestedContext = value['@context'];
                }

                if (isPrefix) continue;
                if (!uri && !nestedContext) continue;

                const isKeywordAlias = typeof uri === 'string' && uri.startsWith('@');

                let termData = {
                    term: key,
                    uri: uri && !isKeywordAlias ? expandCurie(uri, fullContextMap) : uri,
                    children: []
                };

                if (isKeywordAlias) {
                    termData.description = { text: `JSON-LD keyword alias for ${uri}` };
                } else if (termData.uri) {
                    const definition = termDictionary[termData.uri] || {};
                    termData.description = definition.description || '';
                    termData.module = definition.module || '';
                    termData.fileName = definition.fileName || '';
                    termData.type = definition.type;
                    termData.domain = definition.domain;
                }

                if (nestedContext) {
                    termData.children = buildTree(nestedContext, depth + 1);
                }

                terms.push(termData);
            }
        }
        return terms;
    }

    const localTerms = buildTree(contextValue);
    
    return { imports, localTerms };
}

async function getContextMetadata(filePath, termDictionary, prefixMap) {
    const content = await readFile(filePath, 'utf-8');
    return parseContextMetadata(content, termDictionary, prefixMap);
}

export function generateMermaidDiagram(c, allMetadata, currentHtmlPath, ontologyDir) {
    const className = getFragment(c.id);
    let diagram = `classDiagram\n  class ${className}\n`;
    const linkedClasses = new Set();

    if (c.attributes['rdfs:subClassOf']) {
        const subClassOf = Array.isArray(c.attributes['rdfs:subClassOf']) ? c.attributes['rdfs:subClassOf'] : [c.attributes['rdfs:subClassOf']];
        subClassOf.forEach(sc => {
            const superClassName = getFragment(sc['@id']);
            diagram += `  ${superClassName} <|-- ${className}\n`;
            linkedClasses.add(sc['@id']);
        });
    }

    c.properties.forEach(p => {
        const propName = getFragment(p.id);
        diagram += `  ${className} : +${propName}\n`;
        if (p.range && (isDppkCurie(p.range) || (typeof p.range === 'string' && p.range.includes('#')))) {
            const rangeName = getFragment(p.range);
            diagram += `  ${className} --|> ${rangeName} : ${propName}\n`;
            if (p.range !== c.id) {
                linkedClasses.add(p.range);
            }
        }
    });
    
    // Add interactions
    if (allMetadata && currentHtmlPath && ontologyDir) {
        linkedClasses.forEach(classId => {
            const url = resolveClassUrl(classId, allMetadata, currentHtmlPath, ontologyDir);
            if (url) {
                const fragment = getFragment(classId);
                diagram += `  click ${fragment} href "${url}" "${classId}"\n`;
                diagram += `  style ${fragment} stroke:#2962ff,color:#2962ff\n`;
            }
        });
    }

    return diagram;
}

const resolvePName = (pname, context) => {
    if (!pname.includes(':')) return pname;
    const [prefix, localPart] = pname.split(':');
    const base = context[prefix];
    if (base) {
        return `${base}${localPart}`;
    }
    return pname; // Return as is if prefix not in context
};

function resolveClassUrl(classId, allMetadata, currentHtmlPath, ontologyDir) {
    const definingModuleMeta = allMetadata.find(m => m.classes.some(c => c.id === classId));
    if (definingModuleMeta && currentHtmlPath && ontologyDir) {
        const fragment = getFragment(classId);
        const targetModuleDirName = basename(definingModuleMeta.name, '.jsonld');
        const targetPath = join(ontologyDir, definingModuleMeta.module, targetModuleDirName, `${fragment}.html`);
        return relative(dirname(currentHtmlPath), targetPath).replace(/\\/g, '/');
    }
    return null;
}

const processValue = (val, context, currentHtmlPath, ontologyDir, allMetadata) => {
    if (val == null) return '';
    if (Array.isArray(val)) {
        if (val.length > 0 && val[0]['@language']) {
            return renderI18nSpan(getI18nData(val));
        }
        return val.map(v => processValue(v, context, currentHtmlPath, ontologyDir, allMetadata)).join(', ');
    }
    if (typeof val === 'object' && val !== null) {
        // If it has an @id, it's a link to another entity.
        if (val['@id']) {
            const id = val['@id'];
            if (id.startsWith('http')) {
                return `<a href="${id}">${id}</a>`;
            }

            // Try to resolve the link to a generated class page
            const relativeLink = resolveClassUrl(id, allMetadata, currentHtmlPath, ontologyDir);
            if (relativeLink) {
                return `<a href="${relativeLink}">${id}</a>`;
            }

            // Fallback for other types of links
            if (id.includes(':')) {
                const href = resolvePName(id, context);
                return `<a href="${href}">${id}</a>`;
            }
            return `<a href="${getFragment(id)}.html">${id}</a>`; // Fallback for same-module links
        }
        // If it has a @value, it's a language-tagged string literal.
        if (val['@value']) {
            return renderI18nSpan(getI18nData(val));
        }
        // If it's some other kind of object, stringify it.
        return JSON.stringify(val);
    }
    // It's a primitive (string, number, etc.)
    return val;
};


function generateIndividualClassPageHtml(c, fileMetadata, allMetadata, currentHtmlPath, ontologyDir, distDir) {
    const { title: moduleTitle, name: moduleFileName, context, module: moduleDirName } = fileMetadata;
    const extraColumns = [...new Set(c.properties.flatMap(p => Object.keys(p.annotations)))];
    const relativePathToRoot = relative(dirname(currentHtmlPath), join(distDir, '..')).replace(/\\/g, '/');
    const parentIndexLink = relative(dirname(currentHtmlPath), join(ontologyDir, moduleDirName, 'index.html')).replace(/\\/g, '/');

    const attributesHtml = Object.entries(c.attributes).map(([key, value]) => {
        if (key === 'owl:oneOf' && Array.isArray(value)) {
            const tableRows = value.map(val => {
                const id = val['@id'] || val;
                const link = processValue(val, context, currentHtmlPath, ontologyDir, allMetadata);
                let label = '';
                if (typeof id === 'string') {
                    for (const m of allMetadata) {
                        const entity = m.classes.find(e => e.id === id);
                        if (entity && entity.label) {
                            label = renderI18nSpan(entity.label);
                            break;
                        }
                    }
                }
                return `<tr><td>${link}</td><td>${label}</td></tr>`;
            }).join('');
            
            return `
                <h4>Enum Values (oneOf)</h4>
                <table>
                    <thead><tr><th>Value ID</th><th>Label</th></tr></thead>
                    <tbody>${tableRows}</tbody>
                </table>
            `;
        }

        const displayValue = processValue(value, context, currentHtmlPath, ontologyDir, allMetadata);
        return `<p><strong>${key.replace(DPPK_PREFIX_REGEX, '').replace('rdfs:', '').replace('owl:', '')}:</strong> ${displayValue}</p>`;
    }).join('');

    const mermaidDiagram = generateMermaidDiagram(c, allMetadata, currentHtmlPath, ontologyDir);

    const rawType = Array.isArray(c.type) ? c.type[0] : (c.type || 'Concept');
    const displayType = rawType.replace('rdfs:', '').replace('owl:', '').replace(DPPK_PREFIX_REGEX, '');

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${displayType}: ${c.label.text || c.label}</title>
    <link rel="stylesheet" href="${relativePathToRoot}/branding/css/keystone-style.css">
    <style>
        table { width: 100%; border-collapse: collapse; margin-top: 1em; }
        th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
        th { background-color: #f2f2f2; }
    </style>
</head>
<body>
    <div class="container">
        <header>
            <a href="${relativePathToRoot}/index.html"><img src="${relativePathToRoot}/branding/images/keystone_logo.png" alt="DPP Keystone Logo" style="height: 60px;"></a>
            <div>
                <h1><a href="${parentIndexLink}">Ontology: ${moduleDirName}</a> / <a href="index.html">${renderI18nSpan(moduleTitle)}</a></h1>
                <h2 style="margin: 0; color: var(--text-light);">${displayType}: ${renderI18nSpan(c.label)} (${c.id})</h2>
            </div>
            <div id="language-widget-wrapper" style="margin-left: auto;"></div>
        </header>
        <main>
            <div class="class-section" id="${getFragment(c.id)}">
                <h4>Visual Diagram</h4>
                <pre class="mermaid">
                    ${mermaidDiagram}
                </pre>

                <h4><span data-i18n-key="description-column">Description</span></h4>
                <p>${renderI18nSpan(c.comment)}</p>
                ${attributesHtml}

                ${c.properties.length > 0 ? `
                    <h4><span data-i18n-key="properties-header">Properties</span></h4>
                    <table>
                        <thead>
                            <tr>
                                <th><span data-i18n-key="property-column">Property</span></th>
                                <th><span data-i18n-key="description-column">Description</span></th>
                                <th>Type</th>
                                ${extraColumns.map(col => `<th>${col.replace(DPPK_PREFIX_REGEX, '').replace('owl:','').replace('rdfs:','')}</th>`).join('')}
                            </tr>
                        </thead>
                        <tbody>
                            ${c.properties.map(p => {
                                const annotationsHtml = extraColumns.map(col => {
                                    const renderedValues = processValue(p.annotations[col], context, currentHtmlPath, ontologyDir, allMetadata) || '';
                                    return `<td>${renderedValues}</td>`;
                                }).join('');

                                const targetPath = join(ontologyDir, p.definedInModule, p.definedInDirName, 'index.html');
                                const relativeLink = relative(dirname(currentHtmlPath), targetPath).replace(/\\/g, '/');
                                const link = `${relativeLink}#${getFragment(p.id)}`;
                                const propLabelHtml = `<a href="${link}">${renderI18nSpan(p.label)}</a> (${p.id})`;

                                return `
                                <tr>
                                    <td>${propLabelHtml}</td>
                                    <td>${renderI18nSpan(p.comment)}</td>
                                    <td>${p.range ? processValue({"@id": p.range}, context, currentHtmlPath, ontologyDir, allMetadata) : ''}</td>
                                    ${annotationsHtml}
                                </tr>
                            `}).join('')}
                        </tbody>
                    </table>
                ` : ''}
            </div>
        </main>
        <footer>
            <p><small>Part of the <a href="${relativePathToRoot}/index.html">DPP Keystone</a> project. | <a href="${relativePathToRoot}/impressum.html">Impressum / Legal Notice</a></small></p>
        </footer>
    </div>

    <script type="module">
        import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.esm.min.mjs';
        import { LanguageManager } from '${relativePathToRoot}/lib/language-manager.js';
        mermaid.initialize({ startOnLoad: true });

        LanguageManager.init('${relativePathToRoot}/index.i18n.json');
    </script>
</body>
</html>`;
}

export function generateIndividualContextPageHtml(fileMetadata, currentHtmlPath, ontologyDir, distDir, allMetadata) {
    const { name, imports, localTerms } = fileMetadata;
    const relativePathToRoot = relative(dirname(currentHtmlPath), join(distDir, '..')).replace(/\\/g, '/');
    const parentIndexLink = relative(dirname(currentHtmlPath), join(distDir, 'contexts', KEYSTONE_VERSION, 'index.html')).replace(/\\/g, '/');

    const importsList = imports.length > 0
        ? `<h4>Imports</h4><ul>\n${imports.map(i => `                <li><a href="${i}">${i}</a></li>`).join('\n')}\n            </ul>`
        : '';

    function renderTerms(terms, level=0) {
        if (!terms || terms.length === 0) return '';
        return `<ul>\n${terms.map(t => {
            const termName = `<strong>${t.term}</strong>`;
            const description = t.description ? ` - <em>${renderI18nSpan(t.description)}</em>` : '';
            let link = null;

            if (t.uri) {
                const isClass = Array.isArray(t.type) ? t.type.includes('rdfs:Class') : t.type === 'rdfs:Class';
                const isProperty = Array.isArray(t.type) ? t.type.some(type => type.includes('Property')) : (t.type && t.type.includes('Property'));

                if (isProperty && t.domain && t.domain['@id']) {
                    const domainClassId = t.domain['@id'];
                    const domainModuleMeta = allMetadata.find(m => m.classes.some(c => c.id === domainClassId));
                    if (domainModuleMeta) {
                        const domainModuleDirName = domainModuleMeta.dirName;
                        const targetPath = join(ontologyDir, domainModuleMeta.module, domainModuleDirName, `${getFragment(domainClassId)}.html`);
                        link = relative(dirname(currentHtmlPath), targetPath).replace(/\\/g, '/');
                    }
                } else if (isClass) {
                    const targetPath = join(ontologyDir, t.module, t.fileName.replace('.jsonld', ''), `${getFragment(t.uri)}.html`);
                    link = relative(dirname(currentHtmlPath), targetPath).replace(/\\/g, '/');
                }
            }

            let content = link ? `<a href="${link}">${termName}</a>${description}` : `${termName}${description}`;
            
            if (t.children && t.children.length > 0) {
                content += renderTerms(t.children);
            }
            
            return `<li>${content}</li>`;
        }).join('\n')}\n</ul>`;
    }

    const termsList = localTerms.length > 0
        ? `<h4>Locally Defined Terms</h4>\n${renderTerms(localTerms)}`
        : '';

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Context: ${name}</title>
    <link rel="stylesheet" href="${relativePathToRoot}/branding/css/keystone-style.css">
</head>
<body>
    <div class="container">
        <header>
            <a href="${relativePathToRoot}/index.html"><img src="${relativePathToRoot}/branding/images/keystone_logo.png" alt="DPP Keystone Logo" style="height: 60px;"></a>
            <div>
                <h1><a href="${parentIndexLink}">Contexts</a> / ${name}</h1>
            </div>
            <div id="language-widget-wrapper" style="margin-left: auto;"></div>
        </header>
        <main>
            <p><strong>Source:</strong> <a href="../${basename(name)}">${basename(name)}</a></p>
            ${importsList}
            ${termsList}
        </main>
        <footer>
            <p><small>Part of the <a href="${relativePathToRoot}/index.html">DPP Keystone</a> project. | <a href="${relativePathToRoot}/impressum.html">Impressum / Legal Notice</a></small></p>
        </footer>
    </div>
    <script type="module">
        import { LanguageManager } from '${relativePathToRoot}/lib/language-manager.js';
        LanguageManager.init('${relativePathToRoot}/index.i18n.json');
    </script>
</body>
</html>`;
}

export function generateModuleIndexHtml(fileMetadata, currentHtmlPath, distDir, allMetadata, ontologyDir) {
    const { title, description, classes, properties, name: fileName, module: moduleDirName, context } = fileMetadata;
    const relativePathToRoot = relative(dirname(currentHtmlPath), join(distDir, '..')).replace(/\\/g, '/');
    const extraColumns = [...new Set(properties.flatMap(p => Object.keys(p.annotations)))];
    
    // Link to the parent directory's index.html (e.g., from /core/Compliance/index.html to /core/index.html)
    const parentIndexLink = relative(dirname(currentHtmlPath), join(ontologyDir, moduleDirName, 'index.html')).replace(/\\/g, '/');
    
    // Link to the source file for this module (e.g., from /core/Compliance/index.html to ../Compliance.jsonld)
    const sourceFileLink = relative(dirname(currentHtmlPath), join(dirname(currentHtmlPath), '..', basename(fileName))).replace(/\\/g, '/');

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Ontology Module: ${title.text || title}</title>
    <link rel="stylesheet" href="${relativePathToRoot}/branding/css/keystone-style.css">
    <style>
        table { width: 100%; border-collapse: collapse; margin-top: 1em; }
        th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
        th { background-color: #f2f2f2; }
    </style>
</head>
<body>
    <div class="container">
        <header>
            <a href="${relativePathToRoot}/index.html"><img src="${relativePathToRoot}/branding/images/keystone_logo.png" alt="DPP Keystone Logo" style="height: 60px;"></a>
            <div>
                <h1><a href="${parentIndexLink}">Ontology: ${moduleDirName}</a></h1>
                <h2 style="margin: 0; color: var(--text-light);">${renderI18nSpan(title)}</h2>
            </div>
            <div id="language-widget-wrapper" style="margin-left: auto;"></div>
        </header>
        <main>
            <p>${renderI18nSpan(description)}</p>
            <p><strong>Source:</strong> <a href="${sourceFileLink}">${fileName}</a></p>
            <h3><span data-i18n-key="classes-and-concepts">Classes &amp; Concepts</span></h3>
            <ul>
                ${classes.map(c => `<li><a href="${getFragment(c.id)}.html">${renderI18nSpan(c.label)}</a></li>`).join('')}
            </ul>
            <h3><span data-i18n-key="properties-header">Properties</span></h3>
            <table>
                <thead>
                    <tr>
                        <th><span data-i18n-key="property-column">Property</span></th>
                        <th><span data-i18n-key="description-column">Description</span></th>
                        <th>Domain</th>
                        <th>Range</th>
                        ${extraColumns.map(col => `<th>${col.replace(DPPK_PREFIX_REGEX, '').replace('owl:','').replace('rdfs:','')}</th>`).join('')}
                    </tr>
                </thead>
                <tbody>
                    ${properties.map(p => {
                        const annotationsHtml = extraColumns.map(col => {
                            const renderedValues = processValue(p.annotations[col], context, currentHtmlPath, ontologyDir, allMetadata) || '';
                            return `<td>${renderedValues}</td>`;
                        }).join('');

                        return `
                        <tr>
                            <td id="${getFragment(p.id)}"><strong>${renderI18nSpan(p.label)}</strong> (${p.id})</td>
                            <td>${renderI18nSpan(p.comment)}</td>
                            <td>${p.domains ? p.domains.map(d => processValue({"@id": d}, context, currentHtmlPath, ontologyDir, allMetadata)).join(', ') : ''}</td>
                            <td>${p.range ? processValue({"@id": p.range}, context, currentHtmlPath, ontologyDir, allMetadata) : ''}</td>
                            ${annotationsHtml}
                        </tr>
                    `}).join('')}
                </tbody>
            </table>
        </main>
        <footer>
            <p><small>Part of the <a href="${relativePathToRoot}/index.html">DPP Keystone</a> project. | <a href="${relativePathToRoot}/impressum.html">Impressum / Legal Notice</a></small></p>
        </footer>
    </div>
    <script type="module">
        import { LanguageManager } from '${relativePathToRoot}/lib/language-manager.js';
        LanguageManager.init('${relativePathToRoot}/index.i18n.json');
    </script>
</body>
</html>`;
}

export function generateOntologyHtml(directoryName, files, distDir, currentHtmlPath) {
    // This function is now effectively a directory index generator.
    // It will be replaced by more specific index generators.
    const fileLinks = files.map(file => {
        const moduleName = file.dirName || file.name.replace('.jsonld', '');
        return `<li><a href="./${moduleName}/index.html">${renderI18nSpan(file.title)}</a></li>`;
    }).join('');

    const relativePathToRoot = relative(dirname(currentHtmlPath), join(distDir, '..')).replace(/\\/g, '/');

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Ontology Explorer: ${directoryName}</title>
    <link rel="stylesheet" href="${relativePathToRoot}/branding/css/keystone-style.css">
</head>
<body>
    <div class="container">
        <header>
            <a href="${relativePathToRoot}/index.html"><img src="${relativePathToRoot}/branding/images/keystone_logo.png" alt="DPP Keystone Logo" style="height: 60px;"></a>
            <div>
                <h1>Ontology Explorer</h1>
                <h2 style="margin: 0; color: var(--text-light);">${directoryName}</h2>
            </div>
            <div id="language-widget-wrapper" style="margin-left: auto;"></div>
        </header>
        <main>
            <ul>${fileLinks}</ul>
        </main>
        <footer>
            <p><small>Part of the <a href="${relativePathToRoot}/index.html">DPP Keystone</a> project. | <a href="${relativePathToRoot}/impressum.html">Impressum / Legal Notice</a></small></p>
        </footer>
    </div>
    <script type="module">
        import { LanguageManager } from '${relativePathToRoot}/lib/language-manager.js';
        LanguageManager.init('${relativePathToRoot}/index.i18n.json');
    </script>
</body>
</html>`;
}

export function generateContextHtml(directoryName, files, distDir, currentHtmlPath) {
    const listItems = files.map(file => {
        const contextFileName = file.dirName || basename(file.name, '.jsonld');
        const link = `./${contextFileName}/index.html`;
        
        return `
        <li>
            <h3><a href="${link}">${file.name}</a></h3>
        </li>
    `}).join('\n');

    const relativePathToRoot = relative(dirname(currentHtmlPath), join(distDir, '..')).replace(/\\/g, '/');

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Context Explorer: ${directoryName}</title>
    <link rel="stylesheet" href="${relativePathToRoot}/branding/css/keystone-style.css">
</head>
<body>
    <div class="container">
        <header>
            <img src="${relativePathToRoot}/branding/images/keystone_logo.png" alt="DPP Keystone Logo" style="height: 60px;">
            <div>
                <h1>Context Explorer</h1>
                <h2 style="margin: 0; color: var(--text-light);">${directoryName}</h2>
            </div>
            <div id="language-widget-wrapper" style="margin-left: auto;"></div>
        </header>
        <main>
            <ul>
                ${listItems}
            </ul>
        </main>
        <footer>
            <p><small>Part of the <a href="${relativePathToRoot}/index.html">DPP Keystone</a> project. | <a href="${relativePathToRoot}/impressum.html">Impressum / Legal Notice</a></small></p>
        </footer>
    </div>
    <script type="module">
        import { LanguageManager } from '${relativePathToRoot}/lib/language-manager.js';
        LanguageManager.init('${relativePathToRoot}/index.i18n.json');
    </script>
</body>
</html>`;
}

function generateTopLevelContextIndexHtml(directoryName, files, distDir, currentHtmlPath) {
    const listItems = files.map(file => {
        const link = `./${file.name}`; // Direct link to the file
        
        return `
        <li>
            <h3><a href="${link}">${file.name}</a></h3>
        </li>
    `}).join('\n');

    const relativePathToRoot = relative(dirname(currentHtmlPath), join(distDir, '..')).replace(/\\/g, '/');

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Context Explorer: ${directoryName}</title>
    <link rel="stylesheet" href="${relativePathToRoot}/branding/css/keystone-style.css">
</head>
<body>
    <div class="container">
        <header>
            <a href="${relativePathToRoot}/index.html"><img src="${relativePathToRoot}/branding/images/keystone_logo.png" alt="DPP Keystone Logo" style="height: 60px;"></a>
            <div>
                <h1>Context Explorer</h1>
                <h2 style="margin: 0; color: var(--text-light);">${directoryName}</h2>
            </div>
            <div id="language-widget-wrapper" style="margin-left: auto;"></div>
        </header>
        <main>
            <p>These context files point to the latest version of the DPP Keystone contexts.</p>
            <ul>
                ${listItems}
            </ul>
        </main>
        <footer>
            <p><small>Part of the <a href="${relativePathToRoot}/index.html">DPP Keystone</a> project. | <a href="${relativePathToRoot}/impressum.html">Impressum / Legal Notice</a></small></p>
        </footer>
    </div>
    <script type="module">
        import { LanguageManager } from '${relativePathToRoot}/lib/language-manager.js';
        LanguageManager.init('${relativePathToRoot}/index.i18n.json');
    </script>
</body>
</html>`;
}

const expandCurie = (curie, context) => {
    if (typeof curie !== 'string' || !curie.includes(':')) return curie;
    const [prefix, localPart] = curie.split(':');
    const base = context[prefix];
    if (base) {
        return `${base}${localPart}`;
    }
    return curie;
};

export async function buildTermDictionary(sourceOntologyDir = join(process.cwd(), 'src', 'ontology', KEYSTONE_VERSION)) {
    const termMap = {};
    const sourceOntologyDirs = ['core', 'sectors'];

    for (const dirSuffix of sourceOntologyDirs) {
        const fullPath = join(sourceOntologyDir, dirSuffix);
        try {
            const files = await getJsonLdFiles(fullPath);

            for (const file of files) {
                const content = await readFile(file, 'utf-8');
                const data = jsoncParse(content);
                const context = data['@context'] || {};
                const graph = data['@graph'] || [];
                
                for (const node of graph) {
                    if (node['@id'] && node['rdfs:comment']) {
                        const expandedId = expandCurie(node['@id'], context);
                        termMap[expandedId] = {
                            description: getI18nData(node['rdfs:comment'], ''),
                            module: dirSuffix,
                            fileName: relative(fullPath, file).replace(/\\/g, '/'),
                            type: node['@type'],
                            domain: node['rdfs:domain'],
                        };
                    }
                }
            }
        } catch (error) {
            if (error.code === 'ENOENT') {
                if (process.env.NODE_ENV !== 'test') {
                    console.warn(`Directory not found during dictionary build: ${fullPath}. Skipping.`);
                }
                continue;
            }
            throw error;
        }
    }
    return termMap;
}

export async function buildPrefixMap(sourceContextDir) {
    const prefixMap = {};
    const files = await getJsonLdFiles(sourceContextDir);

    for (const file of files) {
        const content = await readFile(file, 'utf-8');
        const data = jsoncParse(content);
        const contextValue = data['@context'];

        let localContext = {};
        if (Array.isArray(contextValue)) {
            for (const item of contextValue) {
                if (typeof item === 'object' && item !== null) {
                    Object.assign(localContext, item);
                }
            }
        } else if (typeof contextValue === 'object' && contextValue !== null) {
            Object.assign(localContext, contextValue);
        }
        
        for (const [key, value] of Object.entries(localContext)) {
            if (typeof value === 'string' && (value.endsWith('/') || value.endsWith('#'))) {
                if (!prefixMap[key]) {
                    prefixMap[key] = value;
                }
            }
        }
    }
    return prefixMap;
}


export async function generateSpecDocs({
    srcDir = join(process.cwd(), 'src'),
    distDir = join(process.cwd(), 'dist', 'spec')
} = {}) {
    const ontologyDir = join(distDir, 'ontology', KEYSTONE_VERSION);
    const contextDir = join(distDir, 'contexts', KEYSTONE_VERSION);
    const sourceOntologyDir = join(srcDir, 'ontology', KEYSTONE_VERSION);
    const sourceContextDir = join(srcDir, 'contexts', KEYSTONE_VERSION);
    
    const ontologyDirsToProcess = ['core', 'sectors'];
    const contextDirsToProcess = ['.']; // The root of the contexts/v1 dir

    // 1. Build a dictionary of all term URIs and their descriptions from the ontology source.
    const termDictionary = await buildTermDictionary(sourceOntologyDir);

    // 1.5 Build a map of all context prefixes
    const prefixMap = await buildPrefixMap(sourceContextDir);

    const allMetadata = [];

    // Phase 1: Parse all ontology metadata
    for (const dirSuffix of ontologyDirsToProcess) {
        const fullPath = join(ontologyDir, dirSuffix);
        const files = await getJsonLdFiles(fullPath);
        if (files.length === 0) continue;

        await Promise.all(files.map(async (file) => {
            const { title, description, classes, properties, context } = await getOntologyMetadata(file);
            const relativePath = relative(fullPath, file).replace(/\\/g, '/');
            const dirName = relativePath.replace('.jsonld', '');
            
            // Tag properties with their source location for cross-linking
            properties.forEach(p => {
                p.definedInModule = dirSuffix;
                p.definedInDirName = dirName;
                p.definedInFile = relativePath;
            });

            const metadata = {
                name: relativePath,
                dirName: dirName,
                module: dirSuffix,
                title,
                description,
                classes,
                properties,
                context
            };
            allMetadata.push(metadata);
        }));
    }

    // Phase 2: Cross-link properties to their domain classes across modules
    for (const metadata of allMetadata) {
        for (const property of metadata.properties) {
            if (property.domains.length > 0) {
                for (const domainClassId of property.domains) {
                    // Find the class definition in our metadata (could be in any module)
                    for (const targetModule of allMetadata) {
                        const targetClass = targetModule.classes.find(c => c.id === domainClassId);
                        if (targetClass) {
                            // Found the class! Check if it already lists this property
                            const alreadyExists = targetClass.properties.some(p => p.id === property.id);
                            if (!alreadyExists) {
                                targetClass.properties.push(property);
                            }
                            // We don't break here because a property can belong to classes in different modules
                        }
                    }
                }
            }
        }
    }

    // Build unified TermRegistry once for Module Overviews (Step 2.2), Context Descriptions (Step 2.1),
    // and Canonical Term Pages (Step 1)
    const termsRootDir = join(distDir, KEYSTONE_VERSION, 'terms');
    const termRegistry = await buildTermRegistry({
        ontologyDir,
        contextDir,
        version: KEYSTONE_VERSION
    });

    // Phase 3: Generate HTML documentation
    // Group metadata by module/directory for index generation
    const metadataByDir = {};
    for (const m of allMetadata) {
        if (!metadataByDir[m.module]) metadataByDir[m.module] = [];
        metadataByDir[m.module].push(m);
    }

    for (const [dirSuffix, fileMetadataList] of Object.entries(metadataByDir)) {
        const fullPath = join(ontologyDir, dirSuffix);

        // Create upgraded Schema.org-style directory index (e.g., /core/index.html, /sectors/index.html) (Step 3.1)
        const directoryIndexPath = join(fullPath, 'index.html');
        const dirModuleRecords = Array.from(termRegistry.modules.values())
            .filter((m) => m.module === dirSuffix);
        const directoryIndexHtml = renderOntologyDirectoryIndexPage({
            moduleType: dirSuffix,
            modules: dirModuleRecords,
            currentHtmlPath: directoryIndexPath,
            distDir,
            version: KEYSTONE_VERSION
        });
        await writeFile(directoryIndexPath, directoryIndexHtml);
        
        // Loop through each file (module) and generate its own pages
        for (const metadata of fileMetadataList) {
            const moduleDir = join(fullPath, metadata.dirName);
            await mkdir(moduleDir, { recursive: true }); // Ensure dir exists

            // Generate upgraded Schema.org-style Module / Sector Overview page (Step 2.2)
            const moduleIndexHtmlPath = join(moduleDir, 'index.html');
            const moduleKey = `${dirSuffix}/${metadata.name}`;
            const moduleRecord = termRegistry.modules.get(moduleKey);
            const moduleIndexHtml = moduleRecord
                ? renderModuleOverviewPage({
                    moduleRecord,
                    currentHtmlPath: moduleIndexHtmlPath,
                    termsRootDir,
                    ontologyDir,
                    distDir,
                    registry: termRegistry
                })
                : generateModuleIndexHtml(metadata, moduleIndexHtmlPath, distDir, allMetadata, ontologyDir);
            await writeFile(moduleIndexHtmlPath, moduleIndexHtml);

            // Generate legacy individual pages for each class (kept intact until Step 3.3 retirement)
            for (const c of metadata.classes) {
                const classFileName = `${getFragment(c.id)}.html`;
                const currentHtmlPath = join(moduleDir, classFileName);
                const classPageHtml = generateIndividualClassPageHtml(c, metadata, allMetadata, currentHtmlPath, ontologyDir, distDir);
                await writeFile(currentHtmlPath, classPageHtml);
            }
        }
    }

    // 3. Generate upgraded Schema.org-style Global Vocabulary Index (Step 2.3 + Step 3.1 master ontology link)
    const globalIndexPath = join(ontologyDir, 'index.html');
    const hasMasterOntology = await fileExists(join(ontologyDir, 'dpp-ontology.jsonld'));
    const globalIndexContent = renderGlobalVocabularyIndexPage({
        currentHtmlPath: globalIndexPath,
        termsRootDir,
        ontologyDir,
        distDir,
        registry: termRegistry,
        hasMasterOntology
    });
    await writeFile(globalIndexPath, globalIndexContent);

    // 5. Process Contexts for HTML documentation (Step 2.1 + Step 3.1 Context Descriptions Hub)
    const topLevelContextDir = join(distDir, 'contexts');
    const latestContextFileNames = await listFilesInDir(topLevelContextDir, (n) => n.endsWith('.jsonld'));
    const latestContextFilesSet = new Set(latestContextFileNames);
    const versionedContextFilesSet = new Set();

    for (const dirSuffix of contextDirsToProcess) {
        const fullPath = join(contextDir, dirSuffix);

        const files = await getJsonLdFiles(fullPath);
        if (files.length === 0) {
            continue;
        }

        const siblingContextFiles = new Set(files.map((file) => basename(file)));
        for (const f of siblingContextFiles) {
            versionedContextFilesSet.add(f);
        }

        const fileMetadata = await Promise.all(files.map(async (file) => {
            const rawContent = await readFile(file, 'utf-8');
            const relativePath = relative(fullPath, file).replace(/\\/g, '/');
            const dirName = relativePath.replace('.jsonld', '');
            return {
                name: relativePath,
                dirName: dirName,
                rawContent
            };
        }));
        
        const outputPath = join(fullPath, 'index.html');
        const htmlContent = renderContextDirectoryIndexPage({
            files: fileMetadata,
            latestFilesSet: latestContextFilesSet,
            currentHtmlPath: outputPath,
            distDir,
            version: KEYSTONE_VERSION
        });
        await writeFile(outputPath, htmlContent);

        // Now, generate upgraded Schema.org-style Context Description pages linking to canonical term pages
        for (const metadata of fileMetadata) {
            const contextPageDir = join(fullPath, metadata.dirName);
            await mkdir(contextPageDir, { recursive: true });

            const currentHtmlPath = join(contextPageDir, 'index.html');
            const contextPageHtml = renderContextDescriptionPage({
                contextFileName: metadata.name,
                rawContent: metadata.rawContent,
                currentHtmlPath,
                termsRootDir,
                distDir,
                registry: termRegistry,
                siblingContextFiles
            });
            await writeFile(currentHtmlPath, contextPageHtml);
        }
    }

    // 6. Generate Top-Level Context Index for "latest" (non-recursive, styled Step 3.1 hub)
    if (latestContextFileNames.length > 0) {
        const fileMetadata = latestContextFileNames.map((name) => ({ name }));
        const outputPath = join(topLevelContextDir, 'index.html');
        const htmlContent = renderLatestContextsIndexPage({
            files: fileMetadata,
            versionedFilesSet: versionedContextFilesSet,
            currentHtmlPath: outputPath,
            distDir,
            version: KEYSTONE_VERSION
        });
        await writeFile(outputPath, htmlContent);
        console.log(`Generated latest contexts index at: ${outputPath}`);
    }

    // 6b. Generate Validation Rules Hub (dist/spec/validation/{{VERSION}}/index.html) (Step 3.1)
    const validationVersionDir = join(distDir, 'validation', KEYSTONE_VERSION);
    const jsonSchemaDir = join(validationVersionDir, 'json-schema');
    const shaclDir = join(validationVersionDir, 'shacl');
    const [dppSchemas, sectorSchemas, sharedSchemas, coreShacl, sectorShacl] = await Promise.all([
        listFilesInDir(jsonSchemaDir, (n) => n.endsWith('.json')),
        listFilesInDir(join(jsonSchemaDir, 'sector'), (n) => n.endsWith('.json')),
        listFilesInDir(join(jsonSchemaDir, 'shared'), (n) => n.endsWith('.json')),
        listFilesInDir(join(shaclDir, 'core'), (n) => n.endsWith('.jsonld')),
        listFilesInDir(join(shaclDir, 'sectors'), (n) => n.endsWith('.jsonld'))
    ]);
    if (dppSchemas.length + sectorSchemas.length + sharedSchemas.length + coreShacl.length + sectorShacl.length > 0) {
        const deprecatedSchemas = new Set();
        const schemaEntries = [
            ...dppSchemas.map((f) => ({ key: f, filePath: join(jsonSchemaDir, f) })),
            ...sharedSchemas.map((f) => ({ key: `shared/${f}`, filePath: join(jsonSchemaDir, 'shared', f) })),
            ...sectorSchemas.map((f) => ({ key: `sector/${f}`, filePath: join(jsonSchemaDir, 'sector', f) }))
        ];
        await Promise.all(schemaEntries.map(async ({ key, filePath }) => {
            try {
                const parsed = JSON.parse(await readFile(filePath, 'utf-8'));
                if (parsed?.deprecated === true) {
                    deprecatedSchemas.add(key);
                }
            } catch {
                // Ignore malformed or unreadable JSON files when checking deprecated metadata
            }
        }));

        const valHubPath = join(validationVersionDir, 'index.html');
        const valHubHtml = renderValidationHubPage({
            dppSchemas,
            sectorSchemas,
            sharedSchemas,
            deprecatedSchemas,
            coreShacl,
            sectorShacl,
            currentHtmlPath: valHubPath,
            distDir,
            version: KEYSTONE_VERSION
        });
        await writeFile(valHubPath, valHubHtml);
    }

    // 6c. Generate Reference Examples Hub (dist/spec/examples/index.html) (Step 3.1)
    const examplesDir = join(distDir, 'examples');
    const [exampleFiles, epcisFiles, htmlPreviewFiles] = await Promise.all([
        listFilesInDir(examplesDir, (n) => n.endsWith('.json') || n.endsWith('.jsonld')),
        listFilesInDir(join(examplesDir, 'epcis'), (n) => n.endsWith('.json') || n.endsWith('.jsonld')),
        listFilesInDir(join(examplesDir, 'html'), (n) => n.endsWith('.html'))
    ]);
    if (exampleFiles.length + epcisFiles.length > 0) {
        const examplesHubPath = join(examplesDir, 'index.html');
        const examplesHubHtml = renderExamplesHubPage({
            exampleFiles,
            htmlPreviewSet: new Set(htmlPreviewFiles),
            epcisFiles,
            currentHtmlPath: examplesHubPath,
            distDir
        });
        await writeFile(examplesHubPath, examplesHubHtml);
    }

    // 7. Generate Canonical Schema.org-Style Term Pages (100% coverage across all kinds & namespaces)
    await generateCanonicalTermPages({
        ontologyDir,
        contextDir,
        termsRootDir,
        distDir,
        version: KEYSTONE_VERSION,
        registry: termRegistry,
        filter: () => true
    });
}

/**
 * Generates canonical Schema.org-style HTML documentation pages under `termsRootDir`
 * for all ontology terms matching `filter`, honoring the staged-rollout `emittedTermIds`
 * gate (Contract 5).
 *
 * @param {object} options
 * @param {string} options.ontologyDir
 * @param {string} [options.contextDir]
 * @param {string} options.termsRootDir
 * @param {string} options.distDir
 * @param {string} [options.version=KEYSTONE_VERSION]
 * @param {object} [options.registry] - Optional pre-built TermRegistry to avoid rebuilding
 * @param {(term: any) => boolean} [options.filter]
 * @returns {Promise<{ registry: any, emittedTermIds: Set<string>, generatedFiles: string[] }>}
 */
export async function generateCanonicalTermPages({
    ontologyDir,
    contextDir = null,
    termsRootDir,
    distDir,
    version = KEYSTONE_VERSION,
    registry: prebuiltRegistry = null,
    filter = () => true
}) {
    const registry = prebuiltRegistry || await buildTermRegistry({ ontologyDir, contextDir, version });
    const termsToEmit = registry.allTerms.filter(filter);
    const emittedTermIds = new Set(termsToEmit.map((t) => t.curie));
    const generatedFiles = [];

    for (const term of termsToEmit) {
        const currentHtmlPath = join(termsRootDir, term.relativeOutputPath);
        const renderCtx = {
            context: term.context,
            currentHtmlPath,
            termsRootDir,
            ontologyDir,
            distDir,
            registry,
            emittedTermIds
        };

        let rendered = null;
        if (isPropertyKind(term.kind)) {
            rendered = renderPropertyPage(term, renderCtx);
        } else if (isClassKind(term.kind)) {
            rendered = renderClassPage(term, renderCtx);
        } else {
            rendered = renderIndividualPage(term, renderCtx);
        }

        if (rendered) {
            const fullHtml = renderTermPageShell({
                term,
                bodyHtml: rendered.bodyHtml,
                currentHtmlPath,
                distDir,
                includeMermaid: Boolean(rendered.includeMermaid)
            });
            await mkdir(dirname(currentHtmlPath), { recursive: true });
            await writeFile(currentHtmlPath, fullHtml, 'utf-8');
            generatedFiles.push(currentHtmlPath);
        }
    }

    return { registry, emittedTermIds, generatedFiles };
}

function generateGlobalOntologyIndex(allMetadata, currentHtmlPath, ontologyDir) {
    const allClasses = allMetadata.flatMap(m => m.classes.map(c => ({ ...c, module: m.module, moduleName: m.dirName })));
    const allProperties = allMetadata.flatMap(m => m.properties.map(p => ({ ...p, module: m.module, definedIn: m.name, context: m.context })));

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>DPP Keystone Ontology - Global Index</title>
    <link rel="stylesheet" href="../../branding/css/keystone-style.css">
    <style>
        table { width: 100%; border-collapse: collapse; margin-top: 1em; }
        th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
        th { background-color: #f2f2f2; }
        .index-section { margin-top: 2em; }
    </style>
</head>
<body>
    <div class="container">
        <header>
            <img src="../../branding/images/keystone_logo.png" alt="DPP Keystone Logo" style="height: 60px;">
            <div>
                <h1>DPP Keystone Ontology</h1>
                <h2 style="margin: 0; color: var(--text-light);">Global Index</h2>
            </div>
            <div id="language-widget-wrapper" style="margin-left: auto;"></div>
        </header>
        <main>
            <div class="index-section">
                <h3><span data-i18n-key="classes-and-concepts">All Classes &amp; Concepts</span></h3>
                <ul>
                    ${allClasses.map(c => `<li><a href="./${c.module}/${c.moduleName}/${getFragment(c.id)}.html">${c.id}</a> (${renderI18nSpan(c.label)})</li>`).join('')}
                </ul>
            </div>
            <div class="index-section">
                <h3><span data-i18n-key="properties-header">All Properties</span></h3>
                <table>
                    <thead>
                        <tr>
                            <th><span data-i18n-key="property-column">Property</span></th>
                            <th><span data-i18n-key="description-column">Description</span></th>
                            <th>Domain</th>
                            <th>Range</th>
                            <th>Defined In</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${allProperties.map(p => `
                            <tr>
                                <td>${renderI18nSpan(p.label)} (${p.id})</td>
                                <td>${renderI18nSpan(p.comment) || ''}</td>
                                <td>${p.domains ? p.domains.map(d => processValue({"@id": d}, p.context, currentHtmlPath, ontologyDir, allMetadata)).join(', ') : ''}</td>
                                <td>${p.range ? processValue({"@id": p.range}, p.context, currentHtmlPath, ontologyDir, allMetadata) : ''}</td>
                                <td>${p.definedIn}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        </main>
        <footer>
            <p><small>Part of the <a href="/">DPP Keystone</a> project.</small></p>
        </footer>
    </div>
    <script type="module">
        import { LanguageManager } from '../../lib/language-manager.js';
        LanguageManager.init('../../index.i18n.json');
    </script>
</body>
</html>`;
}

