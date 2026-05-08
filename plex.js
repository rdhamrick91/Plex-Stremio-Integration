const axios = require('axios');
const { parseXml, arr } = require('../utils/xml');

const PLEX_HEADERS = {
  'X-Plex-Product': 'Plex Private Flimra Addon',
  'X-Plex-Version': '1.0.0',
  'X-Plex-Client-Identifier': process.env.PLEX_CLIENT_ID || 'plex-private-flimra-addon',
  'X-Plex-Platform': 'Replit',
  'X-Plex-Device': 'Web',
  'X-Plex-Device-Name': 'Plex Private Flimra Addon'
};

async function createPin() {
  const { data } = await axios.post('https://plex.tv/api/v2/pins?strong=true', null, { headers: { ...PLEX_HEADERS, Accept: 'application/json' }});
  return data;
}
function authUrl(pin, forwardUrl) {
  const p = new URLSearchParams({ clientID: PLEX_HEADERS['X-Plex-Client-Identifier'], code: pin.code, context: 'signin', 'forwardUrl': forwardUrl });
  return `https://app.plex.tv/auth#?${p.toString()}`;
}
async function checkPin(id) {
  const { data } = await axios.get(`https://plex.tv/api/v2/pins/${id}`, { headers: { ...PLEX_HEADERS, Accept: 'application/json' }});
  return data;
}
async function account(token) {
  const { data } = await axios.get('https://plex.tv/api/v2/user', { headers: { ...PLEX_HEADERS, 'X-Plex-Token': token, Accept: 'application/json' }});
  return { id: data.id, username: data.username || data.email, email: data.email, thumb: data.thumb };
}
async function resources(token) {
  const { data } = await axios.get('https://plex.tv/api/resources?includeHttps=1&includeRelay=1', { headers: { ...PLEX_HEADERS, 'X-Plex-Token': token, Accept: 'application/xml' }});
  const xml = await parseXml(data);
  return arr(xml.MediaContainer.Device).filter(d => String(d.provides || '').includes('server')).map(d => ({
    name: d.name, clientIdentifier: d.clientIdentifier, owned: d.owned === '1', accessToken: d.accessToken || token,
    connections: arr(d.Connection).map(c => ({ uri: c.uri, local: c.local === '1', relay: c.relay === '1', protocol: c.protocol, address: c.address, port: c.port }))
  }));
}
async function plexGet(server, path, token, params={}) {
  const conns = server.connections || [];
  let last;
  for (const c of conns) {
    try {
      const url = `${c.uri.replace(/\/$/,'')}${path}`;
      const { data } = await axios.get(url, { timeout: 9000, params: { ...params, 'X-Plex-Token': token }, headers: { ...PLEX_HEADERS, Accept: 'application/xml' }});
      return { data, base: c.uri.replace(/\/$/,'') };
    } catch(e) { last = e; }
  }
  throw last || new Error('No Plex server connections available');
}
async function libraries(server, token) {
  const { data } = await plexGet(server, '/library/sections', token);
  const xml = await parseXml(data);
  return arr(xml.MediaContainer.Directory).filter(l => ['movie','show'].includes(l.type)).map(l => ({ key: String(l.key), title: l.title, type: l.type }));
}
async function sectionItems(server, token, sectionKey, opts={}) {
  const path = opts.path || `/library/sections/${sectionKey}/all`;
  const { data, base } = await plexGet(server, path, token, opts.params || {});
  const xml = await parseXml(data);
  return { items: [...arr(xml.MediaContainer.Video), ...arr(xml.MediaContainer.Directory)], base };
}
async function metadata(server, token, ratingKey) {
  const { data, base } = await plexGet(server, `/library/metadata/${ratingKey}`, token, { includeGuids: 1, includeMarkers: 1 });
  const xml = await parseXml(data);
  const item = arr(xml.MediaContainer.Video)[0] || arr(xml.MediaContainer.Directory)[0];
  return { item, base };
}
async function children(server, token, ratingKey) {
  const { data } = await plexGet(server, `/library/metadata/${ratingKey}/children`, token);
  const xml = await parseXml(data);
  return [...arr(xml.MediaContainer.Video), ...arr(xml.MediaContainer.Directory)];
}
function guids(item) { return arr(item.Guid).map(g => g.id).filter(Boolean).concat(item.guid ? [item.guid] : []); }
function poster(base, token, thumb) { return thumb ? `${base}${thumb}?X-Plex-Token=${encodeURIComponent(token)}` : undefined; }
function streamUrl(base, token, partKey) { return `${base}${partKey}?X-Plex-Token=${encodeURIComponent(token)}`; }
module.exports = { createPin, authUrl, checkPin, account, resources, libraries, sectionItems, metadata, children, guids, poster, streamUrl, plexGet };
