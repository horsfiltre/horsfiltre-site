# Décisions d'architecture

Chaque choix structurant fait l'objet d'un ADR : contexte, options comparées, décision, conséquences. Une décision acceptée ne se modifie pas : on la remplace par un nouvel ADR qui la cite.

| N° | Titre | Date | Statut |
| --- | --- | --- | --- |
| 0001 | Héberger le site public sur Cloudflare Pages | 26 octobre 2026 | Acceptée |
| 0002 | Rendre public le dépôt du site | 26 octobre 2026 | Acceptée |
| 0003 | Hébergement de la plateforme candidat : Cloudflare devant, AWS derrière | 27 octobre 2026 | Acceptée — résumé dans `0003-hebergement-plateforme.md` |
| 0004 | Organisation du dépôt et stack de l'étape 1 | 2 novembre 2026 | Acceptée le 3 novembre 2026 |
| 0005 | Authentification de l'administration au 17 novembre | 2 novembre 2026 | Acceptée le 3 novembre 2026 |
| 0006 | Session et connexion des Coulisses avec Cognito | — | Remplacée par 0018 |
| 0007 | Page d'accueil : code externalisé, polices auto-hébergées, CSP stricte | 31 octobre 2026 | Acceptée, dans la pull request n° 2 sous le numéro 0003 : renumérotée au lot 0 |
| 0008 | Préproduction provisoire dans le compte de production | 3 novembre 2026 | Acceptée le 3 novembre 2026, jusqu'à la création du compte `horsfiltre-preprod` |
| 0009 | Nouvelle direction du site : un objet animé par page | 31 décembre 2026 | Proposée |
| 0010 | Surveiller la production, et ne réveiller quelqu'un que si c'est utile | 1er janvier 2027 | Proposée |
| 0011 | Appliquer l'infrastructure de production depuis GitHub | 1er janvier 2027 | Proposée |
| 0012 | Mesurer l'audience avec PostHog, et demander l'accord sans gêner | 1er janvier 2027 | Proposée |
| 0013 | Empêcher une personne de remplir l'agenda | 1er janvier 2027 | Acceptée |
| 0014 | L'administration s'ouvre sur ce qu'il faut traiter | 1er janvier 2027 | Proposée |
| 0015 | Piloter : où l'on perd du monde, et une seule chose à faire | 1er janvier 2027 | Acceptée |
| 0016 | Montrer de vraies heures sur l'accueil | 1er janvier 2027 | Acceptée |
| 0017 | Relecture complète du 1er janvier 2027 | 1er janvier 2027 | Acceptée |
| 0018 | Les Coulisses, un noyau et des modules | 1er janvier 2027 | Proposée |
| 0019 | Le moteur de CV | 1er janvier 2027 | Proposée |
| 0020 | Les rendez-vous de suivi dans Les Coulisses | 1er janvier 2027 | Proposée |
| 0021 | Les alertes | 1er janvier 2027 | Proposée |
| 0022 | La messagerie, d’abord les mots | 1er janvier 2027 | Proposée |
| 0023 | Le coffre des vocaux, des photos et des documents | 2 janvier 2027 | Proposée |
| 0024 | Les stickers, et le fond qui s’enlève dans le téléphone | 2 janvier 2027 | Proposée |
| 0025 | La banque publique, les vidéos, et les préférés d’abord | 2 janvier 2027 | Proposée |
| 0026 | Une seule veille, un seul écran, une seule sonnerie | 2 janvier 2027 | Proposée |
| 0027 | Les Coulisses en production, fermées aux candidats | 2 janvier 2027 | Proposée |
| 0028 | Le moteur de CV en production | 2 janvier 2027 | Proposée |
| 0029 | Effacer un candidat, vraiment | 2 janvier 2027 | Proposée |

Le numéro 0007 de la page d'accueil n'est pas chronologique : il évite de renuméroter les ADR 0004 à 0006, déjà cités par le prompt maître.
