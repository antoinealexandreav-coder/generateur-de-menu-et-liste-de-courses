// Comprendre une phrase dictée : « lundi midi salade niçoise, lundi soir lasagnes »,
// « lasagnes dimanche soir et les restes lundi midi », « curry mardi soir »…
import { normaliser, JOURS, ajouterJours, jourSemaine, aujourdhui, capitaliser } from './util.js';

const MOMENTS = { midi: 'midi', dejeuner: 'midi', dej: 'midi', soir: 'soir', diner: 'soir' };
// Mots sans intérêt au début ou à la fin du nom d'un plat.
const VIDES = new Set(['et', 'puis', 'le', 'la', 'les', 'l', 'au', 'aux', 'a', 'pour', 'on', 'mange', 'mangera', 'manger',
  'fait', 'fera', 'ce', 'sera', 'c', 'est', 'du', 'de', 'des', 'd', 'un', 'une', 'alors', 'ensuite', 'avec', 'nous', 'je',
  'prevoit', 'prevu', 'il', 'y', 'aura', 'midi', 'soir', 'ou', 'en', 'apres', 'sur', 'virgule', 'point']);

function tokeniser(texte) {
  const res = [];
  const re = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*|[,;.!?\n]/gu;
  let m;
  while ((m = re.exec(texte))) res.push({ brut: m[0], n: normaliser(m[0]) });
  return res;
}

function jourDe(tok, suivant) {
  const n = tok.n;
  if (JOURS.includes(n)) return { jour: n };
  if (n === 'aujourd hui') return { date: 0 };
  if (n === 'demain') return { date: 1 };
  if (n === 'apres-demain' || n === 'apres demain') return { date: 2 };
  if (n === 'apres' && suivant && suivant.n === 'demain') return { date: 2, deux: true };
  return null;
}

/**
 * Découpe une dictée en repas.
 * @param {string} texte
 * @param {string} debut  date AAAA-MM-JJ du premier jour de la semaine
 * @returns {{repas: Array<{date:string|null, moment:string|null, plat:string, reste:boolean}>, incompris: string[]}}
 */
export function analyserDictee(texte, debut) {
  const toks = tokeniser(texte);
  // 1. Repérer les marqueurs (jour et/ou moment) et les mots entre eux.
  const elements = []; // {type:'marq', jour, moment} | {type:'mot', brut} | {type:'sep'}
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (/^[,;.!?\n]$/.test(t.brut)) { elements.push({ type: 'sep' }); continue; }
    const j = jourDe(t, toks[i + 1]);
    if (j) {
      if (j.deux) i++;
      const marq = { type: 'marq', ...j, moment: null };
      // moment juste après : « lundi midi », « lundi au déjeuner », « demain soir »
      let k = i + 1;
      if (toks[k] && ['au', 'a', 'le'].includes(toks[k].n) && toks[k + 1] && MOMENTS[toks[k + 1].n]) k++;
      if (toks[k] && MOMENTS[toks[k].n]) { marq.moment = MOMENTS[toks[k].n]; i = k; }
      elements.push(marq);
      continue;
    }
    if (MOMENTS[t.n]) {
      // moment seul, ou moment suivi du jour : « midi lundi », « ce soir »
      const s = toks[i + 1];
      const js = s && jourDe(s, toks[i + 2]);
      const prec = toks[i - 1];
      if (js) { elements.push({ type: 'marq', ...js, moment: MOMENTS[t.n] }); i += js.deux ? 2 : 1; }
      else if (prec && prec.n === 'ce') { elements.push({ type: 'marq', date: 0, moment: MOMENTS[t.n] }); }
      else elements.push({ type: 'marq', moment: MOMENTS[t.n], seul: true });
      continue;
    }
    elements.push({ type: 'mot', brut: t.brut, n: t.n });
  }

  // 2. Découper en propositions (séparées par la ponctuation). Dans chacune, le marqueur
  //    vient soit avant le plat (« lundi soir lasagnes ») soit après (« lasagnes lundi soir »).
  const segments = [];
  const incompris = [];
  let clause = [];
  const traiter = () => { decouper(clause, segments, incompris); clause = []; };
  for (const e of elements) { if (e.type === 'sep') traiter(); else clause.push(e); }
  traiter();

  // 4. Résoudre dates, restes et noms.
  const repas = [];
  let dernierJour = null, dernierPlat = null;
  for (const s of segments) {
    let { marq } = s;
    let date = null;
    if (marq.jour) date = dateDuJour(marq.jour, debut);
    else if (marq.date !== undefined) date = ajouterJours(aujourdhui(), marq.date);
    else if (marq.seul && dernierJour) date = dernierJour;
    if (date) dernierJour = date;

    let motsSeg = s.mots;
    const reste = motsSeg.some(m => m.n === 'reste' || m.n === 'restes');
    if (reste) motsSeg = motsSeg.filter(m => m.n !== 'reste' && m.n !== 'restes');
    let plat = nettoyer(motsSeg);
    if (reste && !plat) plat = dernierPlat || '';
    if (!plat) { incompris.push(texteMarq(marq)); continue; }
    if (!reste) dernierPlat = plat;
    repas.push({ date, moment: marq.moment, plat, reste });
  }
  return { repas, incompris };
}

function decouper(elements, segments, incompris) {
  const premier = elements.find(e => !(e.type === 'mot' && VIDES.has(e.n)));
  if (!premier) return;
  const marqueurDAbord = premier.type === 'marq';
  let mots = [];
  let enAttente = null;
  const fermer = (marq) => { segments.push({ marq, mots }); mots = []; };
  for (const e of elements) {
    if (e.type === 'mot') { mots.push(e); continue; }
    if (marqueurDAbord) {
      // « lundi soir lasagnes et les restes mardi midi » : les restes vont avec le marqueur qui suit.
      const k = mots.findIndex(m => m.n === 'reste' || m.n === 'restes');
      if (enAttente && k > 0 && aDesMots(mots.slice(0, k))) {
        let debutReste = k;
        while (debutReste > 0 && VIDES.has(mots[debutReste - 1].n)) debutReste--;
        const resteMots = mots.slice(debutReste);
        mots = mots.slice(0, debutReste);
        fermer(enAttente);
        mots = resteMots;
        fermer(e);
        enAttente = null;
        continue;
      }
      if (enAttente && aDesMots(mots)) { fermer(enAttente); enAttente = e; }
      else if (enAttente) { enAttente = fusionner(enAttente, e); mots = []; }
      else { enAttente = e; mots = []; }
    } else if (aDesMots(mots)) fermer(e);
    else if (segments.length) segments[segments.length - 1].marq = fusionner(segments[segments.length - 1].marq, e);
  }
  if (marqueurDAbord && enAttente) fermer(enAttente);
  else if (aDesMots(mots)) {
    // Des mots sans jour après le dernier marqueur : « … restes » ou un oubli.
    if (segments.length && mots.some(m => m.n === 'reste' || m.n === 'restes')) segments.push({ marq: segments[segments.length - 1].marq, mots });
    else incompris.push(nettoyer(mots));
  }
}

function aDesMots(mots) { return mots.some(m => !VIDES.has(m.n)); }
function fusionner(a, b) {
  return { type: 'marq', jour: a.jour || b.jour, date: a.date ?? b.date, moment: a.moment || b.moment, seul: a.seul && b.seul };
}
function nettoyer(mots) {
  let a = 0, b = mots.length;
  while (a < b && VIDES.has(mots[a].n)) a++;
  while (b > a && VIDES.has(mots[b - 1].n)) b--;
  let t = mots.slice(a, b).map(m => m.brut).join(' ');
  t = t.replace(/^(l|d)['’]/i, '');
  return capitaliser(t);
}
function texteMarq(m) {
  return [m.jour, m.date === 0 ? "aujourd'hui" : m.date === 1 ? 'demain' : '', m.moment].filter(Boolean).join(' ');
}

// La date d'un jour de la semaine dans la semaine commençant le `debut`.
export function dateDuJour(nomJour, debut) {
  for (let i = 0; i < 7; i++) {
    const d = ajouterJours(debut, i);
    if (jourSemaine(d) === nomJour) return d;
  }
  return null;
}

// « poulet, lait de coco et riz » → ['Poulet', 'Lait de coco', 'Riz']
export function analyserListe(texte) {
  return String(texte || '')
    .replace(/\bvirgules?\b/gi, ',')
    .split(/[,;\n]+|\s+et\s+|\s+puis\s+|\s+plus\s+/i)
    .map(s => s.trim().replace(/^(?:(?:du|de la|des|les|le|la|un|une|et)\s+|(?:de l['’]|l['’]|d['’])\s*)/i, '').replace(/[.!?]+$/, '').trim())
    .filter(Boolean)
    .map(capitaliser);
}
