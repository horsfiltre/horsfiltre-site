// Le filet de sécurité de la mise en forme, sur toutes les pages. Pendant les quelques secondes d'une mise en ligne, un visiteur peut recevoir la
// nouvelle page sans sa feuille de style, et son navigateur garde cette erreur des heures (arrivé le 1er janvier 2027). On la redemande
// alors sous une autre adresse, trois fois au plus. Ce fichier ne doit jamais changer de nom :
// c'est ce qui garantit qu'il existe dans la version d'avant comme dans la nouvelle.
(function (d) {
  'use strict';
  // Une réponse refusée laisse parfois une feuille vide : on regarde s'il y a vraiment des règles dedans.
  function chargee(lien) { try { return !!lien.sheet && lien.sheet.cssRules.length > 0; } catch (e) { return false; } }
  function reparer(lien, essai) {
    if (essai > 3 || chargee(lien)) return;
    var neuf = lien.cloneNode();
    neuf.href = lien.href.split('?')[0] + '?r=' + Date.now();
    neuf.onload = function () { lien.remove(); };
    neuf.onerror = function () { neuf.remove(); setTimeout(reparer, 1500 * essai, lien, essai + 1); };
    lien.after(neuf);
  }
  function verifier() { [].forEach.call(d.querySelectorAll('link[rel=stylesheet][href^="/assets/"]'), function (l) { reparer(l, 1); }); }
  if (d.readyState === 'complete') verifier(); else addEventListener('load', verifier, { once: true });
})(document);
