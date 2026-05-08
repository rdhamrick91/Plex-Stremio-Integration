const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { nanoid } = require('nanoid');
const STORE_PATH = process.env.CONFIG_STORE_PATH || path.join(process.cwd(), 'configs.json');
const SECRET = process.env.APP_SECRET || 'dev-secret-change-me';
function key(){ return crypto.createHash('sha256').update(SECRET).digest(); }
function encrypt(text){ const iv=crypto.randomBytes(12); const c=crypto.createCipheriv('aes-256-gcm',key(),iv); const e=Buffer.concat([c.update(text,'utf8'),c.final()]); const tag=c.getAuthTag(); return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${e.toString('base64')}`; }
function decrypt(payload){ if(!payload?.startsWith('v1:')) return payload; const [,iv,tag,e]=payload.split(':'); const d=crypto.createDecipheriv('aes-256-gcm',key(),Buffer.from(iv,'base64')); d.setAuthTag(Buffer.from(tag,'base64')); return Buffer.concat([d.update(Buffer.from(e,'base64')),d.final()]).toString('utf8'); }
function readAll(){ if(!fs.existsSync(STORE_PATH)) return {configs:{}}; return JSON.parse(fs.readFileSync(STORE_PATH,'utf8')); }
function writeAll(db){ fs.writeFileSync(STORE_PATH, JSON.stringify(db,null,2)); }
function createConfig({account,token,server,libraries}){ const db=readAll(); const id=nanoid(32).replace(/[-_]/g,''); db.configs[id]={id,createdAt:new Date().toISOString(),account,token:encrypt(token),server,libraries,revoked:false}; writeAll(db); return db.configs[id]; }
function listConfigsForUser(username){ return Object.values(readAll().configs).filter(c=>c.account?.username===username&&!c.revoked); }
function getConfig(id){ const c=readAll().configs[id]; if(!c||c.revoked) return null; return {...c,token:decrypt(c.token)}; }
function revokeConfig(id){ const db=readAll(); if(db.configs[id]) db.configs[id].revoked=true; writeAll(db); }
module.exports={createConfig,getConfig,revokeConfig,listConfigsForUser};
