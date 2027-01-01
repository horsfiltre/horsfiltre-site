# ADR-0021 : les alertes

- Statut : proposée, à l’essai sur la préproduction
- Date : 1er janvier 2027

## Décision

1. **Les modules n'envoient rien.** Ils disent ce qui attend l'équipe (`aFaire`) et ce qui attend le candidat (`nouvelles`). Le cœur des alertes compare avec ce qui était connu, et prévient de ce qui vient d'apparaître. Une nouvelle fonction a donc ses alertes sans code d'envoi.
2. **Web Push, sans dépendance** (RFC 8291 et 8292). Le contenu est chiffré pour l'appareil. Seuls les services d'Apple, Google, Mozilla et Microsoft sont appelés. La clé de signature se déduit du secret existant : pas de secret de plus.
3. **Une fois, pas deux.** L'écriture conditionnelle précède l'envoi.
4. **L'e-mail en secours.** Sans appareil : un message qui regroupe, après dix minutes. Pour l'équipe, une chose urgente encore là après dix minutes s'écrit aussi. Pour un candidat, jamais entre 21 h et 8 h, sauf un rendez-vous qui commence.
5. **Un rendez-vous fixé ou annulé s'écrit toujours**, avec l'événement de calendrier.
6. **Écran verrouillé** : un prénom, une entreprise. Jamais le contenu d'un message.

## Conséquences

- Un passage toutes les cinq minutes (`handlerAlertes`), à déclarer dans Terraform avant la production.
- Sur iPhone, les alertes demandent que la page soit posée sur l'écran d'accueil. L'écran l'explique.
- Changer le secret des jetons change la clé : chaque appareil se réinscrit à sa prochaine ouverture.
