# Les Coulisses, la page des candidats

Page statique (HTML, CSS et modules JavaScript, **sans compilation**). En production : projet Cloudflare Pages `horsfiltre-coulisses`, sur `https://coulisses.horsfiltre.fr`, derrière Cloudflare Access tant que c'est fermé. Elle parle à `https://api.horsfiltre.fr`, qui n'est **pas** derrière Access : l'API se protège seule, par sa session.

## Construire

```powershell
node scripts/construire-coulisses.mjs --environnement production
```

Le résultat est dans `dist/coulisses`. Le script valide `config.production.json`, fabrique la politique de sécurité à partir d'elle, ne copie que ce qui sert au navigateur, puis relit tout. Il refuse une trace du poste ou de l'essai, une adresse Amazon inconnue, un fichier nommé mais absent, un fichier qu'il ne connaît pas, et tout fichier de plus de 25 Mo. Une construction refusée ne laisse rien à publier.

- **Changer une adresse** : `config.production.json`, puis la même ligne dans `_headers` (un test compare les deux).
- **`_headers`** : dans Cloudflare Pages, les règles s'ajoutent. Un bloc qui veut sa propre politique retire d'abord la générale (`! Content-Security-Policy`), sinon les deux se croisent.
- **`detourage/1`** reste un an dans les téléphones : une nouvelle version va dans `detourage/2`, jamais à la même adresse.

Voir le résultat avec ses vrais en-têtes : `npx.cmd wrangler pages dev dist/coulisses`.

## Quand le passage Access expire

La page reste ouverte et l'API répond encore, mais ses fichiers partent vers l'écran de connexion. `js/acces.js` le reconnaît au retour sur la page, puis toutes les dix minutes, et propose de s'identifier à nouveau. Jamais de rechargement d'office : un message en cours d'écriture serait perdu.

## Mettre en ligne la première fois

L'ordre compte : la porte d'abord, la page ensuite.

1. Créer le projet : `npx.cmd wrangler pages project create horsfiltre-coulisses --production-branch=main`.
2. Cloudflare Zero Trust, Access, Applications : une application auto-hébergée pour `coulisses.horsfiltre.fr`, `horsfiltre-coulisses.pages.dev` **et** `*.horsfiltre-coulisses.pages.dev` (chaque publication a aussi sa propre adresse). N'autoriser que les adresses e-mail voulues.
3. Workers et Pages, `horsfiltre-coulisses`, Domaines personnalisés : ajouter `coulisses.horsfiltre.fr`.
4. Installer l'infrastructure des Coulisses (workflow « Infrastructure »).
5. Ouvrir les trois adresses dans une fenêtre privée : chacune doit demander le code Access.
6. GitHub, Settings, Secrets and variables, Actions, Variables : créer la variable de dépôt `COULISSES_EN_LIGNE`, valeur `oui`.
7. À la fusion suivante dans `main`, sous l'approbation habituelle, le pipeline vérifie la porte puis publie.

Pour ne plus publier : supprimer la variable. La dernière version reste en ligne ; pour la fermer, retirer les adresses autorisées dans Access.
