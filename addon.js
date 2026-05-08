const express = require('express');
const router = express.Router();
const store = require('../store/configStore');
const stremio = require('../services/stremio');
const { baseUrl } = require('../utils/url');
function cfg(req){ const c=store.getConfig(req.params.configId); if(!c){ const e=new Error('Private config not found or revoked'); e.status=404; throw e; } return c; }
router.get('/manifest/:configId.json', (req,res,next)=>{ try{ const c=cfg(req); res.json(stremio.catalogManifest(req,c,baseUrl(req))); }catch(e){next(e);} });
router.get('/:configId/manifest.json', (req,res,next)=>{ try{ const c=cfg(req); res.json(stremio.catalogManifest(req,c,baseUrl(req))); }catch(e){next(e);} });
router.get('/catalog/:type/:id.json', async (req,res,next)=>{ try{ const parsed=stremio.splitId(req.params.id); const c=store.getConfig(parsed?.configId); if(!c) return res.json({metas:[]}); res.json(await stremio.catalog(c, req.params.type, req.params.id, req.query)); }catch(e){next(e);} });
router.get('/catalog/:type/:id/:extra.json', async (req,res,next)=>{ try{ const parsed=stremio.splitId(req.params.id); const c=store.getConfig(parsed?.configId); if(!c) return res.json({metas:[]}); const extra={}; String(req.params.extra).split('&').forEach(p=>{ const [k,v]=p.split('='); extra[k]=decodeURIComponent(v||''); }); res.json(await stremio.catalog(c, req.params.type, req.params.id, extra)); }catch(e){next(e);} });
router.get('/meta/:type/:id.json', async (req,res,next)=>{ try{ const parsed=stremio.splitId(req.params.id); const c=store.getConfig(parsed?.configId); if(!c) return res.json({meta:null}); res.json(await stremio.meta(c, req.params.type, req.params.id)); }catch(e){next(e);} });
router.get('/stream/:type/:id.json', async (req,res,next)=>{ try{ const parsed=stremio.splitId(req.params.id); const c=store.getConfig(parsed?.configId); if(!c) return res.json({streams:[]}); res.json(await stremio.streams(c, req.params.type, req.params.id)); }catch(e){next(e);} });
module.exports = router;
