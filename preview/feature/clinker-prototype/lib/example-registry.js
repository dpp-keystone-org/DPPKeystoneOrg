/**
 * Registry of available DPP examples for use in tools like Validator.
 * Paths are relative to the 'validator' or 'wizard' page location (e.g. src/validator/index.html).
 * In dist structure: validator/index.html is sibling to examples/ folder? 
 * No, dist/validator/index.html and dist/examples/...
 * So path from validator/index.html to examples/file.json is '../examples/file.json'.
 */
export const EXAMPLES = {
    'Battery (EV)': '../spec/examples/battery-dpp-v1.json',
    'Battery (LMV)': '../spec/examples/battery-lmv-dpp-v1.json',
    'Battery (Industrial)': '../spec/examples/battery-industrial-dpp-v1.json',
    'Cement': '../spec/examples/cement-dpp-v3.json',
    'Cement Constituents (Restricted Tier 1)': '../spec/examples/cement-constituents-dpp-v3.json',
    'Construction Product': '../spec/examples/construction-product-dpp-v1.json',
    'Drill': '../spec/examples/drill-dpp-v1.json',
    'Drill (Private)': '../spec/examples/drill-dpp-v1-private.json',
    'Iron & Steel': '../spec/examples/iron-steel-dpp-v1.json',
    'Rail': '../spec/examples/rail-dpp-v1.json',
    'Textile (Sock)': '../spec/examples/sock-dpp-v2.json',
    'Tyre (C1 Passenger)': '../spec/examples/tyre-dpp-v1.json',
    'Tyre (C3 Commercial)': '../spec/examples/tyre-c3-dpp-v1.json'
};
