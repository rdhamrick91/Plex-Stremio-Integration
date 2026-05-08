const { parseStringPromise } = require('xml2js');
async function parseXml(xml) { return parseStringPromise(xml, { explicitArray: false, mergeAttrs: true }); }
function arr(x) { if (!x) return []; return Array.isArray(x) ? x : [x]; }
module.exports = { parseXml, arr };
