/* Joins the card and its modules into one script for vm-based unit tests (no browser, no bundler). */
const fs = require('node:fs');
const path = require('node:path');
const importLine = /^import \{([^}]*)\} from '([^']+)';$/gm;
const frontend = path.join(__dirname, '../custom_components/essensplan/frontend');
// A script has no import.meta; modules get the URL they would have in Home Assistant.
const moduleUrl = name => `http://localhost/essensplan_static/${path.relative(frontend, name).split(path.sep).join('/')}`;
function cardSource(file = path.join(__dirname, '../custom_components/essensplan/frontend/essensplan-card.js')) {
  const seen = new Set();
  const inline = name => {
    const resolved = path.resolve(path.dirname(name), '');
    if (seen.has(name)) return '';
    seen.add(name);
    const text = fs.readFileSync(name, 'utf8');
    let deps = '';
    for (const [, , spec] of text.matchAll(importLine)) {
      deps += inline(path.resolve(resolved, spec.split('?')[0]));
    }
    return deps + text.replace(importLine, '').replace(/import\.meta\.url/g, JSON.stringify(moduleUrl(name))).replace(/^export (const|function|async function) /gm, '$1 ') + '\n';
  };
  return inline(file);
}
module.exports = {cardSource};
