// Moving to a new web address without losing anyone's lists.
//
// Phones keep lists, taste and settings per address, so a new domain starts empty for people who aren't signed in.
// When NEXT_PUBLIC_MOVE_FROM lists the old address (e.g. "31iffk.vercel.app") and NEXT_PUBLIC_SITE_URL is the new one:
// - opening the old address sends the person to the same page on the new one, carrying their saved data in the
//   part of the link after "#", which browsers never send to any server;
// - the new address saves it before the app starts (or merges it, if they had already started a list there),
//   strips it from the address bar, and says once that the list came along.
// It runs as a tiny script in <head> so nothing flashes or loads twice. Leave NEXT_PUBLIC_MOVE_FROM unset to turn it off.
import { SITE_URL } from "./site";

/** Saved data that comes along: lists, device id (same person in insights and for reviews), and a few settings. */
const CARRY = ["iffk26.v1", "iffk26.device", "iffk26.noanalytics", "iffk26.noanalytics.sent", "iffk26.schedForYou", "iffk26.schedTab", "iffk26.synlang"];
export const MOVED_KEY = "iffk26.moved"; // sessionStorage: { merge?: <old data>, account, installed }

const fromHosts = (process.env.NEXT_PUBLIC_MOVE_FROM ?? "").split(/[\s,]+/).map((h) => h.trim().toLowerCase()).filter(Boolean);

/** The <head> script, or null when no move is set up. */
export function moveScript(): string | null {
  let target: string;
  try { target = new URL(SITE_URL).origin; } catch { return null; }
  if (!fromHosts.length || target.startsWith("http://localhost")) return null;
  const cfg = JSON.stringify({ from: fromHosts, to: target, keys: CARRY, moved: MOVED_KEY });
  return `(function(c){try{
var L=localStorage,h=location.hostname.toLowerCase();
function enc(s){return btoa(unescape(encodeURIComponent(s))).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/,"")}
function dec(s){s=s.replace(/-/g,"+").replace(/_/g,"/");return decodeURIComponent(escape(atob(s)))}
if(c.from.indexOf(h)>=0&&location.origin!==c.to){
var d={},any=0;c.keys.forEach(function(k){var v=L.getItem(k);if(v!=null){d[k]=v;any=1}});
if(any&&L.getItem("iffk26.v1")){try{d._i=matchMedia("(display-mode: standalone)").matches?1:0}catch(e){}}
location.replace(c.to+location.pathname+location.search+(any&&d["iffk26.v1"]?"#move="+enc(JSON.stringify(d)):""));return}
if(location.hash.indexOf("#move=")!==0)return;
var d=JSON.parse(dec(location.hash.slice(6)));history.replaceState(null,"",location.pathname+location.search);
var old=JSON.parse(d["iffk26.v1"]||"null"),acc=!!(old&&old.me&&old.me.account),note={account:acc,installed:!!d._i};
if(old&&old.me)delete old.me.account;
var fresh=!L.getItem("iffk26.v1");
c.keys.forEach(function(k){if(k!=="iffk26.v1"&&d[k]!=null&&(L.getItem(k)==null||(fresh&&k==="iffk26.device")))L.setItem(k,d[k])});
if(fresh){if(old)L.setItem("iffk26.v1",JSON.stringify(old))}else if(old){note.merge=old}
sessionStorage.setItem(c.moved,JSON.stringify(note));
}catch(e){}})(${cfg});`;
}
