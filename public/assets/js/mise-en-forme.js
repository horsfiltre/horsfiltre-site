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

// Le bas de l'écran sur iPhone. Safari peint lui-même la zone derrière sa barre avec la couleur de fond du site : sous une scène grise
// ou noire, cela faisait une bande blanche (vu le 1er janvier 2027). On donne au fond la couleur de ce qui est affiché juste au-dessus.
(function (d) {
  'use strict';
  var main = d.querySelector('main');
  if (!main) return;
  var BLANC = 'rgb(255, 255, 255)', attente = 0, derniere = '';
  function opaque(c) { return /^rgb\(/.test(c); }
  function couleur(e) {
    var s = getComputedStyle(e), degrade = s.backgroundImage.match(/rgb\([^)]*\)/g);
    return opaque(s.backgroundColor) ? s.backgroundColor : degrade ? degrade[degrade.length - 1] : BLANC;
  }
  // Ce qui comptait sur le blanc du site le porte maintenant lui-même.
  function blanchir() { [main].concat([].slice.call(d.querySelectorAll('footer.pied, .mesure-info'))).forEach(function (e) { if (couleur(e) === BLANC) e.style.backgroundColor = BLANC; }); }
  [].forEach.call(d.querySelectorAll('.scene'), function (s) { var i = s.firstElementChild, t = i && getComputedStyle(i); if (t && !opaque(t.backgroundColor) && t.backgroundImage === 'none') i.style.backgroundColor = couleur(s); });
  function suivre() {
    attente = 0;
    var bas = innerHeight - 2, c = BLANC, sections = main.children;
    for (var i = 0; i < sections.length; i++) { var r = sections[i].getBoundingClientRect(); if (r.top <= bas && r.bottom > bas) { c = couleur(sections[i]); break; } }
    if (c !== derniere) { derniere = c; d.body.style.backgroundColor = c; }
  }
  blanchir(); suivre();
  addEventListener('load', blanchir, { once: true });
  function demander() { if (!attente) attente = requestAnimationFrame(suivre); }
  addEventListener('scroll', demander, { passive: true }); addEventListener('resize', demander);
})(document);
