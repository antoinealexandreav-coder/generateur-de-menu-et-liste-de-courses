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

function doGet() {
  return json_({ ok: true, message: 'Le script Nos courses fonctionne.' });
}

function doPost(e) {
  var verrou = LockService.getScriptLock();
  verrou.waitLock(20000);
  try {
    var req = JSON.parse(e.postData.contents);
    var props = PropertiesService.getScriptProperties();
    var foyer = props.getProperty('FOYER');

    if (!req.foyer || String(req.foyer).length < 20) return json_({ ok: false, erreur: 'Code de foyer invalide.' });
    if (req.action === 'creer') {
      if (foyer && foyer !== req.foyer) {
        return json_({ ok: false, erreur: 'Ce tableur est déjà utilisé par une autre liste. Rejoignez-la avec le lien d’invitation.' });
      }
      props.setProperty('FOYER', req.foyer);
      foyer = req.foyer;
    }
    if (!foyer || foyer !== req.foyer) return json_({ ok: false, erreur: 'Ce lien d’invitation ne correspond pas à ce tableur.' });
    if (req.action === 'verifier') return json_({ ok: true });

    var feuille = feuille_();
    var valeurs = feuille.getDataRange().getValues();
    var index = {};
    for (var i = 1; i < valeurs.length; i++) index[valeurs[i][0] + '/' + valeurs[i][1]] = i;

    // 1. Enregistrer les changements reçus (le plus récent l'emporte).
    var recu = prochainRecu_(props);
    var ajouts = [];
    var modifies = false;
    (req.changements || []).forEach(function (c) {
      if (COLLECTIONS.indexOf(c.coll) < 0 || !c.id) return;
      var cle = c.coll + '/' + c.id;
      var ligne = [c.coll, String(c.id), Number(c.maj) || 0, recu, resume_(c.coll, c.doc), JSON.stringify(c.doc)];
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
    return json_({ ok: false, erreur: String(err && err.message || err) });
  } finally {
    verrou.releaseLock();
  }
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
  if (coll === 'plats') return doc.nom + ' : ' + (doc.ingredients || []).join(', ');
  return doc.nom || doc.debut || doc.etat || doc.produit || '';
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
      lignes.push([r.date, r.moment, plats[r.plat] || r.plat, r.reste ? 'oui' : '']);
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
