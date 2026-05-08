const express = require('express');
const router = express.Router();
const plex = require('../services/plex');
const store = require('../store/configStore');
const { baseUrl } = require('../utils/url');

const memory = new Map();

function page(body){ return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Plex Private Addon</title><link rel="stylesheet" href="/style.css"></head><body><main>${body}</main></body></html>`; }

router.get('/', async (req,res) => {
  res.send(page(`<h1>Plex Private for Flimra</h1><p>Login once, choose a Plex server/libraries, then generate a private manifest URL.</p><a class="btn" href="/configure/login">Login with Plex</a>`));
});
router.get('/login', async (req,res,next) => { try {
  const pin = await plex.createPin();
  memory.set(String(pin.id), { created: Date.now(), pin });
  const returnUrl = `${baseUrl(req)}/configure/callback?pinId=${pin.id}`;
  res.redirect(plex.authUrl(pin, returnUrl));
} catch(e){ next(e); }});
router.get('/callback', async (req,res,next) => { try {
  const pinId = String(req.query.pinId || '');
  const pin = await plex.checkPin(pinId);
  const token = pin.authToken;
  if (!token) return res.send(page(`<h1>Almost done</h1><p>Plex has not returned the auth token yet.</p><a class="btn" href="/configure/callback?pinId=${pinId}">Check again</a>`));
  const account = await plex.account(token);
  const servers = await plex.resources(token);
  memory.set(`session:${pinId}`, { token, account, servers });
  let html = `<h1>Choose Plex server</h1><p>Signed in as <b>${account.username}</b>.</p><form method="post" action="/configure/server"><input type="hidden" name="sid" value="${pinId}">`;
  servers.forEach((s,i)=>{ html += `<label class="card"><input type="radio" name="serverIndex" value="${i}" ${i===0?'checked':''}> <b>${s.name}</b><br><small>${s.owned?'Owned':'Shared/Remote'} • ${s.connections.length} connection(s)</small></label>`; });
  html += `<button class="btn" type="submit">Continue</button></form>`;
  res.send(page(html));
} catch(e){ next(e); }});
router.post('/server', express.urlencoded({extended:true}), async (req,res,next) => { try {
  const sess = memory.get(`session:${req.body.sid}`); if (!sess) return res.redirect('/configure');
  const server = sess.servers[Number(req.body.serverIndex)];
  const libs = await plex.libraries(server, server.accessToken || sess.token);
  sess.server = server; sess.serverToken = server.accessToken || sess.token; sess.libs = libs; memory.set(`session:${req.body.sid}`, sess);
  let html = `<h1>Choose libraries</h1><form method="post" action="/configure/save"><input type="hidden" name="sid" value="${req.body.sid}">`;
  libs.forEach(l => { html += `<label class="card"><input type="checkbox" name="libraries" value="${l.key}" checked> <b>${l.title}</b><br><small>${l.type === 'show' ? 'TV Shows' : 'Movies'}</small></label>`; });
  html += `<button class="btn" type="submit">Save & Generate Private Manifest</button></form>`;
  res.send(page(html));
} catch(e){ next(e); }});
router.post('/save', express.urlencoded({extended:true}), async (req,res,next) => { try {
  const sess = memory.get(`session:${req.body.sid}`); if (!sess) return res.redirect('/configure');
  const selected = Array.isArray(req.body.libraries) ? req.body.libraries : [req.body.libraries].filter(Boolean);
  const libraries = sess.libs.filter(l => selected.includes(l.key));
  const cfg = store.createConfig({ account: sess.account, token: sess.serverToken, server: sess.server, libraries });
  const url = `${baseUrl(req)}/manifest/${cfg.id}.json`;
  res.send(page(`<h1>Your private manifest is ready</h1><p>Paste this into Flimra, Omni, or Stremio:</p><input class="url" readonly value="${url}" onclick="this.select()"><p><b>Keep it private.</b> Anyone with this URL can access streams through your server permissions.</p><a class="btn" href="${url}">Open manifest</a>`));
} catch(e){ next(e); }});
router.post('/revoke/:id', (req,res)=>{ store.revokeConfig(req.params.id); res.redirect('/configure'); });
module.exports = router;
