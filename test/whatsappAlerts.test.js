import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const script = readFileSync(new URL('../frontend/js/whatsapp-alerts.js', import.meta.url), 'utf8');
const context = vm.createContext({});
vm.runInContext(script, context);
const { observe, outage, GRACE_MS } = context.TLWhatsappAlerts;
const linked = { id: 'wa1', number: '123', lastConnectionCheckAt: '2026-12-05T20:00:00.000Z' };
const offline = { ...linked, status: 'reconnecting' };
test('never linked QR and connected sessions do not alert', () => {
  for (const status of ['qr','connecting','disconnected','reconnecting']) assert.equal(outage({id:'new',status}), null);
  assert.equal(outage({...linked,status:'connected'}), null);
});
test('outage survives reconnect status changes but waits for grace', () => {
  let records = observe(new Map(), [offline], 0);
  assert.equal(records.get('wa1').ready, false);
  records = observe(records, [{...offline,status:'connecting',updatedAt:'new'}], GRACE_MS - 1);
  assert.equal(records.get('wa1').ready, false);
  records = observe(records, [{...offline,status:'disconnected'}], GRACE_MS);
  assert.equal(records.get('wa1').ready, true);
  assert.equal(records.get('wa1').since, 0);
});
test('logout alerts immediately; reconnect or removal clears warning', () => {
  let records = observe(new Map(), [{...offline,status:'logged_out'}], 0);
  assert.equal(records.get('wa1').ready, true);
  assert.equal(observe(records,[{...linked,status:'connected'}],1).size,0);
  assert.equal(observe(records,[],1).size,0);
});
test('a new successful connection check identifies a separate outage', () => {
  assert.notEqual(outage(offline),outage({...offline,lastConnectionCheckAt:'2026-12-05T20:01:00.000Z'}));
  assert.equal(outage(offline),outage({...offline,status:'qr',updatedAt:'another'}));
});
function browser(storage, notices, tones = []) {
  let time = 0;
  const nodes = new Map();
  function node() { return { textContent:'', handlers:{}, classList:{toggle(){}}, setAttribute(){}, addEventListener(name, cb){this.handlers[name]=cb;}, replaceChildren(){this.items=[];}, append(item){this.items.push(item);} }; }
  class Notification { static permission='granted'; static async requestPermission(){return 'granted';} constructor(title,opts){notices.push({title,...opts});} close(){} }
  class AudioContext { state='suspended'; currentTime=0; destination={}; async resume(){this.state='running';} async close(){this.state='closed';} createOscillator(){return {frequency:{},connect(){},start(){tones.push(1);},stop(){}};} createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}};} }
  const root = { AudioContext, isSecureContext:true, localStorage:storage, Notification, navigator:{locks:{request:async(_key, fn)=>fn()}}, document:{querySelector(sel){if(!nodes.has(sel))nodes.set(sel,node());return nodes.get(sel);},createElement:node,addEventListener(){}}, addEventListener(){}, focus(){}, setTimeout, clearTimeout };
  const sandbox = vm.createContext({window:root,Date:class extends Date {static now(){return time;}}});
  vm.runInContext(script,sandbox);
  return {api:root.TLWhatsappAlerts.create({user:{id:'u',agencyId:'a'}}), nodes, time(v){time=v;}};
}
const settle = () => new Promise(resolve=>setImmediate(resolve));
test('desktop permission is opt-in, one notice per outage across tabs, fresh outage alerts again', async () => {
  const data = new Map(); const storage = {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
  const notices=[]; const a=browser(storage,notices);
  a.api.update([offline]); a.time(GRACE_MS); a.api.update([offline]); await settle(); assert.equal(notices.length,0);
  await a.nodes.get('[data-wa-alert-desktop]').handlers.click(); await settle(); assert.equal(notices.length,1);
  const b=browser(storage,notices); b.api.update([offline]); b.time(GRACE_MS); b.api.update([offline]); a.api.update([offline]); await settle(); assert.equal(notices.length,1);
  a.api.update([{...linked,status:'connected'}]); a.time(20000);
  const next={...offline,lastConnectionCheckAt:'2026-12-05T20:01:00.000Z'};
  a.api.update([next]); a.time(30000); a.api.update([next]); await settle(); assert.equal(notices.length,2);
  a.api.stop(); a.api.update([{...next,status:'logged_out',lastConnectionCheckAt:'new'}]); await settle(); assert.equal(notices.length,2);
});

test('sound is enabled by a gesture, plays once per outage and stops when disabled', async () => {
  const data=new Map(); const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
  const tones=[]; const a=browser(storage,[],tones);
  a.api.update([offline]); a.time(GRACE_MS); a.api.update([offline]); await settle(); assert.equal(tones.length,0);
  await a.nodes.get('[data-wa-alert-sound]').handlers.click(); await settle(); assert.equal(tones.length,3);
  a.api.update([offline]); await settle(); assert.equal(tones.length,3);
  await a.nodes.get('[data-wa-alert-sound]').handlers.click();
  a.api.update([{...offline,status:'logged_out',lastConnectionCheckAt:'new'}]); await settle(); assert.equal(tones.length,3);
});
