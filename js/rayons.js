// Les rayons, dans l'ordre où Sarah parcourt le magasin.
import { motsCle } from './util.js';

export const RAYONS = [
  { id: 'animalerie', icone: '🐰', nom: 'Animalerie' },
  { id: 'menage', icone: '🧴', nom: 'Produits ménagers et hygiène' },
  { id: 'liquides', icone: '🥤', nom: 'Liquides' },
  { id: 'epicerie', icone: '🥫', nom: 'Épicerie et produits secs' },
  { id: 'viandes', icone: '🥩', nom: 'Viandes et poissons' },
  { id: 'fruits', icone: '🥕', nom: 'Fruits et légumes' },
  { id: 'cremerie', icone: '🧀', nom: 'Crèmerie' },
  { id: 'frais', icone: '🥓', nom: 'Charcuterie et produits frais' },
  { id: 'surgeles', icone: '🧊', nom: 'Surgelés' },
];

const PAR_DEFAUT = 'epicerie';

// Articles à placer en tête de leur rayon, dans cet ordre (le reste suit par ordre alphabétique).
const EN_TETE = {
  cremerie: ['oeuf'],
};

// Tri des articles : par rayon, puis ceux « en tête », puis par ordre alphabétique.
export function comparerArticles(a, b) {
  return ordreRayon(a.rayon) - ordreRayon(b.rayon)
    || rangEnTete(a.rayon, a.nom) - rangEnTete(b.rayon, b.nom)
    || a.nom.localeCompare(b.nom, 'fr');
}
function rangEnTete(rayon, nom) {
  const liste = EN_TETE[rayon];
  if (!liste) return Infinity;
  const premier = motsCle(nom)[0];
  const i = liste.indexOf(premier);
  return i < 0 ? Infinity : i;
}
export function nomRayon(id) {
  return (RAYONS.find(r => r.id === id) || RAYONS.find(r => r.id === PAR_DEFAUT)).nom;
}
export function ordreRayon(id) {
  const i = RAYONS.findIndex(r => r.id === id);
  return i < 0 ? RAYONS.findIndex(r => r.id === PAR_DEFAUT) : i;
}

// Règles testées dans l'ordre : les plus précises d'abord.
const REGLES = [
  ['animalerie', 'foin, copeau, copeaux de bois, litiere, granule, granule pour lapin, croquette, patee, friandise pour, nourriture pour, nourriture du lapin, nourriture pour lapin, aliment pour, granule pour rongeur, paille, croquette pour chat, croquette pour chien'],
  ['surgeles', 'surgele, glace, frite, nugget, poisson pane, poelee, sorbet, cordon bleu'],
  ['epicerie', 'copeaux de chocolat, pepite de chocolat, lait de coco, creme de coco, sauce tomate, coulis de tomate, concentre de tomate, tomate pelee, pulpe de tomate, thon en boite, mais en boite, haricot rouge, pois chiche, lentille, fond de veau, bouillon, sucre, chocolat, pain de mie'],
  ['frais', 'jambon, lardon, chorizo, saumon fume, pate feuilletee, pate brisee, pate sablee, pate a pizza, pate fraiche, gnocchi, ravioli, tortellini, houmous, tofu, surimi, tarama, quiche, bacon, pesto frais, blanc de poulet, knacki, saucisson, rillette, pate de campagne, guacamole'],
  ['menage', 'gel douche, dentifrice, deodorant, shampoing, shampooing, apres shampoing, savon, lessive, adoucissant, liquide vaisselle, pastille lave vaisselle, tablette lave vaisselle, lave vaisselle, eponge, papier toilette, essuie tout, sopalin, sac poubelle, javel, nettoyant, brosse a dent, coton, coton tige, rasoir, mousse a raser, mouchoir, serviette hygienique, tampon, protege slip, creme hydratante, creme solaire, lingette, film alimentaire, papier alu, papier aluminium, papier cuisson, couche'],
  ['liquides', 'eau, eau gazeuse, jus, jus d orange, soda, coca, limonade, biere, vin, cidre, sirop, ice tea, champagne, lait vegetal, lait d amande, lait d avoine, boisson'],
  ['cremerie', 'oeuf, creme, creme fraiche, lait, beurre, yaourt, yogourt, fromage, fromage blanc, emmental, gruyere, parmesan, mozzarella, comte, chevre, feta, ricotta, mascarpone, petit suisse, raclette, reblochon, camembert, brie, roquefort, cheddar, burrata, skyr, creme dessert, mozza, dessert lacte, fromage rape, kiri, babybel'],
  ['viandes', 'poulet, cuisse de poulet, aile de poulet, boeuf, steak, steak hache, viande hachee, hache, porc, veau, agneau, dinde, canard, magret, saucisse, merguez, chipolata, cote, roti, escalope, filet mignon, bavette, entrecote, poisson, saumon, cabillaud, thon, crevette, moule, colin, lieu, truite, sardine, dorade, bar, gambas, calamar, noix de saint jacques, lapin'],
  ['fruits', 'tomate, tomate cerise, salade, laitue, oignon, oignon rouge, ail, echalote, carotte, courgette, aubergine, poivron, pomme de terre, patate, patate douce, champignon, epinard, brocoli, chou, chou fleur, poireau, haricot vert, concombre, avocat, citron, citron vert, pomme, poire, banane, orange, fraise, kiwi, raisin, melon, pasteque, persil, basilic, coriandre, ciboulette, menthe, gingembre, celeri, radis, betterave, navet, potiron, courge, butternut, mangue, ananas, clementine, mandarine, peche, nectarine, abricot, cerise, framboise, myrtille, mache, roquette, endive, fenouil, petit pois, asperge, artichaut, salade verte, herbe, legume, fruit'],
  ['epicerie', 'pate, spaghetti, tagliatelle, penne, coquillette, lasagne, riz, farine, sel, poivre, huile, huile d olive, vinaigre, epice, curry, cumin, paprika, curcuma, cannelle, muscade, herbe de provence, thym, laurier, origan, sauce, sauce soja, moutarde, mayonnaise, ketchup, cafe, the, tisane, biscuit, cereale, semoule, quinoa, boulgour, levure, miel, confiture, pate a tartiner, noix, amande, noisette, chapelure, olive, cornichon, mais, compote, gateau, conserve, pain, biscotte, crackers, chips, cacahuete, vinaigrette, pesto, nouille, vermicelle, galette, tortilla, wrap, croutons, puree'],
];

const REGLES_MOTS = REGLES.map(([rayon, liste]) => [rayon, liste.split(',').map(s => motsCle(s.trim()))]);

function contient(mots, kw) {
  for (let i = 0; i + kw.length <= mots.length; i++) {
    if (kw.every((m, j) => mots[i + j] === m)) return true;
  }
  return false;
}

// Devine le rayon d'un article à partir de son nom.
export function devinerRayon(nom) {
  return rayonReconnu(nom) || 'epicerie';
}

// Le rayon trouvé grâce à un mot connu, ou null si aucun mot n'est reconnu.
export function rayonReconnu(nom) {
  const mots = motsCle(nom);
  // On cherche la correspondance la plus longue, en cas d'égalité la première règle.
  let meilleur = null, longueur = 0;
  for (const [rayon, kws] of REGLES_MOTS) {
    for (const kw of kws) {
      if (kw.length > longueur && contient(mots, kw)) { meilleur = rayon; longueur = kw.length; }
    }
  }
  return meilleur;
}
