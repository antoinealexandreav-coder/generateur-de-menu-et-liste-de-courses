# Nos courses

Appli pour téléphone (Pixel et iPhone) qui sert à :
- **dicter le menu de la semaine** (« lundi soir lasagnes, et les restes mardi midi ») ;
- **garder un carnet de plats** avec leurs ingrédients, réutilisé les semaines suivantes ;
- **gérer les produits hors repas** (gel douche, dentifrice, déodorants…), proposés à chaque liste ;
- **produire la liste de courses**, triée par rayon, **qui marche sans réseau**, qu'on coche au fur et à mesure ;
- **la partager avec Sarah** : chacun écrit de son côté, et les téléphones se mettent à jour dès qu'il y a du réseau.

Ordre des rayons : animalerie, produits ménagers et hygiène, liquides, épicerie et produits secs, viandes et poissons,
fruits et légumes, crèmerie, charcuterie et produits frais, surgelés.

---

## Mise en route (à faire une seule fois, environ 15 minutes)

### 1. Mettre l'appli en ligne (GitHub Pages, gratuit)
1. Sur GitHub, ouvrez le dépôt, puis **Settings → Pages**.
2. Dans « Build and deployment », choisissez **Deploy from a branch**, branche **main**, dossier **/ (root)**, puis **Save**.
3. Une à deux minutes plus tard, l'adresse de l'appli s'affiche en haut de la page, par exemple `https://votre-nom.github.io/nos-courses/`.

### 2. Créer le tableur partagé (Google Sheets, gratuit, sans carte bancaire)
1. Sur un ordinateur, allez sur <https://sheets.new> pour créer un tableur, et nommez-le par exemple « Nos courses ».
2. Ouvrez le menu **Extensions → Apps Script**.
3. Effacez le code affiché, puis collez **tout** le contenu du fichier [`apps-script/Code.gs`](apps-script/Code.gs). Cliquez sur l'icône 💾 **Enregistrer**.
4. Cliquez sur **Déployer → Nouveau déploiement**.
5. Cliquez sur la roue dentée ⚙️ à côté de « Sélectionner le type », puis choisissez **Application Web**.
6. Réglez « Exécuter en tant que » sur **Moi** et « Qui a accès » sur **Tout le monde**, puis cliquez sur **Déployer**.
7. Google demande d'**autoriser l'accès** : choisissez votre compte. Si un écran « Google n'a pas validé cette application » apparaît, cliquez sur **Paramètres avancés**, puis **Accéder à … (non sécurisé)**, puis **Autoriser**. C'est normal : c'est votre propre script, et il ne peut toucher qu'à ce tableur.
8. Copiez l'**URL de l'application Web**. Elle commence par `https://script.google.com/macros/s/…` et finit par `/exec`.

> L'adresse du script et le lien d'invitation donnent accès à votre liste : ne les partagez qu'entre vous deux.
> Le tableur se remplit tout seul. L'onglet **menus** liste vos repas par date, pratique pour voir les plats de chaque saison,
> et vous pouvez le télécharger au format Excel (Fichier → Télécharger). Ne modifiez pas l'onglet **donnees** à la main.

### 3. Sur le Pixel d'Antoine
1. Ouvrez l'adresse de l'appli dans **Chrome**, puis menu **⋮ → Ajouter à l'écran d'accueil → Installer**.
2. Ouvrez l'appli depuis l'écran d'accueil, puis touchez **⚙︎**.
3. Collez l'adresse du script dans « Créer la liste partagée », puis touchez **Créer et partager**.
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
- Les données sont stockées sur le téléphone (localStorage). En mode partagé, chaque changement passe par une « boîte d'envoi » locale,
  puis part vers le script Google Apps Script (`apps-script/Code.gs`), qui le range dans le tableur. Chaque téléphone récupère les changements
  de l'autre toutes les 20 secondes quand l'appli est ouverte, et à chaque retour du réseau.
- Chaque élément (plat, repas, coche…) est une ligne séparée. Quand deux personnes modifient le même élément, la dernière modification l'emporte.
- Après une modification de `apps-script/Code.gs`, il faut le recoller dans Apps Script, puis faire **Déployer → Gérer les déploiements → ✏️ → Nouvelle version**.
- Après une modification des fichiers, augmentez `VERSION` dans `sw.js` **et** `VERSION_APPLI` dans `js/app.js`. À l'ouverture suivante, les téléphones affichent un bandeau « Nouvelle version disponible ». Le numéro de version est visible en bas de l'écran ⚙︎.
