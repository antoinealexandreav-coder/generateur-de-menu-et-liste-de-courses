# Audit de sécurité

Date : décembre 2026. Périmètre : l'appli web (`index.html`, `js/`, `sw.js`) et le script Google (`apps-script/Code.gs`).

## Comment l'appli est protégée
- **Accès à la liste.** Pour lire ou modifier votre liste, il faut **l'adresse du script** et **le code du foyer**. Ce code fait 24 caractères aléatoires, soit environ 120 bits : impossible à deviner. Les deux se trouvent dans le lien d'invitation.
- **Ce qui est public.** Le dépôt GitHub et le site ne contiennent **aucune donnée ni aucune clé**. Tout est saisi dans l'appli, sur le téléphone.
- **Les dépendances.** Il n'y en a plus aucune, donc aucun code tiers n'est chargé.

## Problèmes trouvés et corrigés

| # | Gravité | Problème | Correction |
|---|---|---|---|
| 1 | Élevée | Les données reçues du tableur étaient utilisées sans vérification. Une personne ayant le lien, ou une ligne modifiée à la main, pouvait injecter du code dans la page à travers les identifiants (XSS). | Toutes les données reçues sont vérifiées : identifiants, dates, rayons, types et longueurs. Les données invalides sont ignorées. Les identifiants sont aussi échappés à l'affichage. |
| 2 | Élevée | Un lien d'invitation piégé pouvait diriger l'appli vers n'importe quel site, qui aurait alors reçu toute la liste. | Une invitation n'est acceptée que si elle pointe vers `https://script.google.com/macros/s/…`. |
| 3 | Moyenne | Le script demandait l'accès à **tous** les tableurs Google du compte. | Il est limité au seul tableur « Nos courses » (`@OnlyCurrentDoc`). |
| 4 | Moyenne | Un nom de plat comme `=IMPORTXML(…)` pouvait devenir une formule dans le tableur, et envoyer son contenu vers un site extérieur. | Les textes qui commencent par `=`, `+`, `-` ou `@` sont enregistrés comme du texte simple. |
| 5 | Moyenne | Aucune protection en profondeur dans la page. | Ajout d'une politique de sécurité du contenu (CSP) : seuls les fichiers de l'appli et le script Google sont autorisés. Il n'y a plus de style en ligne. L'adresse de la page n'est pas transmise aux autres sites. |
| 6 | Faible | Le script acceptait des requêtes de taille illimitée, et une date de modification dans le futur pouvait « gagner » pour toujours. | Limites ajoutées : 2 Mo par envoi, 2 000 éléments, 20 000 caractères par élément, 50 000 lignes. Les dates sont plafonnées à 24 h dans le futur. Les collections et identifiants sont contrôlés. |
| 7 | Faible | Les messages d'erreur internes du script étaient renvoyés au téléphone. | Le téléphone reçoit un message générique, et le détail reste dans les journaux Apps Script. Le verrou ne peut plus rester bloqué en cas d'erreur, et le code du foyer est comparé en temps constant. |

Ces corrections ont été vérifiées par des tests automatiques : invitation piégée, données piégées envoyées au script, formule, date truquée, mauvais code de foyer. La synchronisation et le mode hors ligne ont aussi été revérifiés.

## Risques qui restent (acceptés)
- **Le lien d'invitation donne un accès complet à la liste.** Ne l'envoyez qu'à Sarah. S'il a fuité, créez un nouveau tableur et une nouvelle liste partagée.
- **Les données ne sont pas chiffrées sur le téléphone.** Une personne qui a votre téléphone déverrouillé peut voir la liste. C'est le même niveau de protection que pour vos autres applis.
- **Le script s'exécute avec votre compte Google**, mais il est limité à ce seul tableur.
- **Quand deux personnes modifient le même élément en même temps, c'est la dernière modification qui l'emporte.**
