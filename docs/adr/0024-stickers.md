# ADR-0024 : Les stickers, et le fond qui s'enlève dans le téléphone

Date : 2 janvier 2027. Statut : Proposée. Complète les ADR-0022 et 0023.

## Décision
- **On ne dessine aucun sticker de marque.** Les gens font les leurs, à partir de leurs photos, et reprennent ceux qu'ils reçoivent.
- **Le fond s'enlève dans le téléphone.** La photo d'origine ne part nulle part : seul le sticker fini est envoyé. Aucun service extérieur, aucun coût par image. Moteur : ONNX Runtime Web 1.23.2 (MIT) ; modèle : U²-Netp (Apache 2.0). Le bord est ensuite recalé sur la vraie photo (filtre guidé).
- **Le moteur est rangé à part.** Il a besoin de `wasm-unsafe-eval`. Seul `detourage/1/ouvrier.js`, un « worker », reçoit ce droit dans ses propres en-têtes. La politique de la page reste stricte.
- **Chargé seulement quand on touche « Créer »** : environ 7,3 Mo compressés, une fois, gardés un an. Le dossier porte un numéro de version.
- **Si la découpe se trompe**, on efface ou on remet au doigt. Si elle ne trouve rien, on entoure. Une image déjà découpée (sujet copié depuis Photos) se colle et reste telle quelle.
- **« Mes stickers » est une collection de copies.** Le candidat a la sienne ; l'accompagnant a la sienne, la même chez tous ses candidats. Supprimer un message n'enlève rien à celui qui a gardé le sticker. Le numéro d'un sticker vient de son contenu : pas de doubles.

## Mise en ligne : à ne pas oublier
- Servir `/detourage/*` avec : `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'`, et un an de cache. L'administration sert le même dossier : il n'est pas copié dans `admin/`, et `construire-admin.mjs` ne le prend pas encore.
- La Lambda a besoin des préfixes `sticker/` et `collection/` dans le coffre.
- Effacer un candidat doit aussi vider `sticker/<candidat>/` et `collection/<candidat>/`.

## Pas encore
Les stickers animés, ceux avec un son, les GIF et la banque publique (KLIPY : compte et mention légale nécessaires).
