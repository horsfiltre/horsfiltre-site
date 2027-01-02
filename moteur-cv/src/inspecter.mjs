// Ce que le PDF a le droit de contenir : du texte, des polices, des liens web. Ni programme, ni pièce jointe, ni formulaire.
import { inflateSync } from 'node:zlib';
const INTERDIT = /\/(?:JavaScript|JS|Launch|SubmitForm|ImportData|ResetForm|GoToR|GoToE|EmbeddedFiles?|Filespec|RichMedia|Rendition|Movie|Sound|Screen|XFA|AcroForm|AA|Encrypt|ObjStmX|Names\s*\[\s*\(.*?\.js)(?![A-Za-z])/;
/* ce qui change la fenêtre du lecteur : plein écran, menus cachés. Une page qui se fait passer pour autre chose commence ainsi. */
const FENETRE = /\/(?:FullScreen|HideMenubar|HideToolbar|HideWindowUI)(?![A-Za-z])/;
const SORTES = new Set(['Type1', 'Type1C', 'Link', 'Form']);
const nom = (s) => s.replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
export const inspecter = (pdf, pagesMax = 6) => {
  const s = pdf.toString('latin1'), non = (r) => ({ ok: false, raison: r });
  if (!s.startsWith('%PDF-1.') || !/%%EOF\s*$/.test(s)) return non('pas un PDF');
  const textes = []; let hors = '', i = 0, flux = 0, total = 0;
  for (;;) {
    const a = s.indexOf('stream\n', i), a2 = s.indexOf('stream\r\n', i), d = a < 0 ? a2 : a2 < 0 ? a : Math.min(a, a2);
    if (d < 0) { hors += s.slice(i); break; }
    const b = d + (s[d + 6] === '\r' ? 8 : 7), tete = nom(s.slice(Math.max(i, s.lastIndexOf(' obj', d)), d)), lg = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(tete);
    if (!lg) return non('flux sans longueur'); const e = b + Number(lg[1]); const z = /^\s*endstream/.exec(s.slice(e, e + 12)); if (!z) return non('flux mal fermé');
    hors += s.slice(i, d); if (++flux > 600) return non('trop de flux');
    if (/\/Type\s*\/ObjStm|\/First\b/.test(tete)) { if (/\/Filter/.test(tete) && !/\/Filter\s*\/FlateDecode/.test(tete)) return non('flux inconnu'); try { const t = /\/Filter/.test(tete) ? inflateSync(pdf.subarray(b, e), { maxOutputLength: 5_000_000 }) : pdf.subarray(b, e); total += t.length; if (total > 20_000_000) return non('trop lourd'); textes.push(t.toString('latin1')); } catch { return non('flux illisible'); } }
    else if (/\/Subtype\s*\/Image/.test(tete)) return non('image');
    /* le reste, pages et polices, n'est pas lu mais mesuré : une page de quelques kilo-octets peut en cacher des milliards */
    else if (/\/FlateDecode/.test(tete)) { try { total += inflateSync(pdf.subarray(b, e), { maxOutputLength: 20_000_000 }).length; } catch { return non('flux illisible'); } if (total > 20_000_000) return non('trop lourd'); }
    i = e + z[0].length;
  }
  const tout = nom([hors, ...textes].join('\n')).replace(/\/CharSet\s*\([\w.\/\s-]*\)/g, '').replace(/\/Differences\s*\[[^\]<>()]*\]/g, ''), x = INTERDIT.exec(tout); if (x) return non(x[0]);
  const f = FENETRE.exec(tout); if (f) return non(f[0]);
  for (const m of tout.matchAll(/\/Subtype\s*(?:\/(\w+)|(.))/g)) if (!SORTES.has(m[1])) return non('sorte ' + (m[1] ?? m[2]));
  for (const m of tout.matchAll(/\/S\s*\/(\w+)/g)) if (!['URI', 'GoTo', 'D', 'r', 'R', 'Transparency'].includes(m[1])) return non('action ' + m[1]);
  /* chaque /URI est soit le type de l'action, soit une adresse écrite en clair */
  for (const m of tout.matchAll(/\/URI(?![A-Za-z])(?=\s*([\s\S]{0,12}))/g)) {
    const type = /\/S\s*$/.test(tout.slice(Math.max(0, m.index - 12), m.index));
    if (!type && !/^\((?:https?:\/\/|mailto:|tel:)/i.test(m[1])) return non('lien ' + m[1].slice(0, 12));
  }
  const pages = (tout.match(/\/Type\s*\/Page(?![A-Za-z])/g) ?? []).length; if (!pages) return non('aucune page'); if (pages > pagesMax) return non('trop de pages');
  return { ok: true, pages };
};
