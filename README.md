# Nos courses

Appli pour téléphone (Pixel et iPhone) qui sert à :
- **dicter le menu de la semaine** (« lundi soir lasagnes, et les restes mardi midi ») ;
- **garder un carnet de plats** avec leurs ingrédients, réutilisé les semaines suivantes ;
- **gérer les produits hors repas** (gel douche, dentifrice, déodorants…), proposés à chaque liste ;
- **produire la liste de courses**, triée par rayon, **qui marche sans réseau**, qu'on coche au fur et à mesure ;
- **la partager avec Sarah** : chacun écrit de son côté, et les téléphones se mettent à jour dès qu'il y a du réseau.

Ordre des rayons : produits ménagers et hygiène, liquides, épicerie et produits secs, viandes et poissons,
fruits et légumes, œufs crème lait, produits frais, surgelés.

---

## Mise en route (à faire une seule fois, environ 15 minutes)

### 1. Mettre l'appli en ligne (GitHub Pages, gratuit)
1. Sur GitHub, ouvrez le dépôt, puis **Settings → Pages**.
2. Dans « Build and deployment », choisissez **Deploy from a branch**, branche **main**, dossier **/ (root)**, puis **Save**.
3. Une à deux minutes plus tard, l'adresse de l'appli s'affiche en haut de la page, par exemple `https://votre-nom.github.io/nos-courses/`.

### 2. Créer la base partagée (Firebase, gratuit)
1. Allez sur <https://console.firebase.google.com> et connectez-vous avec un compte Google.
2. **Créer un projet** et appelez-le par exemple « nos-courses ». Google Analytics n'est pas utile.
3. Menu **Build → Authentication** : cliquez sur **Get started**, ouvrez l'onglet **Sign-in method**, puis activez **Anonymous**.
4. Menu **Build → Firestore Database** : cliquez sur **Create database**, choisissez la région **europe-west**, puis le **mode production**.
5. Dans Firestore, ouvrez l'onglet **Rules**. Remplacez tout le texte par le contenu du fichier [`firestore.rules`](firestore.rules), puis cliquez sur **Publish**.
6. Cliquez sur la roue dentée, puis **Project settings**. Dans « Your apps », cliquez sur l'icône **Web `</>`** et donnez un nom à l'appli. Firebase Hosting n'est pas nécessaire.
7. Copiez le bloc `const firebaseConfig = { … }` qui s'affiche.

### 3. Sur le Pixel d'Antoine
1. Ouvrez l'adresse de l'appli dans **Chrome**, puis menu **⋮ → Ajouter à l'écran d'accueil → Installer**.
2. Ouvrez l'appli depuis l'écran d'accueil, puis touchez **⚙︎**.
3. Collez le bloc copié dans « Créer la liste partagée », puis touchez **Créer et partager**.
4. Touchez **Inviter quelqu'un (Sarah)** et envoyez-lui le lien par message.

### 4. Sur l'iPhone de Sarah
1. Ouvrez l'adresse de l'appli dans **Safari**. Attention : pas depuis l'aperçu de WhatsApp ou d'une autre messagerie.
2. Touchez **Partager**, puis **Sur l'écran d'accueil**, puis **Ajouter**.
3. Ouvrez l'appli depuis l'écran d'accueil, puis touchez **⚙︎**.
4. Dans « Rejoindre une liste », **collez le lien d'invitation** reçu, puis touchez **Rejoindre**.

> Sur iPhone, l'appli installée et Safari ne partagent pas leurs données. C'est pour cela qu'on colle le lien
> **dans l'appli installée**.

---

## Utilisation

**Menu**
- Touchez 🎤 et dites par exemple « lundi midi salade niçoise, lundi soir lasagnes et les restes mardi midi ».
- L'appli affiche ce qu'elle a compris. Vous pouvez corriger le jour, le repas ou le plat, puis touchez **Valider**.
- Si un plat est nouveau, l'appli demande ses ingrédients. Dictez-les en les séparant par « virgule » ou « et ».
- Pour remplir ou changer un repas, touchez directement sa case.
- **+ Nouvelle semaine** : choisissez le premier jour du menu, qui peut changer chaque semaine.

**Courses**
- « Autres produits cette semaine ? » : touchez les produits à acheter (dentifrice, déodorant…).
- « Ajouter un article… » sert pour un achat ponctuel. L'article est aussi gardé pour les semaines suivantes.
- Touchez un article pour le cocher.
- Le bouton **⋯** d'un article permet de changer son rayon, ou d'indiquer « On en a déjà à la maison ».

**Plats** : votre carnet. Il indique combien de fois chaque plat a été servi et permet de modifier ses ingrédients.

**Produits** : la liste des produits hors repas, avec leur rayon.

### À savoir
- **Sans réseau**, tout marche : la liste, les coches et les ajouts. Les changements partent dès que le réseau revient.
  En magasin, on ne voit pas en direct ce que l'autre coche quand aucun des deux n'a de réseau.
- **La dictée** : selon les téléphones, le bouton 🎤 de l'appli peut demander du réseau ou ne pas marcher depuis l'écran d'accueil sur iPhone.
  Dans ce cas, utilisez **le micro du clavier**, qui marche toujours.
- L'historique de tous les menus est gardé, ce qui permettra plus tard de voir les plats de chaque saison.

---

## Pour les curieux (technique)
- Appli web installable (PWA) : HTML, CSS et JavaScript, sans étape de construction. Le service worker `sw.js` la garde en cache pour qu'elle s'ouvre hors ligne.
- Les données sont stockées sur le téléphone (localStorage) et, en mode partagé, dans Firestore avec cache hors ligne.
  Chaque élément est un document séparé. Quand deux personnes modifient le même élément, c'est la dernière modification qui l'emporte.
- `vendor/firebase.js` est construit depuis `build/firebase-entry.js` (`cd build && npm i && npx esbuild firebase-entry.js --bundle --format=esm --minify --outfile=../vendor/firebase.js`).
- Après une modification des fichiers, augmentez `VERSION` dans `sw.js` pour que les téléphones prennent la nouvelle version.
