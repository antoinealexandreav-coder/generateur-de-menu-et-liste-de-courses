import * as S from './store.js';
import { RAYONS, nomRayon, ordreRayon, devinerRayon, rayonReconnu, comparerArticles } from './rayons.js';
import { analyserDictee, analyserListe } from './parse.js';
import { cle, esc, capitaliser, ajouterJours, aujourdhui, libelleDate, idAleatoire, jourSemaine } from './util.js';

const VERSION_APPLI = 11;
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

const ui = {
  onglet: localStorage.getItem('courses:onglet') || 'menu',
  semaine: null,
  masquerCoches: localStorage.getItem('courses:masquer') === '1',
  rechercherPlat: '',
};

// ---------- Accès aux données ----------

const semaines = () => S.tous('semaines').sort((a, b) => a.debut.localeCompare(b.debut));
function semaineCourante() {
  const liste = semaines();
  if (!liste.length) return null;
  let s = ui.semaine && S.lire('semaines', ui.semaine);
  if (!s) {
    // La semaine qui contient aujourd'hui, sinon la plus récente.
    const auj = aujourdhui();
    s = liste.find(x => x.debut <= auj && auj <= ajouterJours(x.debut, 6)) || liste[liste.length - 1];
    ui.semaine = s.id;
  }
  return s;
}
const repasDe = sem => S.tous('repas').filter(r => r.semaine === sem.id);
const idRepas = (sem, date, moment) => `${sem}_${date}_${moment}`;
const nomPlat = id => (S.lire('plats', id) || {}).nom || id;

function infoIngredient(id) {
  return S.lire('ingredients', id) || S.lire('produits', id) || { nom: capitaliser(id.replace(/-/g, ' ')), rayon: devinerRayon(id) };
}

// Assure qu'un ingrédient existe dans la base ; renvoie son identifiant.
function garantirIngredient(nom, rayon) {
  const id = cle(nom);
  if (!id) return null;
  const ex = S.lire('ingredients', id);
  const manuel = !!rayon && rayon !== devinerRayon(nom);
  if (!ex) S.ecrire('ingredients', id, { nom: capitaliser(nom), rayon: rayon || devinerRayon(nom), ...(manuel ? { rayonManuel: true } : {}) });
  else if (rayon && ex.rayon !== rayon) S.modifier('ingredients', id, { rayon, rayonManuel: true });
  return id;
}

function garantirPlat(nom) {
  const id = cle(nom);
  if (!S.lire('plats', id)) S.ecrire('plats', id, { nom: capitaliser(nom), ingredients: [] });
  return id;
}

// La liste de courses de la semaine, calculée à partir du menu et des autres produits.
function listeCourses(sem) {
  const articles = new Map();
  const ajouter = (id, info, pour) => {
    if (!articles.has(id)) articles.set(id, { id, nom: info.nom, rayon: info.rayon, pour: new Set() });
    if (pour) articles.get(id).pour.add(pour);
  };
  for (const r of repasDe(sem)) {
    if (r.reste) continue;
    const p = S.lire('plats', r.plat);
    if (!p) continue;
    for (const ing of p.ingredients || []) ajouter(ing, infoIngredient(ing), p.nom);
  }
  for (const e of S.tous('extras')) {
    if (e.semaine !== sem.id) continue;
    const info = S.lire('produits', e.produit) || S.lire('ingredients', e.produit);
    if (info) ajouter(e.produit, info, null);
  }
  for (const a of articles.values()) {
    const st = S.lire('etats', `${sem.id}__${a.id}`);
    a.etat = st ? st.etat : null;
  }
  return [...articles.values()].sort(comparerArticles);
}

// ---------- Rendu ----------

function rendre() {
  const actif = document.activeElement;
  const focusId = actif && actif.id && !actif.closest('dialog') ? actif.id : null;
  const sel = focusId && 'selectionStart' in actif ? [actif.selectionStart, actif.selectionEnd] : null;

  $$('nav button').forEach(b => b.classList.toggle('actif', b.dataset.onglet === ui.onglet));
  rendreStatut();
  const main = $('main');
  const html = { menu: vueMenu, courses: vueCourses, plats: vuePlats, produits: vueProduits, partage: vuePartage }[ui.onglet]();
  main.innerHTML = html;
  ({ menu: brancherMenu, courses: brancherCourses, plats: brancherPlats, produits: brancherProduits, partage: brancherPartage })[ui.onglet]();

  if (focusId) {
    const el = document.getElementById(focusId);
    if (el) { el.focus(); if (sel) try { el.setSelectionRange(...sel); } catch { /* */ } }
  }
}

function rendreStatut() {
  const st = S.getStatut();
  const el = $('#statut');
  let txt, cls;
  if (st.mode === 'local') { txt = 'Sur ce téléphone'; cls = 'local'; }
  else if (st.erreur) { txt = 'Erreur de synchro'; cls = 'erreur'; }
  else if (!st.connecte) { txt = 'Hors ligne'; cls = 'horsligne'; }
  else if (st.enAttente) { txt = 'Envoi…'; cls = 'attente'; }
  else { txt = 'Synchronisé'; cls = 'ok'; }
  el.className = 'statut ' + cls;
  el.textContent = txt;
  el.title = st.erreur || '';
}

function barreSemaine(sem) {
  const liste = semaines();
  const i = liste.findIndex(s => s.id === sem.id);
  return `<div class="semaine">
    <button class="icone" data-sem="${esc(i > 0 ? liste[i - 1].id : '')}" ${i > 0 ? '' : 'disabled'} aria-label="Semaine précédente">‹</button>
    <div class="titre-sem">Semaine du ${esc(libelleDate(sem.debut))}<small>au ${esc(libelleDate(ajouterJours(sem.debut, 6)))}</small></div>
    <button class="icone" data-sem="${esc(i < liste.length - 1 ? liste[i + 1].id : '')}" ${i < liste.length - 1 ? '' : 'disabled'} aria-label="Semaine suivante">›</button>
  </div>`;
}

function brancherSemaine() {
  $$('[data-sem]').forEach(b => b.onclick = () => { if (b.dataset.sem) { ui.semaine = b.dataset.sem; rendre(); } });
}

// ----- Menu -----

function vueMenu() {
  const sem = semaineCourante();
  if (!sem) {
    return `<section class="carte vide">
      <h2>Votre première semaine</h2>
      <p>Choisissez le premier jour du menu. Il peut changer chaque semaine selon vos emplois du temps.</p>
      <label>Premier jour <input type="date" id="debut-sem" value="${aujourdhui()}"></label>
      <button class="principal" id="creer-sem">Commencer la semaine</button>
    </section>`;
  }
  const repas = repasDe(sem);
  const parCase = new Map(repas.map(r => [`${r.date}_${r.moment}`, r]));
  let jours = '';
  for (let i = 0; i < 7; i++) {
    const d = ajouterJours(sem.debut, i);
    const caseRepas = m => {
      const r = parCase.get(`${d}_${m}`);
      if (!r) return `<button class="case libre" data-case="${esc(d)}|${esc(m)}"><span class="moment">${m === 'midi' ? 'Midi' : 'Soir'}</span><span class="plat">+ Ajouter</span></button>`;
      const p = S.lire('plats', r.plat);
      const manque = !r.reste && p && !(p.ingredients || []).length;
      return `<button class="case" data-case="${esc(d)}|${esc(m)}"><span class="moment">${m === 'midi' ? 'Midi' : 'Soir'}</span>
        <span class="plat">${r.reste ? '<span class="reste">Restes :</span> ' : ''}${esc(nomPlat(r.plat))}${manque ? ' <span class="alerte" title="Ingrédients à compléter">⚠</span>' : ''}</span></button>`;
    };
    jours += `<div class="jour ${d === aujourdhui() ? 'auj' : ''}"><h3>${esc(libelleDate(d))}</h3>${caseRepas('midi')}${caseRepas('soir')}</div>`;
  }
  const nbRepas = repas.length;
  return `${barreSemaine(sem)}
  <section class="carte dictee">
    <label for="dictee">Dictez vos plats avec le jour et le repas</label>
    <div class="saisie">
      <textarea id="dictee" rows="2" placeholder="Ex. : lundi soir lasagnes, et les restes mardi midi">${esc(ui.dictee || '')}</textarea>
      <button class="micro" data-micro="dictee" aria-label="Dicter">🎤</button>
    </div>
    <button class="principal" id="analyser">Ajouter au menu</button>
  </section>
  <div class="jours">${jours}</div>
  <div class="actions-bas">
    <span class="discret">${nbRepas} / 14 repas prévus</span>
    <button id="nouvelle-sem">+ Nouvelle semaine</button>
  </div>
  <button class="principal large" id="vers-courses">Voir la liste de courses →</button>
  <button class="large" id="mes-listes">🗂 Mes listes</button>`;
}

function brancherMenu() {
  brancherSemaine();
  const creer = $('#creer-sem');
  if (creer) { creer.onclick = () => creerSemaine($('#debut-sem').value); return; }
  brancherMicros();
  $('#dictee').oninput = e => { ui.dictee = e.target.value; };
  $('#analyser').onclick = () => traiterDictee($('#dictee').value);
  $$('[data-case]').forEach(b => b.onclick = () => { const [d, m] = b.dataset.case.split('|'); editerCase(d, m); });
  $('#nouvelle-sem').onclick = dialogueNouvelleSemaine;
  $('#vers-courses').onclick = () => changerOnglet('courses');
  $('#mes-listes').onclick = dialogueMesListes;
}

function creerSemaine(debut) {
  if (!debut) return;
  if (!S.lire('semaines', debut)) S.ecrire('semaines', debut, { debut, creeLe: Date.now() });
  ui.semaine = debut;
  changerOnglet('menu');
}

// Toutes les semaines, de la plus récente à la plus ancienne ; toucher une semaine l'ouvre dans le Menu.
async function dialogueMesListes() {
  const auj = aujourdhui();
  const liste = semaines().reverse();
  const tousRepas = S.tous('repas');
  const lignes = liste.map(sem => {
    const fin = ajouterJours(sem.debut, 6);
    const repas = tousRepas.filter(r => r.semaine === sem.id).sort((a, b) => a.date.localeCompare(b.date) || (a.moment === 'midi' ? -1 : 1));
    const plats = [...new Set(repas.filter(r => !r.reste).map(r => nomPlat(r.plat)))];
    const apercu = plats.slice(0, 4).join(', ') + (plats.length > 4 ? `… (+${plats.length - 4})` : '');
    const etiquette = sem.debut <= auj && auj <= fin ? '<span class="etiquette">en cours</span>'
      : sem.debut > auj ? '<span class="etiquette avenir">à venir</span>' : '';
    return `<button class="semaine-liste ${sem.id === ui.semaine ? 'affichee' : ''}" value="sem:${esc(sem.id)}">
      <span class="titre">Semaine du ${esc(libelleDate(sem.debut))} ${etiquette}</span>
      <small>au ${esc(libelleDate(fin))} · ${repas.length} repas</small>
      <span class="apercu">${plats.length ? esc(apercu) : 'Aucun plat'}</span>
    </button>`;
  }).join('');
  const res = await dialogue(`<h2>Mes listes</h2>
    ${liste.length ? `<div class="semaines-liste">${lignes}</div>` : '<p class="discret">Aucune semaine pour l’instant.</p>'}
    <div class="boutons"><button value="annuler">Fermer</button></div>`);
  if (!res || !res.bouton.startsWith('sem:')) return;
  const id = res.bouton.slice(4);
  if (!S.lire('semaines', id)) return;
  ui.semaine = id;
  changerOnglet('menu');
}

async function dialogueNouvelleSemaine() {
  const liste = semaines();
  const derniere = liste[liste.length - 1];
  let proposee = derniere ? ajouterJours(derniere.debut, 7) : aujourdhui();
  const res = await dialogue(`<h2>Nouvelle semaine</h2>
    <p>Quel est le premier jour du menu ?</p>
    <label>Premier jour <input type="date" name="debut" value="${proposee}"></label>
    <div class="boutons"><button value="annuler">Annuler</button><button class="principal" value="ok">Créer</button></div>`);
  if (res && res.bouton === 'ok') creerSemaine(res.form.debut);
}

// Traiter ce qui a été dicté (ou tapé) dans la zone du menu.
async function traiterDictee(texte) {
  const sem = semaineCourante();
  if (!texte.trim()) { toast('Dictez ou tapez d’abord un plat.'); return; }
  const { repas, incompris } = analyserDictee(texte, sem.debut);
  if (!repas.length) {
    toast('Je n’ai pas compris. Dites le jour, le repas et le plat : « mardi soir curry ».');
    return;
  }
  const lignes = repas.map((r, i) => ligneConfirmation(sem, r, i)).join('');
  const res = await dialogue(`<h2>J’ai compris</h2>
    <div class="confirmations">${lignes}</div>
    ${incompris.length ? `<p class="avert">Pas compris : « ${esc(incompris.join(' », « '))} ». Ajoutez le jour et le repas.</p>` : ''}
    <datalist id="liste-plats">${S.tous('plats').map(p => `<option value="${esc(p.nom)}">`).join('')}</datalist>
    <div class="boutons"><button value="annuler">Annuler</button><button class="principal" value="ok">Valider</button></div>`,
  dlg => {
    $$('.retirer-ligne', dlg).forEach(b => b.onclick = e => { e.preventDefault(); b.closest('.ligne-conf').remove(); });
  });
  if (!res || res.bouton !== 'ok') return;

  const aCompleter = [];
  for (const ligne of res.lignes) {
    const nom = ligne.plat.trim();
    if (!nom || !ligne.date || !ligne.moment) continue;
    const nouveau = !S.lire('plats', cle(nom));
    const platId = garantirPlat(nom);
    S.ecrire('repas', idRepas(sem.id, ligne.date, ligne.moment), { semaine: sem.id, date: ligne.date, moment: ligne.moment, plat: platId, reste: ligne.reste });
    if (nouveau && !ligne.reste && !aCompleter.includes(platId)) aCompleter.push(platId);
  }
  ui.dictee = '';
  rendre();
  for (const id of aCompleter) await dialogueIngredients(id, true);
}

function ligneConfirmation(sem, r, i) {
  const optJours = Array.from({ length: 7 }, (_, k) => {
    const d = ajouterJours(sem.debut, k);
    return `<option value="${d}" ${d === r.date ? 'selected' : ''}>${esc(libelleDate(d))}</option>`;
  }).join('');
  const existant = r.date && r.moment && S.lire('repas', idRepas(sem.id, r.date, r.moment));
  return `<div class="ligne-conf" data-ligne="${esc(i)}">
    <div class="ligne-haut">
      <select name="date">${r.date ? '' : '<option value="">Jour ?</option>'}${optJours}</select>
      <select name="moment">${r.moment ? '' : '<option value="">Repas ?</option>'}
        <option value="midi" ${r.moment === 'midi' ? 'selected' : ''}>Midi</option>
        <option value="soir" ${r.moment === 'soir' ? 'selected' : ''}>Soir</option></select>
      <button class="icone retirer-ligne" aria-label="Retirer">×</button>
    </div>
    <input name="plat" list="liste-plats" value="${esc(r.plat)}">
    <label class="case-a-cocher"><input type="checkbox" name="reste" ${r.reste ? 'checked' : ''}> Ce sont des restes</label>
    ${existant ? `<p class="avert">Remplace « ${esc(nomPlat(existant.plat))} »</p>` : ''}
    ${!r.reste && !S.lire('plats', cle(r.plat)) ? '<p class="info">Nouveau plat : je vous demanderai ses ingrédients.</p>' : ''}
  </div>`;
}

async function editerCase(date, moment) {
  const sem = semaineCourante();
  const id = idRepas(sem.id, date, moment);
  const r = S.lire('repas', id);
  const res = await dialogue(`<h2>${esc(libelleDate(date))} · ${moment === 'midi' ? 'Midi' : 'Soir'}</h2>
    <div class="saisie">
      <input name="plat" id="plat-case" list="liste-plats" placeholder="Nom du plat" value="${esc(r ? nomPlat(r.plat) : '')}">
      <button class="micro" data-micro="plat-case" aria-label="Dicter">🎤</button>
    </div>
    <datalist id="liste-plats">${S.tous('plats').map(p => `<option value="${esc(p.nom)}">`).join('')}</datalist>
    <label class="case-a-cocher"><input type="checkbox" name="reste" ${r && r.reste ? 'checked' : ''}> Ce sont des restes</label>
    <div class="boutons">${r ? '<button value="supprimer" class="danger">Vider</button>' : ''}<button value="annuler">Annuler</button><button class="principal" value="ok">Enregistrer</button></div>`,
  dlg => brancherMicros(dlg));
  if (!res) return;
  if (res.bouton === 'supprimer') { S.supprimer('repas', id); return; }
  if (res.bouton !== 'ok' || !res.form.plat.trim()) return;
  const nouveau = !S.lire('plats', cle(res.form.plat));
  const platId = garantirPlat(res.form.plat);
  S.ecrire('repas', id, { semaine: sem.id, date, moment, plat: platId, reste: !!res.form.reste });
  if (nouveau && !res.form.reste) await dialogueIngredients(platId, true);
}

// Demander (ou modifier) les ingrédients d'un plat.
async function dialogueIngredients(platId, nouveau = false) {
  const p = S.lire('plats', platId);
  if (!p) return;
  const r1 = await dialogue(`<h2>Ingrédients de « ${esc(p.nom)} »</h2>
    <p class="discret">${nouveau ? 'Nouveau plat ! ' : ''}Dictez les ingrédients, séparés par « virgule » ou « et ». Je m’en souviendrai la prochaine fois.</p>
    <div class="saisie">
      <textarea name="ingredients" id="ing-texte" rows="3" placeholder="Ex. : poulet, lait de coco, curry, riz et oignons"></textarea>
      <button class="micro" data-micro="ing-texte" aria-label="Dicter">🎤</button>
    </div>
    <div class="boutons"><button value="annuler">Plus tard</button><button class="principal" value="ok">Suivant</button></div>`,
  dlg => brancherMicros(dlg));
  if (!r1 || r1.bouton !== 'ok') return;
  const noms = analyserListe(r1.form.ingredients);
  if (!noms.length) return;
  await dialogueRayons(platId, noms);
}

async function dialogueRayons(platId, noms) {
  const p = S.lire('plats', platId);
  const lignes = noms.map((nom, i) => {
    const ex = S.lire('ingredients', cle(nom)) || S.lire('produits', cle(nom));
    const rayon = ex ? ex.rayon : devinerRayon(nom);
    return `<div class="ligne-rayon"><span>${esc(ex ? ex.nom : nom)}</span>${selectRayon(`rayon-${i}`, rayon)}</div>`;
  }).join('');
  const r = await dialogue(`<h2>Vérifiez les rayons</h2>
    <p class="discret">Pour « ${esc(p.nom)} ». Changez un rayon si je me suis trompé.</p>
    <div class="lignes-rayons">${lignes}</div>
    <div class="boutons"><button value="annuler">Annuler</button><button class="principal" value="ok">Enregistrer</button></div>`);
  if (!r || r.bouton !== 'ok') return;
  const ids = [...(p.ingredients || [])];
  noms.forEach((nom, i) => {
    const id = garantirIngredient(nom, r.form[`rayon-${i}`]);
    if (id && !ids.includes(id)) ids.push(id);
  });
  S.modifier('plats', platId, { ingredients: ids });
  toast(`« ${p.nom} » enregistré avec ${ids.length} ingrédient${ids.length > 1 ? 's' : ''}.`);
}

function selectRayon(nom, valeur) {
  return `<select name="${nom}">${RAYONS.map(r => `<option value="${r.id}" ${r.id === valeur ? 'selected' : ''}>${esc(r.nom)}</option>`).join('')}</select>`;
}

// ----- Courses -----

function vueCourses() {
  const sem = semaineCourante();
  if (!sem) return `<section class="carte vide"><p>Commencez d’abord une semaine dans l’onglet Menu.</p></section>`;
  const articles = listeCourses(sem);
  const actifs = articles.filter(a => a.etat !== 'retire');
  const coches = actifs.filter(a => a.etat === 'coche').length;
  const retires = articles.filter(a => a.etat === 'retire');

  const nbExtras = S.tous('extras').filter(e => e.semaine === sem.id && S.lire('produits', e.produit)).length;

  let groupes = '';
  for (const r of RAYONS) {
    let items = actifs.filter(a => a.rayon === r.id);
    if (!items.length) continue;
    items = [...items.filter(a => a.etat !== 'coche'), ...items.filter(a => a.etat === 'coche')];
    const visibles = ui.masquerCoches ? items.filter(a => a.etat !== 'coche') : items;
    const restants = items.filter(a => a.etat !== 'coche').length;
    groupes += `<section class="rayon ${restants ? '' : 'fini'}"><h3>${esc(r.nom)} <small>${restants ? restants : '✓'}</small></h3>
      ${visibles.map(a => `<div class="article ${a.etat === 'coche' ? 'coche' : ''}">
        <button class="cocher" data-cocher="${esc(a.id)}" aria-label="Cocher ${esc(a.nom)}"><span class="boite">${a.etat === 'coche' ? '✓' : ''}</span>
          <span class="nom">${esc(a.nom)}${a.pour.size ? `<small>${esc([...a.pour].join(', '))}</small>` : ''}</span></button>
        <button class="icone plus" data-article="${esc(a.id)}" aria-label="Options">⋯</button>
      </div>`).join('')}</section>`;
  }

  return `${barreSemaine(sem)}
  <button class="btn-autres" id="autres-produits"><span class="ico">🧺</span>
    <span class="txt"><strong>Autres produits ${nbExtras ? `<span class="pastille">${nbExtras}</span>` : ''}</strong>
    <small>Hygiène, animalerie, entretien… Touchez pour parcourir les rayons</small></span><span class="fl">›</span></button>
  <div class="saisie ajout-article">
    <input id="nouvel-article" placeholder="Ajouter un article…" value="${esc(ui.nouvelArticle || '')}">
    <button class="micro" data-micro="nouvel-article" aria-label="Dicter">🎤</button>
    <button class="principal" id="ajouter-article">+</button>
  </div>
  <div class="progression"><div data-pourcent="${actifs.length ? Math.round(100 * coches / actifs.length) : 0}"></div></div>
  <div class="actions-bas">
    <span class="discret">${coches} / ${actifs.length} dans le panier</span>
    <label class="case-a-cocher"><input type="checkbox" id="masquer" ${ui.masquerCoches ? 'checked' : ''}> Masquer cochés</label>
  </div>
  ${groupes || '<section class="carte vide"><p>La liste est vide. Ajoutez des plats au menu ou des produits.</p></section>'}
  ${retires.length ? `<details class="retires"><summary>Déjà à la maison (${retires.length})</summary>
    ${retires.map(a => `<div class="article"><span class="nom">${esc(a.nom)}</span><button data-remettre="${esc(a.id)}">Remettre</button></div>`).join('')}</details>` : ''}
  ${coches ? '<button class="large" id="tout-decocher">Tout décocher</button>' : ''}`;
}

function brancherCourses() {
  const sem = semaineCourante();
  if (!sem) return;
  brancherSemaine();
  brancherMicros();
  const barre = $('[data-pourcent]');
  if (barre) barre.style.width = `${Number(barre.dataset.pourcent) || 0}%`;
  $('#autres-produits').onclick = () => parcoursAutresProduits(sem);
  $$('[data-cocher]').forEach(b => b.onclick = () => {
    const id = `${sem.id}__${b.dataset.cocher}`;
    const st = S.lire('etats', id);
    if (st && st.etat === 'coche') S.supprimer('etats', id);
    else S.ecrire('etats', id, { semaine: sem.id, article: b.dataset.cocher, etat: 'coche' });
    if (navigator.vibrate) navigator.vibrate(10);
  });
  $$('[data-remettre]').forEach(b => b.onclick = () => S.supprimer('etats', `${sem.id}__${b.dataset.remettre}`));
  $$('[data-article]').forEach(b => b.onclick = () => optionsArticle(sem, b.dataset.article));
  $('#masquer').onchange = e => { ui.masquerCoches = e.target.checked; localStorage.setItem('courses:masquer', ui.masquerCoches ? '1' : '0'); rendre(); };
  const champ = $('#nouvel-article');
  champ.oninput = () => { ui.nouvelArticle = champ.value; };
  const ajouter = () => {
    const noms = analyserListe(champ.value);
    for (const nom of noms) {
      const id = cle(nom);
      if (!S.lire('produits', id)) {
        const ing = S.lire('ingredients', id);
        S.ecrire('produits', id, { nom: ing ? ing.nom : nom, rayon: ing ? ing.rayon : devinerRayon(nom) });
      }
      S.ecrire('extras', `${sem.id}__${id}`, { semaine: sem.id, produit: id });
      S.supprimer('etats', `${sem.id}__${id}`);
    }
    ui.nouvelArticle = '';
    if (noms.length) toast(`Ajouté : ${noms.join(', ')}`);
  };
  $('#ajouter-article').onclick = ajouter;
  champ.onkeydown = e => { if (e.key === 'Enter') ajouter(); };
  const td = $('#tout-decocher');
  if (td) td.onclick = () => {
    if (!confirm('Décocher tous les articles ?')) return;
    for (const e of S.tous('etats')) if (e.semaine === sem.id && e.etat === 'coche') S.supprimer('etats', e.id);
  };
}

// ---------- Autres produits : parcours rayon par rayon ----------
// Les choix restent dans la fenêtre jusqu'à « Terminer » ; « Fermer » ou Échap n'enregistre rien
// (sauf les nouveaux produits créés, gardés dans la base pour les semaines suivantes).
function parcoursAutresProduits(sem) {
  const choisis = new Set(S.tous('extras').filter(e => e.semaine === sem.id).map(e => e.produit).filter(id => S.lire('produits', id)));
  const etapes = RAYONS.filter(r => S.tous('produits').some(p => p.rayon === r.id)).map(r => r.id);
  if (!etapes.length) {
    toast('Aucun produit enregistré : ajoutez-en dans l’onglet Produits.', 4000);
    changerOnglet('produits');
    return;
  }
  let i = 0;

  const dlg = document.createElement('dialog');
  dlg.className = 'parcours';
  document.body.appendChild(dlg);
  dlg.addEventListener('close', () => dlg.parentNode && dlg.parentNode.removeChild(dlg));

  const barres = () => etapes.map((_, k) => `<span class="${k < i ? 'fait' : k === i ? 'ici' : ''}"></span>`).join('');
  const afficher = () => {
    if (i < etapes.length) afficherRayon(); else afficherResume();
    dlg.scrollTop = 0;
  };

  const afficherRayon = () => {
    const r = RAYONS.find(x => x.id === etapes[i]);
    const produits = S.tous('produits').filter(p => p.rayon === r.id).sort(comparerArticles);
    dlg.innerHTML = `<h2>Autres produits</h2>
      <p class="sur">Rayon ${i + 1} sur ${etapes.length}</p><div class="etapes">${barres()}</div>
      <h3 class="nom-rayon">${r.icone} ${esc(r.nom)}</h3>
      <div class="choix-liste">${produits.map(p => `<button class="choix ${choisis.has(p.id) ? 'oui' : ''}" data-choix="${esc(p.id)}" aria-pressed="${choisis.has(p.id)}">
        <span class="boite">${choisis.has(p.id) ? '✓' : ''}</span><span class="nom">${esc(p.nom)}</span></button>`).join('')}</div>
      <div class="saisie">
        <input id="parcours-ajout" placeholder="+ Ajouter un produit dans ce rayon">
        <button class="micro" data-micro="parcours-ajout" aria-label="Dicter">🎤</button>
        <button class="principal" id="parcours-plus" aria-label="Ajouter">+</button>
      </div>
      <div class="nav-etapes">
        <button id="parcours-prec">${i === 0 ? 'Fermer' : '‹ Précédent'}</button>
        <button class="principal" id="parcours-suiv">${i === etapes.length - 1 ? 'Voir le résumé ›' : 'Suivant ›'}</button>
      </div>`;
    $$('[data-choix]', dlg).forEach(b => b.onclick = () => {
      const id = b.dataset.choix;
      if (choisis.has(id)) choisis.delete(id); else choisis.add(id);
      const oui = choisis.has(id);
      b.classList.toggle('oui', oui);
      b.setAttribute('aria-pressed', String(oui));
      b.querySelector('.boite').textContent = oui ? '✓' : '';
      if (navigator.vibrate) navigator.vibrate(10);
    });
    const champ = $('#parcours-ajout', dlg);
    const ajouter = () => {
      for (const nom of analyserListe(champ.value)) {
        const id = cle(nom);
        if (!id) continue;
        if (!S.lire('produits', id)) {
          S.ecrire('produits', id, { nom, rayon: r.id, ...(devinerRayon(nom) !== r.id ? { rayonManuel: true } : {}) });
        }
        choisis.add(id);
      }
      afficherRayon();
      $('#parcours-ajout', dlg).focus();
    };
    $('#parcours-plus', dlg).onclick = ajouter;
    champ.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ajouter(); } };
    brancherMicros(dlg);
    $('#parcours-prec', dlg).onclick = () => { if (i === 0) dlg.close(); else { i--; afficher(); } };
    $('#parcours-suiv', dlg).onclick = () => { i++; afficher(); };
  };

  const afficherResume = () => {
    const parRayon = RAYONS
      .map(r => ({ r, noms: S.tous('produits').filter(p => p.rayon === r.id && choisis.has(p.id)).sort(comparerArticles).map(p => p.nom) }))
      .filter(x => x.noms.length);
    const n = parRayon.reduce((t, x) => t + x.noms.length, 0);
    dlg.innerHTML = `<h2>Autres produits</h2>
      <p class="sur">Résumé</p><div class="etapes">${barres()}</div>
      <h3 class="nom-rayon">${n ? `✓ ${n} produit${n > 1 ? 's' : ''} ajouté${n > 1 ? 's' : ''}` : 'Aucun produit choisi'}</h3>
      ${parRayon.map(x => `<div class="recap-rayon">${esc(x.r.nom)}</div><div class="recap-item">${x.noms.map(esc).join(' · ')}</div>`).join('')}
      <div class="nav-etapes">
        <button id="parcours-prec">‹ Précédent</button>
        <button class="principal" id="parcours-fin">Terminer ✓</button>
      </div>`;
    $('#parcours-prec', dlg).onclick = () => { i--; afficher(); };
    $('#parcours-fin', dlg).onclick = () => {
      for (const p of S.tous('produits')) {
        const id = `${sem.id}__${p.id}`;
        const existe = !!S.lire('extras', id);
        if (choisis.has(p.id) && !existe) { S.ecrire('extras', id, { semaine: sem.id, produit: p.id }); S.supprimer('etats', id); }
        else if (!choisis.has(p.id) && existe) S.supprimer('extras', id);
      }
      dlg.close();
      toast(n ? 'Liste mise à jour ✓' : 'Aucun autre produit cette semaine.');
    };
  };

  afficher();
  dlg.showModal();
}

async function optionsArticle(sem, articleId) {
  const a = listeCourses(sem).find(x => x.id === articleId);
  if (!a) return;
  const estExtra = !!S.lire('extras', `${sem.id}__${articleId}`);
  const res = await dialogue(`<h2>${esc(a.nom)}</h2>
    ${a.pour.size ? `<p class="discret">Pour : ${esc([...a.pour].join(', '))}</p>` : ''}
    <label>Rayon ${selectRayon('rayon', a.rayon)}</label>
    <div class="boutons colonne">
      <button class="principal" value="ok">Enregistrer le rayon</button>
      ${a.pour.size ? '<button value="retirer">On en a déjà à la maison</button>' : ''}
      ${estExtra ? '<button value="enlever">Enlever de la liste</button>' : ''}
      <button value="annuler">Fermer</button>
    </div>`);
  if (!res) return;
  if (res.bouton === 'ok') {
    if (S.lire('ingredients', articleId)) S.modifier('ingredients', articleId, { rayon: res.form.rayon, rayonManuel: true });
    if (S.lire('produits', articleId)) S.modifier('produits', articleId, { rayon: res.form.rayon, rayonManuel: true });
  } else if (res.bouton === 'retirer') {
    S.ecrire('etats', `${sem.id}__${articleId}`, { semaine: sem.id, article: articleId, etat: 'retire' });
  } else if (res.bouton === 'enlever') {
    S.supprimer('extras', `${sem.id}__${articleId}`);
    if (!a.pour.size) S.supprimer('etats', `${sem.id}__${articleId}`);
  }
}

// ----- Plats -----

function vuePlats() {
  const compte = new Map();
  for (const r of S.tous('repas')) if (!r.reste) compte.set(r.plat, (compte.get(r.plat) || 0) + 1);
  const q = cle(ui.rechercherPlat || '');
  const plats = S.tous('plats')
    .filter(p => !q || p.id.includes(q))
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  return `<div class="saisie">
      <input id="recherche-plat" placeholder="Rechercher un plat…" value="${esc(ui.rechercherPlat || '')}">
      <button class="principal" id="nouveau-plat">+ Plat</button>
    </div>
    <p class="discret">${S.tous('plats').length} plats dans votre carnet.</p>
    ${plats.map(p => {
      const ings = (p.ingredients || []).map(i => infoIngredient(i).nom);
      const n = compte.get(p.id) || 0;
      return `<button class="carte plat-ligne" data-plat="${esc(p.id)}">
        <strong>${esc(p.nom)}</strong> <small class="discret">${n ? `servi ${n} fois` : 'jamais servi'}</small>
        <span class="${ings.length ? 'ings' : 'alerte'}">${ings.length ? esc(ings.join(', ')) : '⚠ Ingrédients à compléter'}</span>
      </button>`;
    }).join('') || '<section class="carte vide"><p>Aucun plat pour l’instant. Ils s’ajoutent tout seuls quand vous dictez le menu.</p></section>'}`;
}

function brancherPlats() {
  const r = $('#recherche-plat');
  r.oninput = () => { ui.rechercherPlat = r.value; rendre(); };
  $('#nouveau-plat').onclick = async () => {
    const res = await dialogue(`<h2>Nouveau plat</h2><input name="nom" placeholder="Nom du plat">
      <div class="boutons"><button value="annuler">Annuler</button><button class="principal" value="ok">Suivant</button></div>`);
    if (!res || res.bouton !== 'ok' || !res.form.nom.trim()) return;
    const id = garantirPlat(res.form.nom);
    await dialogueIngredients(id, true);
  };
  $$('[data-plat]').forEach(b => b.onclick = () => editerPlat(b.dataset.plat));
}

async function editerPlat(platId) {
  const p = S.lire('plats', platId);
  if (!p) return;
  const ings = (p.ingredients || []).map(id => ({ id, ...infoIngredient(id) }));
  const res = await dialogue(`<h2>Modifier le plat</h2>
    <label>Nom <input name="nom" value="${esc(p.nom)}"></label>
    <h3>Ingrédients</h3>
    <div class="lignes-rayons">
      ${ings.map((i, k) => `<div class="ligne-rayon" data-ligne-ing="${esc(k)}"><span>${esc(i.nom)}</span>${selectRayon(`rayon-${k}`, i.rayon)}
        <button class="icone retirer-ing" aria-label="Retirer">×</button><input type="hidden" name="garder-${k}" value="1"></div>`).join('') || '<p class="discret">Aucun ingrédient.</p>'}
    </div>
    <label>Ajouter des ingrédients
      <div class="saisie"><textarea name="ajout" id="ing-ajout" rows="2" placeholder="Ex. : crème, lardons et oignons"></textarea>
      <button class="micro" data-micro="ing-ajout" aria-label="Dicter">🎤</button></div></label>
    <div class="boutons"><button value="supprimer" class="danger">Supprimer</button><button value="annuler">Annuler</button><button class="principal" value="ok">Enregistrer</button></div>`,
  dlg => {
    brancherMicros(dlg);
    $$('.retirer-ing', dlg).forEach(b => b.onclick = e => { e.preventDefault(); const l = b.closest('.ligne-rayon'); l.querySelector('input[type=hidden]').value = '0'; l.style.display = 'none'; });
  });
  if (!res) return;
  if (res.bouton === 'supprimer') {
    if (confirm(`Supprimer « ${p.nom} » du carnet ? Il restera dans les anciens menus.`)) S.supprimer('plats', platId);
    return;
  }
  if (res.bouton !== 'ok') return;
  const garder = [];
  ings.forEach((i, k) => {
    if (res.form[`garder-${k}`] !== '1') return;
    if (S.lire('ingredients', i.id) && res.form[`rayon-${k}`] !== i.rayon) S.modifier('ingredients', i.id, { rayon: res.form[`rayon-${k}`], rayonManuel: true });
    garder.push(i.id);
  });
  S.modifier('plats', platId, { nom: capitaliser(res.form.nom.trim() || p.nom), ingredients: garder });
  const nouveaux = analyserListe(res.form.ajout);
  if (nouveaux.length) await dialogueRayons(platId, nouveaux);
}

// ----- Produits (hors menu) -----

function vueProduits() {
  const produits = S.tous('produits');
  let html = `<p class="discret">Les produits hors repas (hygiène, ménage…). Ils vous sont proposés à chaque liste de courses.</p>
    <div class="saisie">
      <input id="nouveau-produit" placeholder="Nouveau produit…">
      <button class="micro" data-micro="nouveau-produit" aria-label="Dicter">🎤</button>
      <button class="principal" id="ajouter-produit">+</button>
    </div>
    <button class="large" id="verifier-rayons">Vérifier les rayons de tous les articles</button>`;
  for (const r of RAYONS) {
    const items = produits.filter(p => p.rayon === r.id).sort(comparerArticles);
    if (!items.length) continue;
    html += `<section class="rayon"><h3>${esc(r.nom)}</h3>${items.map(p => `<div class="article produit">
      <span class="nom">${esc(p.nom)}</span>${selectRayon('r', p.rayon).replace('<select', `<select data-rayon-produit="${esc(p.id)}"`)}
      <button class="icone" data-suppr-produit="${esc(p.id)}" aria-label="Supprimer">🗑</button></div>`).join('')}</section>`;
  }
  return html;
}

function brancherProduits() {
  brancherMicros();
  const champ = $('#nouveau-produit');
  const ajouter = () => {
    for (const nom of analyserListe(champ.value)) {
      const id = cle(nom);
      if (!S.lire('produits', id)) S.ecrire('produits', id, { nom, rayon: devinerRayon(nom) });
    }
    champ.value = '';
  };
  $('#ajouter-produit').onclick = ajouter;
  $('#verifier-rayons').onclick = () => verifierRayons(true);
  champ.onkeydown = e => { if (e.key === 'Enter') ajouter(); };
  $$('[data-rayon-produit]').forEach(s => s.onchange = () => S.modifier('produits', s.dataset.rayonProduit, { rayon: s.value, rayonManuel: true }));
  $$('[data-suppr-produit]').forEach(b => b.onclick = () => {
    const p = S.lire('produits', b.dataset.supprProduit);
    if (p && confirm(`Supprimer « ${p.nom} » ?`)) S.supprimer('produits', p.id);
  });
}

// ----- Partage -----

function vuePartage() {
  const p = S.getPartage();
  if (p) {
    return `<section class="carte">
      <h2>Liste partagée ✓</h2>
      <p>Vos téléphones se mettent à jour dès qu’ils ont du réseau. Hors ligne, tout continue de marcher et se synchronise ensuite.</p>
      <p class="discret">${S.getStatut().erreur ? `⚠ ${esc(S.getStatut().erreur)}` : S.getStatut().enAttente ? 'Des changements attendent le réseau pour partir.' : 'Tout est envoyé.'}</p>
      <button class="large" id="synchro">Synchroniser maintenant</button>
      <button class="principal large" id="inviter">Inviter quelqu’un (Sarah)</button>
      <details><summary>Code d’invitation</summary><textarea readonly rows="4" id="code-inv">${esc(lienInvitation())}</textarea></details>
    </section>
    <section class="carte">
      <h3>Sauvegarde</h3>
      <button id="exporter">Télécharger une sauvegarde</button>
    </section>
    <section class="carte"><button class="danger" id="quitter">Ne plus partager sur ce téléphone</button></section>
    <p class="discret version">Version ${VERSION_APPLI}</p>`;
  }
  return `<section class="carte">
      <h2>Partager avec Sarah</h2>
      <p>Pour l’instant, les données restent sur ce téléphone. Pour partager la liste, un seul de vous deux configure la synchronisation, puis invite l’autre.</p>
    </section>
    <section class="carte">
      <h3>Rejoindre une liste</h3>
      <p class="discret">Vous avez reçu une invitation ? Collez le lien ou le code ici.</p>
      <textarea id="invitation" rows="3" placeholder="Lien ou code d’invitation"></textarea>
      <button class="principal" id="rejoindre">Rejoindre</button>
    </section>
    <section class="carte">
      <h3>Créer la liste partagée</h3>
      <p class="discret">Collez l’adresse de votre script Google Sheets (voir le guide d’installation). Ce que vous avez déjà saisi sur ce téléphone sera envoyé dans le tableur.</p>
      <textarea id="adresse-script" rows="3" placeholder="https://script.google.com/macros/s/…/exec"></textarea>
      <button class="principal" id="creer-partage">Créer et partager</button>
    </section>
    <section class="carte">
      <h3>Sauvegarde</h3>
      <button id="exporter">Télécharger une sauvegarde</button>
    </section>
    <p class="discret version">Version ${VERSION_APPLI}</p>`;
}

function lienInvitation() {
  return `${location.origin}${location.pathname}#rejoindre=${S.codeInvitation()}`;
}

function brancherPartage() {
  const exp = $('#exporter');
  if (exp) exp.onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([S.exporter()], { type: 'application/json' }));
    a.download = `courses-sauvegarde-${aujourdhui()}.json`;
    a.click();
  };
  const inv = $('#inviter');
  if (inv) {
    inv.onclick = async () => {
      const lien = lienInvitation();
      const texte = `Rejoins notre liste de courses : ouvre ce lien sur ton téléphone. Si l'appli est déjà installée, colle ce lien dans ⚙︎ > Rejoindre une liste.\n${lien}`;
      if (navigator.share) { try { await navigator.share({ title: 'Nos courses', text: texte }); return; } catch { /* annulé */ } }
      await navigator.clipboard?.writeText(lien).catch(() => {});
      toast('Lien copié : envoyez-le à Sarah par message.');
    };
    $('#synchro').onclick = async () => {
      try { await S.synchroniser(); toast('Synchronisé ✓'); } catch (e) { toast(S.getStatut().erreur || 'Pas de réseau pour l’instant.', 4000); }
    };
    $('#quitter').onclick = () => { if (confirm('Ce téléphone ne recevra plus la liste partagée. Continuer ?')) S.quitterPartage(); };
    return;
  }
  $('#rejoindre').onclick = async () => {
    let p;
    try { p = S.lireInvitation($('#invitation').value); } catch { toast('Ce code d’invitation n’est pas valide.'); return; }
    if (!confirm('Rejoindre cette liste ? Les données déjà sur ce téléphone seront remplacées par la liste partagée.')) return;
    try { await S.rejoindrePartage(p); } catch (e) { toast('Impossible de rejoindre : ' + (e.script ? e.message : 'pas de réseau ?'), 5000); }
  };
  $('#creer-partage').onclick = async () => {
    let url;
    try { url = S.lireAdresseScript($('#adresse-script').value); } catch (e) { alert(e.message); return; }
    const b = $('#creer-partage');
    b.disabled = true; b.textContent = 'Connexion…';
    try {
      await S.creerPartage(url, idAleatoire(24));
    } catch (e) {
      console.error(e);
      b.disabled = false; b.textContent = 'Créer et partager';
      alert('Échec : ' + (e.script ? e.message : 'le script ne répond pas. Vérifiez le réseau, puis réessayez.'));
    }
  };
}

// ---------- Dictée vocale ----------

const Reco = window.SpeechRecognition || window.webkitSpeechRecognition;
let recoEnCours = null;

function brancherMicros(racine = document) {
  $$('[data-micro]', racine).forEach(b => {
    b.onclick = e => { e.preventDefault(); dicter(document.getElementById(b.dataset.micro), b); };
  });
}

function dicter(champ, bouton) {
  if (recoEnCours) { recoEnCours.stop(); return; }
  if (!Reco) {
    champ.focus();
    toast('Touchez le micro 🎤 de votre clavier pour dicter.', 4000);
    return;
  }
  const r = new Reco();
  r.lang = 'fr-FR';
  r.interimResults = true;
  r.continuous = false;
  const base = champ.value.trim() ? champ.value.trim() + ', ' : '';
  r.onresult = e => {
    let t = '';
    for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
    champ.value = base + t;
    champ.dispatchEvent(new Event('input'));
  };
  r.onerror = e => {
    if (e.error === 'no-speech') toast('Je n’ai rien entendu.');
    else if (e.error === 'network') toast('La dictée a besoin de réseau. Utilisez le micro du clavier.', 4000);
    else toast('Dictée indisponible : touchez le micro 🎤 de votre clavier.', 4000);
  };
  r.onend = () => { recoEnCours = null; bouton.classList.remove('ecoute'); };
  try { r.start(); recoEnCours = r; bouton.classList.add('ecoute'); }
  catch { toast('Dictée indisponible : touchez le micro 🎤 de votre clavier.', 4000); }
}

// ---------- Boîtes de dialogue et messages ----------

function dialogue(html, monter) {
  return new Promise(resolve => {
    const dlg = document.createElement('dialog');
    dlg.innerHTML = `<form method="dialog">${html}</form>`;
    document.body.appendChild(dlg);
    const form = $('form', dlg);
    let bouton = null;
    $$('button[value]', dlg).forEach(b => b.addEventListener('click', () => { bouton = b.value; }));
    if (monter) monter(dlg);
    dlg.addEventListener('close', () => {
      const donnees = {};
      for (const el of form.elements) {
        if (!el.name || el.closest('.ligne-conf')) continue;
        donnees[el.name] = el.type === 'checkbox' ? el.checked : el.value;
      }
      const lignes = $$('.ligne-conf', dlg).map(l => ({
        date: $('[name=date]', l).value, moment: $('[name=moment]', l).value,
        plat: $('[name=plat]', l).value, reste: $('[name=reste]', l).checked,
      }));
      dlg.remove();
      resolve(bouton ? { bouton, form: donnees, lignes } : null);
    });
    dlg.showModal();
  });
}

let minuteurToast;
function toast(msg, duree = 2500) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('visible');
  clearTimeout(minuteurToast);
  minuteurToast = setTimeout(() => t.classList.remove('visible'), duree);
}

function changerOnglet(o) {
  ui.onglet = o;
  localStorage.setItem('courses:onglet', o);
  rendre();
  scrollTo(0, 0);
}

// ---------- Démarrage ----------

function premiersProduits() {
  if (localStorage.getItem('courses:initialise')) return;
  localStorage.setItem('courses:initialise', '1');
  if (S.getPartage() || S.tous('produits').length) return;
  for (const nom of ['Gel douche', 'Dentifrice', 'Déodorant d’Antoine', 'Déodorant de Sarah']) {
    S.ecrire('produits', cle(nom), { nom, rayon: 'menage' });
  }
}

// ---------- Vérification des rayons ----------
// Propose de reclasser les articles dont le rayon ne correspond plus aux règles
// (après l'ajout ou le renommage d'un rayon). Les rayons choisis à la main ne sont pas proposés.
function changementsDeRayon() {
  const liste = [];
  for (const coll of ['ingredients', 'produits']) {
    for (const d of S.tous(coll)) {
      if (d.rayonManuel) continue;
      const propose = rayonReconnu(d.nom);
      if (propose && propose !== d.rayon) liste.push({ coll, id: d.id, nom: d.nom, actuel: d.rayon, propose });
    }
  }
  // Un même article peut exister comme ingrédient et comme produit : une seule ligne.
  const vus = new Set();
  return liste.filter(c => (vus.has(c.id) ? false : vus.add(c.id)))
    .sort((a, b) => ordreRayon(a.propose) - ordreRayon(b.propose) || a.nom.localeCompare(b.nom, 'fr'));
}

async function verifierRayons(demandeParUtilisateur = false) {
  const liste = changementsDeRayon();
  if (!liste.length) { if (demandeParUtilisateur) toast('Tous les articles sont dans le bon rayon ✓'); return; }
  const res = await dialogue(`<h2>Ranger les articles</h2>
    <p class="discret">Ces articles semblent mal rangés. Décochez ceux que vous voulez laisser où ils sont, ou choisissez un autre rayon.</p>
    <div class="lignes-rayons">${liste.map((c, i) => `<div class="ligne-rayon reclasse">
      <label class="case-a-cocher"><input type="checkbox" name="ok-${i}" checked> <span><strong>${esc(c.nom)}</strong><small>${esc(nomRayon(c.actuel))} →</small></span></label>
      ${selectRayon(`rayon-${i}`, c.propose)}</div>`).join('')}</div>
    <div class="boutons"><button value="annuler">Plus tard</button><button class="principal" value="ok">Ranger</button></div>`);
  if (!res || res.bouton !== 'ok') return;
  let n = 0;
  liste.forEach((c, i) => {
    const rayon = res.form[`rayon-${i}`];
    const coches = res.form[`ok-${i}`];
    for (const coll of ['ingredients', 'produits']) {
      if (!S.lire(coll, c.id)) continue;
      // Décoché : on garde le rayon actuel et on ne le propose plus.
      if (!coches) S.modifier(coll, c.id, { rayonManuel: true });
      else S.modifier(coll, c.id, { rayon, ...(rayon !== c.propose ? { rayonManuel: true } : {}) });
    }
    if (coches) n++;
  });
  toast(`${n} article${n > 1 ? 's' : ''} rangé${n > 1 ? 's' : ''} ✓`);
}

function verificationApresMiseAJour() {
  const cleVerif = 'courses:verif-rayons-v7';
  if (localStorage.getItem(cleVerif)) return;
  // On laisse le temps à la synchronisation de récupérer les données de l'autre téléphone.
  setTimeout(() => {
    if (document.querySelector('dialog')) return;
    localStorage.setItem(cleVerif, '1');
    verifierRayons(false);
  }, 4000);
}

// Ajouts aux produits de base, une fois par téléphone, sans écraser ce qui existe.
function produitsAjoutes() {
  const ajouts = [
    { cleMigration: 'courses:ajout-lapin', produits: ['Nourriture pour lapin', 'Copeaux', 'Foin'], rayon: 'animalerie' },
  ];
  for (const a of ajouts) {
    if (localStorage.getItem(a.cleMigration)) continue;
    localStorage.setItem(a.cleMigration, '1');
    for (const nom of a.produits) {
      const id = cle(nom);
      if (!S.lire('produits', id)) S.ecrire('produits', id, { nom, rayon: a.rayon });
    }
  }
}

async function invitationDansLien() {
  const m = location.hash.match(/rejoindre=([A-Za-z0-9_-]+)/);
  if (!m) return;
  history.replaceState(null, '', location.pathname);
  try {
    const p = S.lireInvitation(m[1]);
    const actuel = S.getPartage();
    if (actuel && actuel.foyer === p.foyer) { toast('Vous êtes déjà dans cette liste.'); return; }
    if (confirm('Rejoindre la liste de courses partagée ?')) {
      try { await S.rejoindrePartage(p); } catch (e) { toast('Impossible de rejoindre : ' + (e.script ? e.message : 'pas de réseau ?'), 5000); }
    }
  } catch { toast('Lien d’invitation invalide.'); }
}

$$('nav button').forEach(b => b.onclick = () => changerOnglet(b.dataset.onglet));
$('#reglages').onclick = () => changerOnglet('partage');
S.surChangement(rendre);
await S.demarrer();
premiersProduits();
produitsAjoutes();
verificationApresMiseAJour();
await invitationDansLien();
rendre();

// Mises à jour : le téléphone vérifie s'il existe une nouvelle version à chaque ouverture,
// puis propose de l'installer d'une touche.
if ('serviceWorker' in navigator) {
  const avaitUneVersion = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (avaitUneVersion) bandeauMiseAJour();
  });
}

function bandeauMiseAJour() {
  if ($('#maj')) return;
  const b = document.createElement('button');
  b.id = 'maj';
  b.className = 'bandeau-maj';
  b.textContent = '✨ Nouvelle version disponible : touchez pour l’installer';
  b.onclick = () => location.reload();
  document.body.appendChild(b);
}

// Exposé pour les tests.
window.__courses = { S, jourSemaine };
