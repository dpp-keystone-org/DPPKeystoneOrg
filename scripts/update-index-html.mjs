/**
 * @file update-index-html.mjs
 * @description Builds the production `dist/index.html` and `dist/util/index.html` pages.
 * 
 * USE CASE: This script is run automatically by `build-and-clean.mjs`. It reads the root `index.html`
 * template, expands `{{VERSION}}` placeholders, rewrites the `language-manager.js` import path for `dist/`,
 * injects baseline English translations from `index.i18n.json` into the DOM, writes `dist/index.html`,
 * and generates the `dist/util/index.html` directory listing for public JavaScript utilities.
 */
import { promises as fs } from 'fs';
import path from 'path';
import { KEYSTONE_VERSION } from '../src/lib/keystone-version.js';
import * as cheerio from 'cheerio';

const PROJECT_ROOT = process.cwd();
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');
const TEMPLATE_PATH = path.join(PROJECT_ROOT, 'index.html'); // Source template
const OUTPUT_PATH = path.join(DIST_DIR, 'index.html');      // Destination
const SRC_DIR = path.join(PROJECT_ROOT, 'src');

/**
 * Generates an HTML list of links for files in a given directory.
 * @param {string} dirPath The path to the directory.
 * @param {string} baseHref The base href for the links.
 * @returns {Promise<string>} A promise that resolves to the HTML string.
 */
export async function generateFileList(dirPath, baseHref, options = {}, rootPath = dirPath) {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  const listItems = [];

  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory() && options.recursive) {
      // If recursive, call self and add the results to the list
      const subList = await generateFileList(fullPath, baseHref, options, rootPath);
      if (options.hierarchical && subList.trim() !== '') {
        const dirName = entry.name.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
        listItems.push(`                            <li>${dirName}\n                                <ul>\n${subList}\n                                </ul>\n                            </li>`);
      } else if (subList.trim() !== '') {
        listItems.push(subList);
      }
    } else if (entry.isFile()) {
      let filteredOut = false;
      if (options.isUtil) {
        if (!entry.name.endsWith('.js') || entry.name.endsWith('.test.js')) {
          filteredOut = true;
        }
      } else if (
        entry.name.startsWith('.') ||
        (!entry.name.endsWith('.json') && !entry.name.endsWith('.jsonld')) ||
        entry.name === 'ProductDetails.jsonld' ||
        entry.name === 'desktop.ini'
      ) {
        filteredOut = true;
      }

      if (!filteredOut) {
        const fileName = path.basename(entry.name, path.extname(entry.name));
        const relativePath = path.relative(rootPath, fullPath).replace(/\\/g, '/');

        let linkText;
        if (options.isUtil) {
          linkText = relativePath;
        } else {
          linkText = fileName
            .replace(/-/g, ' ')
            .replace(/\.context$/, ' Context')
            .replace(/\b\w/g, l => l.toUpperCase())
            .replace(/ V\d+$/, '');
        }

        const linkHref = options.isContext
          ? `${baseHref}${fileName}/index.html`
          : `${baseHref}${relativePath}`;
        listItems.push(`                            <li><a href="${linkHref}">${linkText}</a></li>`);
      }
    }
  }
  return listItems.join('\n');
}

/**
 * Generates a dedicated index page for the utilities directory.
 * @param {string} srcUtilDir The source directory for utilities.
 * @param {string} outputHtmlPath The path to write the generated HTML file.
 */
async function generateUtilIndex(srcUtilDir, outputHtmlPath) {
    console.log(`Generating utility index at ${outputHtmlPath}...`);
    const fileListHtml = await generateFileList(srcUtilDir, '', { recursive: true, isUtil: true });
    
    // We assume the util index is at dist/util/index.html, so relative path to css is ../branding/css/...
    const content = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>DPP Utilities</title>
    <link rel="stylesheet" href="../branding/css/keystone-style.css">
    <style>
        .container { max-width: 800px; margin: 0 auto; padding: 20px; }
        ul { list-style-type: none; padding: 0; }
        li { margin: 10px 0; }
        a { text-decoration: none; color: var(--keystone-blue); }
        a:hover { text-decoration: underline; }
    </style>
</head>
<body>
    <div class="container">
        <div id="dpp-header-container"></div>
        <nav style="margin-bottom: 20px;">
            <a href="../index.html" data-i18n-key="back-to-home">← Back to Main Index</a>
        </nav>
        <main class="card">
            <h1 data-i18n-key="developer-sdks">DPP Keystone Utilities</h1>
            <p data-i18n-key="spec-util-index-desc">Public-facing libraries and reference implementations.</p>
            <ul>
${fileListHtml}
            </ul>
        </main>
        <footer>
            <p><small><a href="../index.html" data-i18n-key="spec-footer-part-of">Part of the DPP Keystone project</a> | <a href="../impressum.html" data-i18n-key="spec-footer-legal-notice">Impressum / Legal Notice</a></small></p>
        </footer>
    </div>
    <script type="module">
        import { loadHeader } from '../branding/header.js';
        import { LanguageManager } from '../lib/language-manager.js';
        loadHeader('dpp-header-container', '..');
        LanguageManager.init('../index.i18n.json');
    </script>
</body>
</html>`;

    await fs.mkdir(path.dirname(outputHtmlPath), { recursive: true });
    await fs.writeFile(outputHtmlPath, content, 'utf-8');
}

export async function updateIndexHtml({
  srcDir = SRC_DIR,
  templatePath = TEMPLATE_PATH,
  outputPath = OUTPUT_PATH
} = {}) {
  console.log('Building dist/index.html and dist/util/index.html...');

  try {
    let indexContent = await fs.readFile(templatePath, 'utf-8');

    // Replace version placeholders
    indexContent = indexContent.replace(/\{\{VERSION\}\}/g, KEYSTONE_VERSION);

    // Generate the dedicated utility index page at dist/util/index.html
    const utilsPath = path.join(srcDir, 'util');
    await generateUtilIndex(utilsPath, path.join(path.dirname(outputPath), 'util', 'index.html'));

    indexContent = indexContent.replace('./src/lib/language-manager.js', './lib/language-manager.js');

    const i18nPath = path.join(PROJECT_ROOT, 'index.i18n.json');
    try {
        const translations = JSON.parse(await fs.readFile(i18nPath, 'utf-8'));
        const $ = cheerio.load(indexContent, { recognizeSelfClosing: true });
        let injected = false;
        
        $('[data-i18n-key]').each((i, el) => {
            const $el = $(el);
            const key = $el.attr('data-i18n-key');
            if (translations[key]) {
                const enTranslation = translations[key].find(t => t['@language'] === 'en');
                if (enTranslation) {
                    if (el.tagName.toLowerCase() === 'input' && $el.attr('placeholder') !== undefined) {
                        $el.attr('placeholder', enTranslation['@value']);
                    } else {
                        $el.html(enTranslation['@value']);
                    }
                    injected = true;
                }
            }
        });
        
        if (injected) {
            indexContent = $.html();
        }
    } catch (error) {
        console.warn(`Warning: Could not process translations for index.html: ${error.message}`);
    }

    // Replace any {{VERSION}} placeholders that were injected from the i18n JSON
    indexContent = indexContent.replace(/\{\{VERSION\}\}/g, KEYSTONE_VERSION);

    await fs.writeFile(outputPath, indexContent, 'utf-8');
    console.log('Successfully updated index.html.');
  } catch (error) {
    console.error('Failed to update index.html:', error);
    process.exit(1);
  }
}

// This allows the script to be executed directly, but also to be imported without executing.
if (import.meta.url.startsWith('file:') && process.argv[1] === path.resolve(process.cwd(), 'scripts', 'update-index-html.mjs')) {
    updateIndexHtml();
}