/**
 * @file spec-table-controls.js
 * @description Zero-dependency progressive enhancement for `.spec-table` elements on
 * generated DPP Keystone specification documentation pages (Step 1.8):
 * - Hide/show toggles for auxiliary columns (on 3+ column tables, persisted in localStorage)
 * - Automatic `colspan` adjustment for `.spec-table-group-row` ancestor subheaders
 * - Drag-to-resize column headers (with double-click or Reset button to restore defaults)
 */

const STORAGE_KEY = 'dppk-spec-table-hidden-cols';
const MIN_COL_WIDTH = 60;

function loadHiddenColsStore() {
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
        return {};
    }
}

function saveHiddenColsStore(store) {
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {
        // Ignore storage errors (e.g. private browsing restrictions)
    }
}

function getColumnKey(th, index) {
    return th.getAttribute('data-col-key') || `col-${index}`;
}

/**
 * Enhances a single `.spec-table` element with column visibility toggles and drag-resize handles.
 * @param {HTMLTableElement} table
 */
function enhanceTable(table) {
    if (table.dataset.controlsInitialized === 'true') return;
    const thead = table.querySelector('thead');
    const headerRow = thead?.querySelector('tr');
    if (!headerRow) return;

    const headers = Array.from(headerRow.children).filter((el) => el.tagName === 'TH');
    if (headers.length < 2) return;

    table.dataset.controlsInitialized = 'true';

    const tableId = table.getAttribute('data-table-id') || '';
    const colgroup = table.querySelector('colgroup');
    const cols = colgroup ? Array.from(colgroup.querySelectorAll('col')) : [];
    const colKeys = headers.map((th, idx) => getColumnKey(th, idx));
    const hiddenSet = new Set();

    const getBodyRows = () => Array.from(table.querySelectorAll('tbody > tr'));

    const syncColumnVisibility = () => {
        const visibleCount = Math.max(1, headers.length - hiddenSet.size);

        headers.forEach((th, idx) => {
            const isHidden = hiddenSet.has(colKeys[idx]);
            th.classList.toggle('spec-col-hidden', isHidden);
            if (cols[idx]) {
                cols[idx].classList.toggle('spec-col-hidden', isHidden);
            }
        });

        for (const row of getBodyRows()) {
            if (row.classList.contains('spec-table-group-row')) {
                const groupTh = row.querySelector('th');
                if (groupTh) {
                    groupTh.setAttribute('colspan', String(visibleCount));
                }
                continue;
            }
            const cells = Array.from(row.children);
            cells.forEach((cell, idx) => {
                if (idx >= colKeys.length) return;
                if (cell.colSpan > 1) return;
                cell.classList.toggle('spec-col-hidden', hiddenSet.has(colKeys[idx]));
            });
        }
    };

    const persistHiddenCols = () => {
        if (!tableId) return;
        const store = loadHiddenColsStore();
        if (hiddenSet.size === 0) {
            delete store[tableId];
        } else {
            store[tableId] = Array.from(hiddenSet);
        }
        saveHiddenColsStore(store);
    };

    const resetWidths = () => {
        table.style.tableLayout = '';
        table.style.width = '';
        cols.forEach((col) => {
            col.style.width = '';
        });
        headers.forEach((th) => {
            th.style.width = '';
        });
    };

    const checkboxes = [];

    const resetAll = () => {
        resetWidths();
        hiddenSet.clear();
        checkboxes.forEach((cb) => {
            cb.checked = true;
        });
        syncColumnVisibility();
        persistHiddenCols();
    };

    // 1. Hide/show auxiliary column toolbar for tables with 3+ columns
    if (headers.length >= 3) {
        const toolbar = document.createElement('div');
        toolbar.className = 'spec-table-toolbar';

        const labelSpan = document.createElement('span');
        labelSpan.className = 'spec-table-toolbar-label';
        labelSpan.textContent = 'Columns:';
        toolbar.appendChild(labelSpan);

        // Restore saved hidden columns for this tableId
        if (tableId) {
            const saved = loadHiddenColsStore()[tableId];
            if (Array.isArray(saved)) {
                saved.forEach((key) => {
                    if (colKeys.indexOf(key) >= 1) {
                        hiddenSet.add(key);
                    }
                });
            }
        }

        // Auxiliary columns only (keep column 0 — primary identifier — always visible)
        for (let idx = 1; idx < headers.length; idx++) {
            const key = colKeys[idx];
            const toggleLabel = document.createElement('label');
            toggleLabel.className = 'spec-col-toggle';

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.checked = !hiddenSet.has(key);
            checkbox.setAttribute('data-toggle-col', String(idx));
            checkbox.setAttribute('data-col-key', key);

            checkbox.addEventListener('change', () => {
                if (checkbox.checked) {
                    hiddenSet.delete(key);
                } else {
                    hiddenSet.add(key);
                }
                syncColumnVisibility();
                persistHiddenCols();
            });

            const i18nChild = headers[idx].querySelector('[data-i18n-key]');
            const textSpan = i18nChild
                ? i18nChild.cloneNode(true)
                : Object.assign(document.createElement('span'), { textContent: headers[idx].textContent.trim() });

            toggleLabel.appendChild(checkbox);
            toggleLabel.appendChild(textSpan);
            toolbar.appendChild(toggleLabel);
            checkboxes.push(checkbox);
        }

        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'spec-table-reset-btn';
        resetBtn.textContent = 'Reset';
        resetBtn.addEventListener('click', resetAll);
        toolbar.appendChild(resetBtn);

        const wrapper = table.closest('.table-scroll-wrapper') || table;
        wrapper.parentNode?.insertBefore(toolbar, wrapper);

        if (hiddenSet.size > 0) {
            syncColumnVisibility();
        }
    }

    // 2. Drag-to-resize handles on every column header
    headers.forEach((th, idx) => {
        const resizer = document.createElement('span');
        resizer.className = 'spec-col-resizer';
        resizer.setAttribute('role', 'separator');
        resizer.setAttribute('aria-orientation', 'vertical');
        resizer.setAttribute('title', 'Drag to resize column (double-click to reset)');

        resizer.addEventListener('dblclick', (event) => {
            event.preventDefault();
            resetWidths();
        });

        resizer.addEventListener('mousedown', (startEvent) => {
            if (startEvent.button !== 0) return;
            startEvent.preventDefault();

            // Snapshot current rendered widths of all visible columns before switching to fixed layout
            const visibleWidths = headers.map((h) =>
                h.classList.contains('spec-col-hidden') ? 0 : h.getBoundingClientRect().width
            );
            const startTableWidth = table.getBoundingClientRect().width;
            const containerWidth = table.parentElement?.getBoundingClientRect().width || startTableWidth;
            const startColWidth = visibleWidths[idx] || th.getBoundingClientRect().width;
            const startX = startEvent.clientX;

            headers.forEach((h, i) => {
                if (h.classList.contains('spec-col-hidden')) return;
                const px = `${Math.round(visibleWidths[i])}px`;
                h.style.width = px;
                if (cols[i]) cols[i].style.width = px;
            });
            table.style.tableLayout = 'fixed';
            table.style.width = `${Math.round(startTableWidth)}px`;

            resizer.classList.add('is-resizing');
            const prevUserSelect = document.body.style.userSelect;
            document.body.style.userSelect = 'none';

            const onMouseMove = (moveEvent) => {
                const deltaX = moveEvent.clientX - startX;
                const newColWidth = Math.max(MIN_COL_WIDTH, Math.round(startColWidth + deltaX));
                const px = `${newColWidth}px`;
                th.style.width = px;
                if (cols[idx]) cols[idx].style.width = px;

                const newTableWidth = Math.max(
                    Math.round(containerWidth),
                    Math.round(startTableWidth + (newColWidth - startColWidth))
                );
                table.style.width = `${newTableWidth}px`;
            };

            const onMouseUp = () => {
                resizer.classList.remove('is-resizing');
                document.body.style.userSelect = prevUserSelect;
                window.removeEventListener('mousemove', onMouseMove);
                window.removeEventListener('mouseup', onMouseUp);
            };

            window.addEventListener('mousemove', onMouseMove);
            window.addEventListener('mouseup', onMouseUp);
        });

        th.appendChild(resizer);
    });
}

/**
 * Initializes interactive column hiding and drag-resizing on all `.spec-table` tables within `root`.
 * @param {ParentNode} [root=document]
 */
export function initSpecTableControls(root = document) {
    if (!root || typeof root.querySelectorAll !== 'function') return;
    const tables = root.querySelectorAll('table.spec-table');
    tables.forEach((table) => enhanceTable(table));
}
