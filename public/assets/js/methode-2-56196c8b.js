
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)],doux=matchMedia('(prefers-reduced-motion:reduce)').matches,borne=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const SRC=DEPART.then(()=>fetch('/assets/film/methode-2422767df3.json')).then(r=>r.json()),A=24,BT=66,N=90;
async function film(avance=9){const L=await SRC,n=L.length,M=new Map(),E=new Map();let ici=0,sens=1,der=null,cb=null;
 const blob=s=>{const b=atob(s),a=new Uint8Array(b.length);for(let i=0;i<a.length;i++)a[i]=b.charCodeAt(i);return new Blob([a],{type:'image/webp'})},utile=i=>{const d=(i-ici)*sens;return d>=-2&&d<=avance};
 const lire=i=>{if(i<0||i>=n||M.has(i))return;if(E.has(i))return E.get(i);const p=createImageBitmap(blob(L[i])).then(b=>{E.delete(i);if(!utile(i)){b.close();return}M.set(i,b);if(i===ici&&cb)cb(b,i)}).catch(()=>E.delete(i));E.set(i,p);return p};
 const autour=()=>{for(let j=0;j<=avance;j++)lire(ici+sens*j);for(const[i,b]of M)if(!utile(i)&&b!==der){b.close();M.delete(i)}};
 return{montrer(i,f){i=borne(i,0,n-1);if(i!==ici)sens=i>ici?1:-1;ici=i;cb=(b,k)=>{f(b,k);der=b};const b=M.get(i);if(b)cb(b,i);autour()},pret(i){ici=i;sens=1;autour();return Promise.all([...Array(avance+1)].map((_,j)=>E.get(i+j)))},repos(){for(const[i,b]of M)if(b!==der){b.close();M.delete(i)}}}}

class Vue{constructor(el){this.x=$('canvas',el).getContext('2d');this.el=el;this.f=film()}
 async va(k){const f=await this.f;f.montrer(k,b=>{this.x.clearRect(0,0,860,963);this.x.drawImage(b,0,0)})}
 async joue(a,b,ips){if(doux){this.va(b);return}const f=await this.f;await f.pret(a);const t0=performance.now();let k=-1;const g=t=>{const i=Math.min(b,a+Math.floor((t-t0)/1000*ips));if(i!==k){k=i;this.va(i)}if(i<b)requestAnimationFrame(g)};requestAnimationFrame(g)}}
const V={};$$('.im').forEach(e=>V[e.dataset.i]=new Vue(e));V.haut.joue(0,A-1,16);V.tour.va(A-1);V.fin.va(N-1);
const une=(el,f,s=.45)=>new IntersectionObserver((l,o)=>l.forEach(e=>{if(e.isIntersecting){o.disconnect();f()}}),{threshold:s}).observe(el);new IntersectionObserver(l=>l.forEach(e=>{if(e.isIntersecting&&!doux){V.fin.el.classList.remove('sonne');void V.fin.el.offsetWidth;V.fin.el.classList.add('sonne');navigator.vibrate&&navigator.userActivation?.hasBeenActive&&navigator.vibrate([80,60,80])}}),{threshold:.6}).observe(V.fin.el);
const io=new IntersectionObserver(l=>l.forEach(e=>{if(e.isIntersecting){e.target.classList.add('vu');io.unobserve(e.target)}}),{threshold:.15});$$('.monte').forEach(e=>io.observe(e));
$$('.plus').forEach(c=>{const b=document.createElement('button'),t=$('h3',c).textContent;b.setAttribute('aria-expanded','false');b.setAttribute('aria-label','En savoir plus : '+t);b.onclick=()=>b.setAttribute('aria-expanded',c.classList.toggle('la'));c.append(b)});
/* message */
const TM='Bonjour,\nMerci pour votre invitation. Pour bien me préparer, pourriez-vous me dire qui je vais rencontrer, combien de temps prévoir, et s’il y aura un test\u00a0?\nBonne journée,\n[Votre prénom et votre nom]';$('.msg').innerHTML=TM.replace(/\[(.*?)\]/g,'<u>$1</u>').replace(/\n/g,'<br>');
const cp=$('.mod button');cp.onclick=async()=>{let ok=0;try{await navigator.clipboard.writeText(TM);ok=1}catch(e){const t=document.createElement('textarea');t.value=TM;document.body.append(t);t.select();try{ok=document.execCommand('copy')}catch(e){}t.remove()}cp.textContent=ok?'Copié':'Sélectionnez le texte';setTimeout(()=>cp.textContent='Copier',1800)};
/* trente secondes */
const EB=$('.essai .btn'),EN=$('.n_'),ED=$('.d_'),EC=$$('.essai circle')[1];let et=0;const ET=['Qui êtes-vous\u00a0?','Pourquoi cette entreprise\u00a0?','Quand êtes-vous disponible\u00a0?'];
EB.onclick=()=>{if(et){cancelAnimationFrame(et);et=0;EB.textContent='Recommencer';ED.textContent='Vous pouvez reprendre quand vous voulez.';return}EB.textContent='Arrêter';const t0=performance.now();let p=-1;const g=t=>{const s=(t-t0)/1000,i=Math.min(2,Math.floor(s/10));EN.textContent=Math.max(0,Math.ceil(30-s));EC.style.strokeDashoffset=289*(1-Math.min(1,s/30));if(i!==p){p=i;ED.textContent=ET[i]}if(s<30)et=requestAnimationFrame(g);else{et=0;EB.textContent='Recommencer';ED.textContent='Voilà. La deuxième fois est plus facile.'}};et=requestAnimationFrame(g)};
/* glisser pour répondre */
const gl=$('.gl'),gb=$('.gl button'),gs=$('.gl span'),rp=$('#fin .rep');let gx=0,g0=null;const gm=()=>gl.clientWidth-72,poser=x=>{gx=borne(x,0,gm());gb.style.transform=`translateX(${gx}px)`;gs.style.opacity=1-gx/gm()*1.4},repondre=()=>{gl.classList.add('ok');rp.classList.add('la');rp.focus({preventScroll:true})};
gb.onpointerdown=e=>{g0=e.clientX;gb.setPointerCapture(e.pointerId);gb.style.transition='none'};gb.onpointermove=e=>{if(g0!==null)poser(e.clientX-g0)};gb.onpointerup=gb.onpointercancel=()=>{if(g0===null)return;g0=null;if(gx>gm()*.82)return repondre();gb.style.transition='transform .5s cubic-bezier(.2,.8,.2,1)';poser(0)};gb.onclick=e=>{if(e.detail===0)repondre()};
/* le téléphone */
const st=$('#tour'),it=$('#tour .im'),tx=$$('#tour .tx>div'),res=$('.res'),b1=$('#haut .btn'),b2=$('#fin .gl');let kt=-1,att=0,ph=-2;
function etape(n){if(n===ph)return;ph=n;tx.forEach((e,i)=>{e.classList.toggle('la',i===n);e.classList.toggle('passe',i<n)})}
function suivre(){att=0;const nu=e=>{const r=e.getBoundingClientRect();return r.top<=56&&r.bottom>30};res.classList.toggle('la',b1.getBoundingClientRect().bottom<54&&b2.getBoundingClientRect().top>innerHeight-20);$('header').classList.toggle('nuit',nu($('#haut'))||nu(st)||nu($('#fin')));
 if(doux){if(kt<0){kt=0;V.tour.va(N-1)}return}
 const r=st.getBoundingClientRect(),p=borne((54-r.top)/(r.height-innerHeight)),q=borne((p-.03)/.90),k=A-1+Math.round(q*BT);if(k!==kt){kt=k;V.tour.va(k)}
 /* q : puce .20-.30, haut-parleur .47-.55, micro .67-.74, remonté 1 */
 const H=innerHeight-54,h=it.offsetHeight,f=borne((q-.80)/.18),gd=Math.min(1,H*.74/(h*.72)),sc=1+(gd-1)*f*f*(3-2*f),y=(H*.42-h*.5)*(1-f)+(H*.41-h*.525)*f;it.style.transform=`translate(-50%,${y.toFixed(1)}px) scale(${sc.toFixed(4)})`;
 etape(q<.012?-1:q<.095?0:q<.12?-1:q<.315?1:q<.37?1.5:q<.55?2:q<.575?2.5:q<.695?3:q<.93?3.5:4)}
addEventListener('scroll',()=>{att||(att=requestAnimationFrame(suivre))},{passive:true});addEventListener('resize',suivre);suivre();
