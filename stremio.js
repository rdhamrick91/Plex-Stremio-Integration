const { arr } = require('../utils/xml');
const plex = require('./plex');

function splitId(id) {
  const m = String(id).match(/^cfg_([^_]+)__(.+)$/);
  if (!m) return null;
  return { configId: m[1], inner: m[2] };
}
function cfgPrefix(configId, inner) { return `cfg_${configId}__${inner}`; }
function typeMap(t){ return t === 'show' ? 'series' : 'movie'; }
function normalizeGuid(g) {
  if (!g) return null;
  const s = String(g);
  const imdb = s.match(/imdb:\/\/(tt\d+)/i); if (imdb) return imdb[1];
  const tmdb = s.match(/tmdb:\/\/(\d+)/i); if (tmdb) return `tmdb:${tmdb[1]}`;
  const tvdb = s.match(/tvdb:\/\/(\d+)/i); if (tvdb) return `tvdb:${tvdb[1]}`;
  return s;
}
function itemToMeta(configId, item, base, token, fallbackType) {
  const mediaType = item.type || fallbackType;
  const guidList = plex.guids(item).map(normalizeGuid).filter(Boolean);
  const year = item.year ? Number(item.year) : undefined;
  return {
    id: cfgPrefix(configId, `plex_${item.ratingKey}`),
    type: typeMap(mediaType),
    name: item.title,
    poster: plex.poster(base, token, item.thumb || item.parentThumb || item.grandparentThumb),
    background: plex.poster(base, token, item.art),
    description: item.summary,
    releaseInfo: year ? String(year) : undefined,
    imdbRating: item.rating,
    genres: arr(item.Genre).map(g => g.tag).filter(Boolean),
    links: guidList.map(g => ({ name: g, category: 'guid', url: `plex-guid://${g}` })),
    behaviorHints: { defaultVideoId: cfgPrefix(configId, `plex_${item.ratingKey}`) }
  };
}
function catalogManifest(req, config, baseUrl) {
  const catalogs = [];
  for (const lib of config.libraries) {
    catalogs.push({ type: lib.type === 'show' ? 'series' : 'movie', id: cfgPrefix(config.id, `lib_${lib.key}`), name: `Plex - ${lib.title}`, extra: [{ name:'search', isRequired:false }, { name:'skip', isRequired:false }] });
  }
  catalogs.push({ type: 'movie', id: cfgPrefix(config.id, 'recent_movies'), name: 'Plex Recently Added Movies' });
  catalogs.push({ type: 'series', id: cfgPrefix(config.id, 'recent_shows'), name: 'Plex Recently Added TV' });
  return {
    id: `com.dwayne.plex.private.${config.id}`,
    version: '1.0.0',
    name: process.env.PUBLIC_ADDON_NAME || 'Plex Private for Flimra',
    description: 'Private pre-authenticated Plex libraries for Stremio, Flimra, Omni, and Apple TV-compatible clients.',
    resources: ['catalog', 'meta', 'stream'],
    types: ['movie', 'series'],
    idPrefixes: [`cfg_${config.id}__`, 'tt', 'tmdb:', 'tvdb:'],
    catalogs,
    behaviorHints: { configurable: true, configurationRequired: false }
  };
}
async function catalog(config, type, id, extra={}) {
  const parsed = splitId(id); if (!parsed || parsed.configId !== config.id) return { metas: [] };
  let section;
  if (parsed.inner.startsWith('lib_')) section = parsed.inner.replace('lib_','');
  if (!section && parsed.inner.includes('recent')) {
    const want = type === 'series' ? 'show' : 'movie'; section = config.libraries.find(l => l.type === want)?.key;
  }
  if (!section) return { metas: [] };
  const params = { includeGuids: 1 };
  if (extra.search) params.title = extra.search;
  if (extra.skip) { params['X-Plex-Container-Start'] = extra.skip; params['X-Plex-Container-Size'] = 100; }
  const { items, base } = await plex.sectionItems(config.server, config.token, section, { params });
  return { metas: items.map(i => itemToMeta(config.id, i, base, config.token, i.type)).filter(m => m.type === type) };
}
async function findByExternalId(config, target, type) {
  for (const lib of config.libraries.filter(l => (type === 'series' ? l.type === 'show' : l.type === 'movie'))) {
    const { items, base } = await plex.sectionItems(config.server, config.token, lib.key, { params: { includeGuids: 1 } });
    for (const i of items) {
      const ids = plex.guids(i).map(normalizeGuid).filter(Boolean);
      if (ids.includes(target) || ids.includes(target.split(':')[0])) return { item: i, base };
    }
  }
  return null;
}
async function meta(config, type, stremioId) {
  let ratingKey;
  const parsed = splitId(stremioId);
  if (parsed?.configId === config.id && parsed.inner.startsWith('plex_')) ratingKey = parsed.inner.replace('plex_','').split(':')[0];
  let found;
  if (ratingKey) found = await plex.metadata(config.server, config.token, ratingKey);
  else found = await findByExternalId(config, String(stremioId).split(':').slice(0,1)[0], type);
  if (!found?.item) return { meta: null };
  const base = found.base;
  const item = found.item;
  const meta = itemToMeta(config.id, item, base, config.token, item.type || (type === 'series' ? 'show' : 'movie'));
  if (type === 'series') {
    const seasons = await plex.children(config.server, config.token, item.ratingKey);
    const videos = [];
    for (const season of seasons.filter(s => s.type === 'season')) {
      const eps = await plex.children(config.server, config.token, season.ratingKey);
      for (const ep of eps.filter(e => e.type === 'episode')) {
        videos.push({ id: cfgPrefix(config.id, `plex_${ep.ratingKey}`), title: ep.title, season: Number(ep.parentIndex || season.index || 0), episode: Number(ep.index || 0), released: ep.originallyAvailableAt, thumbnail: plex.poster(base, config.token, ep.thumb) });
      }
    }
    meta.videos = videos;
  }
  return { meta };
}
async function streams(config, type, id) {
  const parsed = splitId(id);
  let ratingKey = parsed?.inner?.replace('plex_','').split(':')[0];
  if (!ratingKey && String(id).startsWith('tt')) {
    const found = await findByExternalId(config, String(id).split(':')[0], type);
    ratingKey = found?.item?.ratingKey;
  }
  if (!ratingKey) return { streams: [] };
  const { item, base } = await plex.metadata(config.server, config.token, ratingKey);
  if (!item) return { streams: [] };
  const media = arr(item.Media);
  const streams = [];
  for (const m of media) {
    for (const p of arr(m.Part)) {
      const subtitles = arr(p.Stream).filter(s => String(s.streamType) === '3' && s.key).map(s => ({ url: plex.streamUrl(base, config.token, s.key), lang: s.languageCode || s.language || 'und' }));
      streams.push({
        name: 'Plex',
        title: `${item.title || item.grandparentTitle || 'Plex'}\n${m.videoResolution || ''} ${m.videoCodec || ''} ${m.audioCodec || ''}`.trim(),
        url: plex.streamUrl(base, config.token, p.key),
        subtitles,
        behaviorHints: { notWebReady: false, bingeGroup: `plex-${config.id}` }
      });
    }
  }
  return { streams };
}
module.exports = { splitId, catalogManifest, catalog, meta, streams };
