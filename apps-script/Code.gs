/**
 * @OnlyCurrentDoc  Limite les droits du script à CE tableur (pas à vos autres fichiers Google).
 */

/**
 * Nos courses : point de rendez-vous entre vos téléphones.
 *
 * À coller dans Extensions → Apps Script du tableur, puis à déployer en
 * « Application Web », exécutée en tant que « Moi », accessible à « Tout le monde ».
 * Voir le README du dépôt pour les étapes détaillées.
 *
 * Les données sont rangées dans l'onglet « donnees » (une ligne par élément).
 * L'onglet « menus » est une vue lisible de vos menus, mise à jour automatiquement.
 */

var ONGLET = 'donnees';
var ENTETES = ['collection', 'id', 'maj', 'recu', 'resume', 'json'];
var COLLECTIONS = ['plats', 'ingredients', 'produits', 'semaines', 'repas', 'etats', 'extras'];
var RE_ID = /^[a-z0-9][a-z0-9_-]{0,150}$/;
var RE_FOYER = /^[a-z0-9]{20,64}$/;
var MAX_REQUETE = 2000000;   // 2 Mo par envoi
var MAX_CHANGEMENTS = 2000;  // éléments par envoi
var MAX_DOC = 20000;         // caractères par élément
var MAX_LIGNES = 50000;      // taille maximale du tableur

function doGet() {
  return json_({ ok: true, message: 'Le script Nos courses fonctionne.' });
}

function doPost(e) {
  var verrou = LockService.getScriptLock();
  var verrouille = false;
  try {
    var contenu = e && e.postData && e.postData.contents;
    if (!contenu || contenu.length > MAX_REQUETE) return json_({ ok: false, erreur: 'Requête invalide ou trop grosse.' });
    var req = JSON.parse(contenu);
    if (!req || typeof req.foyer !== 'string' || !RE_FOYER.test(req.foyer)) return json_({ ok: false, erreur: 'Code de foyer invalide.' });
    verrou.waitLock(20000);
    verrouille = true;
    var props = PropertiesService.getScriptProperties();
    var foyer = props.getProperty('FOYER');

    if (req.action === 'creer') {
      if (foyer && foyer !== req.foyer) {
        return json_({ ok: false, erreur: 'Ce tableur est déjà utilisé par une autre liste. Rejoignez-la avec le lien d’invitation.' });
      }
      props.setProperty('FOYER', req.foyer);
      foyer = req.foyer;
    }
    if (!foyer || !egal_(foyer, req.foyer)) return json_({ ok: false, erreur: 'Ce lien d’invitation ne correspond pas à ce tableur.' });
    if (req.action === 'verifier') return json_({ ok: true });

    var feuille = feuille_();
    var valeurs = feuille.getDataRange().getValues();
    var index = {};
    for (var i = 1; i < valeurs.length; i++) index[valeurs[i][0] + '/' + valeurs[i][1]] = i;

    // 1. Enregistrer les changements reçus (le plus récent l'emporte).
    var recu = prochainRecu_(props);
    var ajouts = [];
    var modifies = false;
    var liste = Array.isArray(req.changements) ? req.changements : [];
    if (liste.length > MAX_CHANGEMENTS) return json_({ ok: false, erreur: 'Trop de changements en une fois.' });
    var limiteMaj = Date.now() + 24 * 3600 * 1000; // une date dans le futur ne peut pas « gagner » pour toujours
    liste.forEach(function (c) {
      if (!c || COLLECTIONS.indexOf(c.coll) < 0 || typeof c.id !== 'string' || !RE_ID.test(c.id)) return;
      if (!c.doc || typeof c.doc !== 'object') return;
      var docJson = JSON.stringify(c.doc);
      if (docJson.length > MAX_DOC) return;
      var maj = Math.min(Number(c.maj) || 0, limiteMaj);
      var cle = c.coll + '/' + c.id;
      if (index[cle] === undefined && valeurs.length + ajouts.length >= MAX_LIGNES) return;
      var ligne = [c.coll, c.id, maj, recu, texteSur_(resume_(c.coll, c.doc)), docJson];
      if (index[cle] !== undefined) {
        var existante = valeurs[index[cle]];
        if (Number(existante[2]) > ligne[2]) return;
        valeurs[index[cle]] = ligne;
        feuille.getRange(index[cle] + 1, 1, 1, ENTETES.length).setValues([ligne]);
      } else {
        index[cle] = valeurs.length;
        valeurs.push(ligne);
        ajouts.push(ligne);
      }
      modifies = true;
    });
    if (ajouts.length) feuille.getRange(feuille.getLastRow() + 1, 1, ajouts.length, ENTETES.length).setValues(ajouts);
    if (modifies) props.setProperty('RECU', String(recu));

    // 2. Renvoyer tout ce qui a changé depuis la dernière visite de ce téléphone.
    var depuis = Number(req.depuis) || 0;
    var changements = [];
    var curseur = Number(props.getProperty('RECU')) || 0;
    for (var j = 1; j < valeurs.length; j++) {
      var v = valeurs[j];
      if (Number(v[3]) > depuis) {
        try { changements.push({ coll: v[0], id: String(v[1]), doc: JSON.parse(v[5]) }); } catch (err) { /* ligne abîmée */ }
      }
    }
    if (modifies) majMenus_(valeurs);
    return json_({ ok: true, curseur: curseur, changements: changements });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, erreur: 'Erreur du script. Réessayez dans un instant.' });
  } finally {
    if (verrouille) verrou.releaseLock();
  }
}

// Comparaison en temps constant du code de foyer.
function egal_(a, b) {
  if (a.length !== b.length) return false;
  var d = 0;
  for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Empêche qu'un nom comme « =IMPORTXML(...) » soit exécuté comme une formule dans le tableur.
function texteSur_(v) {
  var t = String(v == null ? '' : v).slice(0, 500);
  return /^[=+\-@\t\r]/.test(t) ? "'" + t : t;
}

function feuille_() {
  var classeur = SpreadsheetApp.getActiveSpreadsheet();
  var f = classeur.getSheetByName(ONGLET);
  if (!f) {
    f = classeur.insertSheet(ONGLET);
    f.getRange(1, 1, 1, ENTETES.length).setValues([ENTETES]).setFontWeight('bold');
    f.setFrozenRows(1);
  }
  // Texte brut : sinon Sheets transforme « 2026-12-21 » en date et l'identifiant change.
  f.getRange('A:B').setNumberFormat('@');
  f.getRange('E:F').setNumberFormat('@');
  return f;
}

// Numéro croissant qui marque chaque écriture (sert de « curseur » aux téléphones).
function prochainRecu_(props) {
  var dernier = Number(props.getProperty('RECU')) || 0;
  return Math.max(Date.now(), dernier + 1);
}

function resume_(coll, doc) {
  if (!doc) return '';
  if (doc.supprime) return '(supprimé)';
  if (coll === 'repas') return doc.date + ' ' + doc.moment + ' : ' + doc.plat + (doc.reste ? ' (restes)' : '');
  if (coll === 'plats') return doc.nom + ' : ' + (Array.isArray(doc.ingredients) ? doc.ingredients.join(', ') : '');
  return String(doc.nom || doc.debut || doc.etat || doc.produit || '');
}

// Onglet « menus » : date, repas, plat. Pratique pour voir les plats selon les saisons.
function majMenus_(valeurs) {
  var plats = {};
  var lignes = [];
  for (var i = 1; i < valeurs.length; i++) {
    if (valeurs[i][0] !== 'plats') continue;
    try { var p = JSON.parse(valeurs[i][5]); if (!p.supprime) plats[p.id] = p.nom; } catch (e) { /* */ }
  }
  for (var j = 1; j < valeurs.length; j++) {
    if (valeurs[j][0] !== 'repas') continue;
    try {
      var r = JSON.parse(valeurs[j][5]);
      if (r.supprime) continue;
      lignes.push([texteSur_(r.date), texteSur_(r.moment), texteSur_(plats[r.plat] || r.plat), r.reste ? 'oui' : '']);
    } catch (e) { /* */ }
  }
  lignes.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : (a[1] === 'midi' ? -1 : 1); });
  var classeur = SpreadsheetApp.getActiveSpreadsheet();
  var f = classeur.getSheetByName('menus') || classeur.insertSheet('menus');
  f.clearContents();
  f.getRange(1, 1, 1, 4).setValues([['date', 'repas', 'plat', 'restes']]).setFontWeight('bold');
  if (lignes.length) f.getRange(2, 1, lignes.length, 4).setValues(lignes);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
