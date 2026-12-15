// Moving to a new web address without losing anyone's lists.
//
// Phones keep lists, taste and settings per address, so a new domain starts empty for people who aren't signed in.
// When NEXT_PUBLIC_MOVE_FROM lists the old address (e.g. "31iffk.vercel.app") and NEXT_PUBLIC_SITE_URL is the new one:
// - opening the old address sends the person to the same page on the new one, carrying their saved data in the
//   part of the link after "#", which browsers never send to any server;
// - the new address saves it before the app starts (or merges it, if they had already started a list there),
//   strips it from the address bar, and says once that the list came along.
// It runs as a tiny script in <head> so nothing flashes or loads twice. Leave NEXT_PUBLIC_MOVE_FROM unset to turn it off.
// The old address keeps its copy, and forwards it again on every visit (merging is safe to repeat), so nothing is lost
// if a link gets cut short. Add ?stay to the old address to stay there, e.g. to save a backup file.
// A device that opens the new address directly (a shared link, a search result) is sent to the old address once
// and straight back, so a list it had there comes along too. Search engines and link previews are left alone.
import { SITE_URL } from "./site";

/** Saved data that comes along: lists, device id (same person in insights and for reviews), and a few settings. */
const CARRY = ["iffk26.v1", "iffk26.device", "iffk26.noanalytics", "iffk26.noanalytics.sent", "iffk26.schedForYou", "iffk26.schedTab", "iffk26.synlang"];
export const MOVED_KEY = "iffk26.moved"; // sessionStorage: { account, installed, quiet } for the one-time note
export const MERGE_KEY = "iffk26.moveMerge"; // localStorage: lists brought over that still need merging (kept until done)
const CHECKED_KEY = "iffk26.oldChecked"; // localStorage: this device has looked at the old address once

/** A link to `base` carrying this device's saved data (e.g. to open the same list in Safari). */
export function carryHref(base: string) {
  const d: Record<string, string | number> = { _q: 1 };
  for (const k of CARRY) {
    const v = localStorage.getItem(k);
    if (v != null) d[k] = v;
  }
  try { const o = JSON.parse(String(d["iffk26.v1"])); if (o?.me) { delete o.me.reviews; delete o.me.account; } d["iffk26.v1"] = JSON.stringify(o); } catch {}
  const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(d)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${base}#move=${b64}`;
}

/** The old address, for "bring my list over again" (null when no move is set up). */
export const MOVE_FROM = (process.env.NEXT_PUBLIC_MOVE_FROM ?? "").split(/[\s,]+/).map((h) => h.trim().toLowerCase()).filter(Boolean)[0] ?? null;

const fromHosts = (process.env.NEXT_PUBLIC_MOVE_FROM ?? "").split(/[\s,]+/).map((h) => h.trim().toLowerCase()).filter(Boolean);

/** The <head> script, or null when no move is set up. */
export function moveScript(): string | null {
  let target: string;
  try { target = new URL(SITE_URL).origin; } catch { return null; }
  if (!fromHosts.length || target.startsWith("http://localhost")) return null;
  const cfg = JSON.stringify({ from: fromHosts, to: target, keys: CARRY, moved: MOVED_KEY, merge: MERGE_KEY, chk: CHECKED_KEY });
  return `(function(c){try{
var L=localStorage,h=location.host.toLowerCase();
function enc(s){return btoa(unescape(encodeURIComponent(s))).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/,"")}
function dec(s){s=s.replace(/-/g,"+").replace(/_/g,"/");return decodeURIComponent(escape(atob(s)))}
if(c.from.indexOf(h)>=0&&location.origin!==c.to){
if(/[?&]stay(=|&|$)/.test(location.search))return;
var d={},any=0;c.keys.forEach(function(k){var v=L.getItem(k);if(v!=null){d[k]=v;any=1}});
try{var o=JSON.parse(d["iffk26.v1"]);if(o&&o.me&&o.me.reviews){delete o.me.reviews;d["iffk26.v1"]=JSON.stringify(o)}}catch(e){}
if(any&&L.getItem("iffk26.v1")){try{d._i=matchMedia("(display-mode: standalone)").matches||navigator.standalone===true?1:0}catch(e){}}
var hs=location.hash.indexOf("#move=")===0?"":location.hash;if(hs)d._h=hs;
location.replace(c.to+location.pathname+location.search+(any&&d["iffk26.v1"]?"#move="+enc(JSON.stringify(d)):hs));return}
var mv=location.hash.indexOf("#move=")===0,bare=function(x){return x.replace(/^www\\./,"")};
if(/[?&]back=1(&|$)/.test(location.search)){
var q=location.search.replace(/([?&])back=1(&|$)/,function(m,a,b){return b?a:""}).replace(/[?&]$/,"");
history.replaceState(null,"",location.pathname+q+location.hash);try{L.setItem(c.chk,String(Date.now()))}catch(e){}}
if(!mv){
var st=false;try{st=matchMedia("(display-mode: standalone)").matches||navigator.standalone===true}catch(e){}
if(!st&&!L.getItem(c.chk)&&bare(h)===bare(new URL(c.to).host)&&!/bot|crawl|spider|slurp|lighthouse|headless|preview|facebookexternalhit|whatsapp/i.test(navigator.userAgent)){
L.setItem(c.chk,"1");if(L.getItem(c.chk))location.replace(location.protocol+"//"+c.from[0]+location.pathname+location.search+(location.search?"&":"?")+"back=1"+location.hash)}
return}
var raw=location.hash.slice(6),d=JSON.parse(dec(raw));history.replaceState(null,"",location.pathname+location.search+(typeof d._h==="string"&&/^#[\\w-]{1,80}$/.test(d._h)?d._h:""));
var old=JSON.parse(d["iffk26.v1"]||"null"),acc=!!(old&&old.me&&old.me.account),note={account:acc,installed:!!d._i,quiet:!!d._q};
if(old&&old.me)delete old.me.account;
var fresh=!L.getItem("iffk26.v1");
c.keys.forEach(function(k){if(k!=="iffk26.v1"&&d[k]!=null&&(L.getItem(k)==null||(fresh&&k==="iffk26.device")))L.setItem(k,d[k])});
if(fresh){if(old)L.setItem("iffk26.v1",JSON.stringify(old))}else if(old){L.setItem(c.merge,JSON.stringify(old))}
L.setItem(c.chk,String(Date.now()));sessionStorage.setItem(c.moved,JSON.stringify(note));
}catch(e){}})(${cfg});`;
}
