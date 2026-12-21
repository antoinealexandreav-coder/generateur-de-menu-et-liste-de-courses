// Petites fonctions utilitaires partagées.

export function normaliser(txt) {
  return String(txt || '')
    .toLowerCase()
    .replace(/œ/g, 'oe').replace(/æ/g, 'ae')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`]/g, ' ')
    .replace(/[^a-z0-9 -]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function singulier(mot) {
  if (mot.length > 3 && /[sx]$/.test(mot)) return mot.slice(0, -1);
  return mot;
}

// Clé stable d'un nom : sert d'identifiant, pour que deux téléphones
// qui créent « Tomates » et « tomate » tombent sur le même article.
export function cle(txt) {
  return normaliser(txt).split(/[ -]+/).filter(Boolean).map(singulier).join('-');
}

export function motsCle(txt) {
  return normaliser(txt).split(/[ -]+/).filter(Boolean).map(singulier);
}

export function capitaliser(txt) {
  const t = String(txt || '').trim();
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}

export function esc(txt) {
  return String(txt ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Dates au format AAAA-MM-JJ, en heure locale.
export function dateISO(d) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function versDate(iso) {
  const [a, m, j] = iso.split('-').map(Number);
  return new Date(a, m - 1, j);
}
export function ajouterJours(iso, n) {
  const d = versDate(iso);
  d.setDate(d.getDate() + n);
  return dateISO(d);
}
export function aujourdhui() { return dateISO(new Date()); }

export const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

export function jourSemaine(iso) { return JOURS[versDate(iso).getDay()]; }
export function libelleDate(iso, avecJour = true) {
  const d = versDate(iso);
  return `${avecJour ? capitaliser(JOURS[d.getDay()]) + ' ' : ''}${d.getDate()} ${MOIS[d.getMonth()]}`;
}

export function idAleatoire(n = 20) {
  const alpha = 'abcdefghijkmnpqrstuvwxyz23456789';
  const a = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(a, x => alpha[x % alpha.length]).join('');
}
