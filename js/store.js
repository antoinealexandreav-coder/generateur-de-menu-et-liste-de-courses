// Stockage des données : toujours sur le téléphone (marche hors ligne),
// et en plus dans un tableur Google Sheets quand la liste est partagée.
// Les changements faits sans réseau attendent dans une « boîte d'envoi »
// et partent dès que le réseau revient. Les deux téléphones vont chercher
// régulièrement les changements de l'autre.

export const COLLECTIONS = ['plats', 'ingredients', 'produits', 'semaines', 'repas', 'etats', 'extras'];
const CLE_DONNEES = 'courses:donnees';
const CLE_PARTAGE = 'courses:partage';
const CLE_ENVOI = 'courses:envoi';
const CLE_CURSEUR = 'courses:curseur';
const INTERVALLE = 20000; // vérifier les changements de l'autre toutes les 20 s

// Chaque document a un champ `maj` (date de modification). Un document supprimé
// est gardé avec `supprime: true` pour que la suppression atteigne l'autre téléphone.
let etat = Object.fromEntries(COLLECTIONS.map(c => [c, new Map()]));
let envoi = new Map(); // `${coll}/${id}` → document à envoyer
const abonnes = new Set();
let statut = { mode: 'local', connecte: navigator.onLine, erreur: null, enAttente: false };

function lireJSON(cle, defaut) {
  try { return JSON.parse(localStorage.getItem(cle)) ?? defaut; } catch { return defaut; }
}
function chargerLocal() {
  const brut = lireJSON(CLE_DONNEES, {});
  for (const c of COLLECTIONS) etat[c] = new Map(Object.entries(brut[c] || {}));
  envoi = new Map(Object.entries(lireJSON(CLE_ENVOI, {})));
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
    localStorage.setItem(CLE_ENVOI, JSON.stringify(Object.fromEntries(envoi)));
  }, 30);
}
let notifPrevue = false;
function notifier() {
  sauverLocal();
  statut = { ...statut, enAttente: envoi.size > 0 };
  if (notifPrevue) return;
  notifPrevue = true;
  queueMicrotask(() => { notifPrevue = false; for (const f of abonnes) f(); });
}

export function surChangement(f) { abonnes.add(f); }
export function tous(coll) { return [...etat[coll].values()].filter(d => !d.supprime); }
export function lire(coll, id) { const d = etat[coll].get(id); return d && !d.supprime ? d : null; }
export function getStatut() { return statut; }

function poser(coll, doc) {
  etat[coll].set(doc.id, doc);
  if (getPartage()) { envoi.set(`${coll}/${doc.id}`, { coll, doc }); planifierSynchro(800); }
  notifier();
}
export function ecrire(coll, id, donnees) {
  const { supprime, ...reste } = donnees;
  const doc = { ...reste, id, maj: horodatage() };
  poser(coll, doc);
  return doc;
}
export function modifier(coll, id, champs) {
  return ecrire(coll, id, { ...(lire(coll, id) || {}), ...champs });
}
export function supprimer(coll, id) {
  if (!etat[coll].has(id)) return;
  poser(coll, { id, supprime: true, maj: horodatage() });
}

// Horodatage strictement croissant sur ce téléphone.
let dernierMaj = 0;
function horodatage() { dernierMaj = Math.max(Date.now(), dernierMaj + 1); return dernierMaj; }

// ---------- Synchronisation avec Google Sheets ----------

export function getPartage() { return lireJSON(CLE_PARTAGE, null); }

let minuteur = null, enCours = null, encore = false;
function planifierSynchro(delai = 0) {
  clearTimeout(minuteur);
  minuteur = setTimeout(() => synchroniser().catch(() => {}), delai);
}

async function appeler(partage, corps) {
  // text/plain : évite la requête préalable CORS, que Google Apps Script ne gère pas.
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 25000);
  try {
    let r;
    try {
      r = await fetch(partage.url, {
      method: 'POST', body: JSON.stringify({ ...corps, foyer: partage.foyer }),
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow', signal: ctrl.signal,
      });
    } catch (e) {
      // Avec du réseau, un refus ici vient presque toujours du réglage « Qui a accès ».
      if (navigator.onLine && !ctrl.signal.aborted && corps.action !== 'synchro') {
        throw Object.assign(new Error('Le script refuse la connexion. Dans Apps Script : Déployer → Gérer les déploiements → ✏️, vérifiez « Qui a accès : Tout le monde » (pas « Tout utilisateur disposant d’un compte Google »), puis Déployer.'), { script: true });
      }
      throw e;
    }
    const texte = await r.text();
    let rep;
    try { rep = JSON.parse(texte); } catch {
      let msg = 'Réponse inattendue du script. Vérifiez qu’il est déployé pour « Tout le monde ».';
      if (/doPost|introuvable|not found/i.test(texte)) msg = 'Le script déployé ne contient pas le code. Recollez Code.gs, enregistrez 💾, puis Déployer → Gérer les déploiements → ✏️ → Version : Nouvelle version → Déployer.';
      else if (/accounts\.google|connexion|sign in/i.test(texte)) msg = 'Le script demande une connexion Google. Réglez « Qui a accès » sur « Tout le monde ».';
      throw Object.assign(new Error(msg), { script: true });
    }
    if (!rep.ok) throw Object.assign(new Error(rep.erreur || 'Erreur du script'), { script: true });
    return rep;
  } finally { clearTimeout(t); }
}

export async function synchroniser() {
  const partage = getPartage();
  if (!partage) return;
  if (enCours) { encore = true; return enCours; }
  enCours = (async () => {
    try {
      const envoyes = [...envoi.values()];
      const rep = await appeler(partage, {
        action: 'synchro',
        depuis: lireJSON(CLE_CURSEUR, 0),
        changements: envoyes.map(({ coll, doc }) => ({ coll, id: doc.id, maj: doc.maj, doc })),
      });
      // Retirer de la boîte d'envoi ce qui est parti (sauf si modifié entre-temps).
      for (const { coll, doc } of envoyes) {
        const cleEnvoi = `${coll}/${doc.id}`;
        if (envoi.get(cleEnvoi)?.doc.maj === doc.maj) envoi.delete(cleEnvoi);
      }
      // Appliquer les changements reçus, sauf ceux plus anciens qu'un changement local.
      for (const { coll, id, doc } of rep.changements || []) {
        if (!etat[coll]) continue;
        const local = etat[coll].get(id);
        if (local && local.maj > doc.maj) continue;
        etat[coll].set(id, doc);
      }
      localStorage.setItem(CLE_CURSEUR, JSON.stringify(rep.curseur || 0));
      statut = { ...statut, connecte: true, erreur: null };
    } catch (e) {
      // Pas de réseau : on réessaiera plus tard, sans afficher d'erreur.
      statut = e.script || /script/i.test(e.message)
        ? { ...statut, erreur: e.message }
        : { ...statut, connecte: false };
      throw e;
    } finally {
      enCours = null;
      notifier();
      if (encore) { encore = false; planifierSynchro(0); }
    }
  })();
  return enCours;
}

export async function demarrer() {
  chargerLocal();
  for (const c of COLLECTIONS) for (const d of etat[c].values()) dernierMaj = Math.max(dernierMaj, d.maj || 0);
  const maj = () => { statut = { ...statut, connecte: navigator.onLine }; notifier(); if (navigator.onLine) planifierSynchro(0); };
  addEventListener('online', maj);
  addEventListener('offline', maj);
  if (getPartage()) {
    statut.mode = 'partage';
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') planifierSynchro(0); });
    setInterval(() => { if (document.visibilityState === 'visible') planifierSynchro(0); }, INTERVALLE);
    planifierSynchro(0);
  }
  notifier();
}

export function lireAdresseScript(texte) {
  const t = String(texte || '').trim();
  const m = t.match(/https:\/\/script\.google\.com\/(?:a\/[^/\s]+\/)?macros\/s\/[A-Za-z0-9_-]+\/(exec|dev)/);
  if (m && m[1] === 'dev') throw new Error('C’est l’adresse de test (elle finit par /dev). Prenez l’« URL de l’application Web » du déploiement : elle finit par /exec.');
  if (m) return m[0];
  if (/script\.google\.com\/(home|d\/)/.test(t)) throw new Error('C’est l’adresse de l’éditeur de script. Il faut l’« URL de l’application Web » affichée après Déployer → Nouveau déploiement : elle commence par https://script.google.com/macros/s/ et finit par /exec.');
  throw new Error('Adresse non reconnue. Elle doit commencer par https://script.google.com/macros/s/ et finir par /exec.');
}

// Créer la liste partagée à partir de ce téléphone : tout ce qui y est déjà est envoyé.
export async function creerPartage(url, foyer) {
  const p = { url, foyer };
  const changements = [];
  for (const c of COLLECTIONS) for (const d of etat[c].values()) changements.push({ coll: c, id: d.id, maj: d.maj, doc: d });
  const rep = await appeler(p, { action: 'creer', changements });
  localStorage.setItem(CLE_PARTAGE, JSON.stringify(p));
  localStorage.setItem(CLE_CURSEUR, JSON.stringify(rep.curseur || 0));
  envoi.clear();
  location.reload();
}

export async function rejoindrePartage(p) {
  await appeler(p, { action: 'verifier' }); // échoue si le lien est faux ou sans réseau
  localStorage.setItem(CLE_PARTAGE, JSON.stringify(p));
  localStorage.removeItem(CLE_DONNEES);
  localStorage.removeItem(CLE_ENVOI);
  localStorage.setItem(CLE_CURSEUR, '0');
  location.reload();
}

export function quitterPartage() {
  localStorage.removeItem(CLE_PARTAGE);
  localStorage.removeItem(CLE_ENVOI);
  localStorage.removeItem(CLE_CURSEUR);
  location.reload();
}

export function codeInvitation() {
  const p = getPartage();
  if (!p) return null;
  const json = JSON.stringify({ u: p.url, f: p.foyer });
  return btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function lireInvitation(texte) {
  let code = String(texte || '').trim();
  const m = code.match(/rejoindre=([A-Za-z0-9_-]+)/);
  if (m) code = m[1];
  code = code.replace(/-/g, '+').replace(/_/g, '/');
  while (code.length % 4) code += '=';
  const o = JSON.parse(decodeURIComponent(escape(atob(code))));
  if (!o.u || !o.f) throw new Error('Invitation incomplète');
  return { url: o.u, foyer: o.f };
}

export function exporter() {
  const brut = {};
  for (const c of COLLECTIONS) brut[c] = Object.fromEntries([...etat[c]].filter(([, d]) => !d.supprime));
  return JSON.stringify(brut, null, 1);
}
