// Local storage for sets, snapshots and recordings – IndexedDB in the user's own browser.
// Nothing is uploaded anywhere.
const DB = "formcoach", VER = 1;
let dbp = null;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains("sessions")) d.createObjectStore("sessions", { keyPath: "id" });
      if (!d.objectStoreNames.contains("snapshots")) d.createObjectStore("snapshots");   // key: `${id}-${i}` -> Blob
      if (!d.objectStoreNames.contains("recordings")) d.createObjectStore("recordings"); // key: id -> object
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error || new Error("IndexedDB unavailable"));
  });
  return dbp;
}
const tx = async (stores, mode, fn) => {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(stores, mode); let out;
    Promise.resolve(fn(...[].concat(stores).map(s => t.objectStore(s)))).then(v => (out = v));
    t.oncomplete = () => resolve(out); t.onerror = () => reject(t.error); t.onabort = () => reject(t.error);
  });
};
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const pad = n => String(n).padStart(2, "0");
function newId(ex) { const d = new Date();
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${ex}`; }

export async function saveSession(sum) {
  let id = newId(sum.exercise);
  const existing = await tx("sessions", "readonly", s => req(s.get(id)));
  if (existing) id += "-" + Math.random().toString(36).slice(2, 6);
  await tx("sessions", "readwrite", s => req(s.put({ ...sum, id })));
  return id;
}
export const saveSnapshot = (id, i, blob) => tx("snapshots", "readwrite", s => req(s.put(blob, `${id}-${i}`)));
export const saveRecording = (id, rec) => tx("recordings", "readwrite", s => req(s.put(rec, id)));
export async function listSessions() {
  const all = await tx("sessions", "readonly", s => req(s.getAll()));
  return all.sort((a, b) => (a.id < b.id ? 1 : -1));
}
const urls = new Map();
export async function snapshotURL(id, i) {
  const k = `${id}-${i}`; if (urls.has(k)) return urls.get(k);
  const blob = await tx("snapshots", "readonly", s => req(s.get(k)));
  const u = blob ? URL.createObjectURL(blob) : ""; urls.set(k, u); return u;
}
// Pose recordings are only for "count looks wrong?" reports: keep the newest `keep`, delete the rest.
export async function pruneRecordings(keep = 20) {
  const keys = (await tx("recordings", "readonly", s => req(s.getAllKeys()))).sort();   // ids start with the date, so this is oldest first
  if (keys.length > keep) await tx("recordings", "readwrite", s => { for (const k of keys.slice(0, keys.length - keep)) s.delete(k); });
}
export const getRecording = id => tx("recordings", "readonly", s => req(s.get(id)));
export async function deleteSession(id) {
  const s = (await tx("sessions", "readonly", st => req(st.get(id)))) || {};
  const n = (s.snapshots || []).length;
  await tx(["sessions", "snapshots", "recordings"], "readwrite", (ss, sn, rc) => {
    ss.delete(id); rc.delete(id); for (let i = 0; i < Math.max(n, 31); i++) sn.delete(`${id}-${i}`);
  });
}
// Export everything as one JSON file (snapshots as data URLs) – lets people back up or move their history.
export async function exportAll() {
  const sessions = await listSessions(), out = { app: "formcoach", version: 1, exported: new Date().toISOString(), sessions: [] };
  for (const s of sessions) {
    const snaps = [];
    for (let i = 0; i < (s.snapshots || []).length; i++) {
      const blob = await tx("snapshots", "readonly", st => req(st.get(`${s.id}-${i}`)));
      snaps.push(blob ? await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); }) : null);
    }
    out.sessions.push({ ...s, snapshot_data: snaps });
  }
  return out;
}

// Remove every set, photo and recording from this browser.
export async function deleteAll() {
  await tx(["sessions", "snapshots", "recordings"], "readwrite", (a, b, c) => { a.clear(); b.clear(); c.clear(); });
}
