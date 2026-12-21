// Stockage des données : toujours sur le téléphone (marche hors ligne),
// et en plus dans Firebase quand la liste est partagée, pour que les deux
// téléphones se mettent à jour dès qu'il y a du réseau.

export const COLLECTIONS = ['plats', 'ingredients', 'produits', 'semaines', 'repas', 'etats', 'extras'];
const CLE_DONNEES = 'courses:donnees';
const CLE_PARTAGE = 'courses:partage';

const etat = Object.fromEntries(COLLECTIONS.map(c => [c, new Map()]));
const abonnes = new Set();
let fb = null; // { db, api, foyer }
let statut = { mode: 'local', connecte: navigator.onLine, erreur: null };

function chargerLocal() {
  try {
    const brut = JSON.parse(localStorage.getItem(CLE_DONNEES) || '{}');
    for (const c of COLLECTIONS) etat[c] = new Map(Object.entries(brut[c] || {}));
  } catch { /* données illisibles : on repart de zéro */ }
}
let sauvegardePrevue = false;
function sauverLocal() {
  if (sauvegardePrevue) return;
  sauvegardePrevue = true;
  setTimeout(() => {
    sauvegardePrevue = false;
    const brut = {};
    for (const c of COLLECTIONS) brut[c] = Object.fromEntries(etat[c]);
    localStorage.setItem(CLE_DONNEES, JSON.stringify(brut));
  }, 50);
}
let notifPrevue = false;
function notifier() {
  sauverLocal();
  if (notifPrevue) return;
  notifPrevue = true;
  queueMicrotask(() => { notifPrevue = false; for (const f of abonnes) f(); });
}

export function surChangement(f) { abonnes.add(f); }
export function tous(coll) { return [...etat[coll].values()]; }
export function lire(coll, id) { return etat[coll].get(id) || null; }
export function getStatut() { return statut; }

export function ecrire(coll, id, donnees) {
  const doc = { ...donnees, id, maj: Date.now() };
  etat[coll].set(id, doc);
  notifier();
  if (fb) {
    const { api, db, foyer } = fb;
    api.setDoc(api.doc(db, 'foyers', foyer, coll, id), doc).catch(e => erreurSync(e));
  }
  return doc;
}
export function modifier(coll, id, champs) {
  return ecrire(coll, id, { ...(lire(coll, id) || {}), ...champs });
}
export function supprimer(coll, id) {
  etat[coll].delete(id);
  notifier();
  if (fb) {
    const { api, db, foyer } = fb;
    api.deleteDoc(api.doc(db, 'foyers', foyer, coll, id)).catch(e => erreurSync(e));
  }
}

function erreurSync(e) {
  console.error(e);
  statut = { ...statut, erreur: e.message || String(e) };
  notifier();
}

// ---------- Partage ----------

export function getPartage() {
  try { return JSON.parse(localStorage.getItem(CLE_PARTAGE) || 'null'); } catch { return null; }
}

async function connecter(partage, { envoyerLocal = false } = {}) {
  const api = await import('../vendor/firebase.js');
  const app = api.initializeApp(partage.config);
  const auth = api.getAuth(app);
  let db;
  try {
    db = api.initializeFirestore(app, { localCache: api.persistentLocalCache({ tabManager: api.persistentMultipleTabManager() }) });
  } catch {
    db = api.initializeFirestore(app, {});
  }
  if (partage.config.emulateur) { // uniquement pour les tests
    api.connectAuthEmulator(auth, `http://${partage.config.emulateur}:9099`, { disableWarnings: true });
    api.connectFirestoreEmulator(db, partage.config.emulateur, 8080);
  }
  // Attendre l'utilisateur (gardé en mémoire : marche aussi hors ligne après la 1re fois).
  await new Promise((ok, ko) => {
    const stop = api.onAuthStateChanged(auth, u => {
      if (u) { stop(); ok(u); } else api.signInAnonymously(auth).catch(e => { stop(); ko(e); });
    });
  });
  fb = { api, db, foyer: partage.foyer };
  statut = { ...statut, mode: 'partage', erreur: null };

  if (envoyerLocal) {
    // Copier ce qui existe déjà sur ce téléphone dans la liste partagée.
    let lot = api.writeBatch(db), n = 0;
    for (const c of COLLECTIONS) {
      for (const [id, d] of etat[c]) {
        lot.set(api.doc(db, 'foyers', partage.foyer, c, id), d);
        if (++n % 400 === 0) { await lot.commit(); lot = api.writeBatch(db); }
      }
    }
    await lot.commit();
  }

  for (const c of COLLECTIONS) {
    api.onSnapshot(api.collection(db, 'foyers', partage.foyer, c), { includeMetadataChanges: true }, snap => {
      const m = new Map();
      snap.forEach(d => m.set(d.id, d.data()));
      // Un instantané vide venant du cache au tout premier lancement ne doit pas effacer l'affichage.
      if (snap.metadata.fromCache && m.size === 0 && etat[c].size > 0 && !envoyerLocal) return;
      etat[c] = m;
      statut = { ...statut, enAttente: snap.metadata.hasPendingWrites };
      notifier();
    }, e => erreurSync(e));
  }
  notifier();
}

export async function demarrer() {
  chargerLocal();
  const maj = () => { statut = { ...statut, connecte: navigator.onLine }; notifier(); };
  addEventListener('online', maj);
  addEventListener('offline', maj);
  const p = getPartage();
  if (p) {
    statut.mode = 'partage';
    connecter(p).catch(e => erreurSync(e));
  }
  notifier();
}

export function lireConfigFirebase(texte) {
  // Accepte le bloc copié depuis la console Firebase (const firebaseConfig = {...}) ou du JSON.
  const cfg = {};
  for (const k of ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId']) {
    const m = String(texte).match(new RegExp(`["']?${k}["']?\\s*:\\s*["']([^"']+)["']`));
    if (m) cfg[k] = m[1];
  }
  if (!cfg.apiKey || !cfg.projectId || !cfg.appId) throw new Error('Je ne trouve pas apiKey, projectId et appId dans ce texte.');
  if (!cfg.authDomain) cfg.authDomain = `${cfg.projectId}.firebaseapp.com`;
  return cfg;
}

export async function creerPartage(config, foyer) {
  const p = { config, foyer };
  await connecter(p, { envoyerLocal: true });
  localStorage.setItem(CLE_PARTAGE, JSON.stringify(p));
}

export async function rejoindrePartage(p) {
  localStorage.setItem(CLE_PARTAGE, JSON.stringify(p));
  for (const c of COLLECTIONS) etat[c] = new Map();
  localStorage.removeItem(CLE_DONNEES);
  location.reload();
}

export function quitterPartage() {
  localStorage.removeItem(CLE_PARTAGE);
  location.reload();
}

export function codeInvitation() {
  const p = getPartage();
  if (!p) return null;
  const json = JSON.stringify({ c: p.config, f: p.foyer });
  return btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function lireInvitation(texte) {
  let code = String(texte || '').trim();
  const m = code.match(/rejoindre=([A-Za-z0-9_-]+)/);
  if (m) code = m[1];
  code = code.replace(/-/g, '+').replace(/_/g, '/');
  while (code.length % 4) code += '=';
  const o = JSON.parse(decodeURIComponent(escape(atob(code))));
  if (!o.c || !o.f) throw new Error('Invitation incomplète');
  return { config: o.c, foyer: o.f };
}

// Sauvegarde / restauration manuelle (fichier JSON).
export function exporter() {
  const brut = {};
  for (const c of COLLECTIONS) brut[c] = Object.fromEntries(etat[c]);
  return JSON.stringify(brut, null, 1);
}
