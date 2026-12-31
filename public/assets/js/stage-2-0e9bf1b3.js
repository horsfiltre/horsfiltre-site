
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)],doux=matchMedia('(prefers-reduced-motion:reduce)').matches,borne=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const SRC=DEPART.then(()=>fetch('/assets/film/objectif-7adc26e6f2.json')).then(r=>r.json()),A=22,BT=50,N=90;
async function film(avance=9){const L=await SRC,n=L.length,M=new Map(),E=new Map();let ici=0,sens=1,der=null,cb=null;
 const blob=s=>{const b=atob(s),a=new Uint8Array(b.length);for(let i=0;i<a.length;i++)a[i]=b.charCodeAt(i);return new Blob([a],{type:'image/webp'})},utile=i=>{const d=(i-ici)*sens;return d>=-2&&d<=avance};
 const lire=i=>{if(i<0||i>=n||M.has(i))return;if(E.has(i))return E.get(i);const p=createImageBitmap(blob(L[i])).then(b=>{E.delete(i);if(!utile(i)){b.close();return}M.set(i,b);if(i===ici&&cb)cb(b,i)}).catch(()=>E.delete(i));E.set(i,p);return p};
 const autour=()=>{for(let j=0;j<=avance;j++)lire(ici+sens*j);for(const[i,b]of M)if(!utile(i)&&b!==der){b.close();M.delete(i)}};
 return{montrer(i,f){i=borne(i,0,n-1);if(i!==ici)sens=i>ici?1:-1;ici=i;cb=(b,k)=>{f(b,k);der=b};const b=M.get(i);if(b)cb(b,i);autour()},pret(i){ici=i;sens=1;autour();return Promise.all([...Array(avance+1)].map((_,j)=>E.get(i+j)))},repos(){for(const[i,b]of M)if(b!==der){b.close();M.delete(i)}}}}

class Vue{constructor(el){this.x=$('canvas',el).getContext('2d');this.el=el;this.f=film()}
 async va(k){const f=await this.f;f.montrer(k,b=>{this.x.clearRect(0,0,1040,832);this.x.drawImage(b,0,0)})}
 async joue(a,b,ips){if(doux){this.va(b);return}const f=await this.f;await f.pret(a);const t0=performance.now();let k=-1;const g=t=>{const i=Math.min(b,a+Math.floor((t-t0)/1000*ips));if(i!==k){k=i;this.va(i)}if(i<b)requestAnimationFrame(g)};requestAnimationFrame(g)}}
const V={};$$('.im').forEach(e=>V[e.dataset.i]=new Vue(e));V.haut.joue(0,A-1,15);V.tour.va(A-1);V.fin.va(A+BT);
const une=(el,f,s=.45)=>new IntersectionObserver((l,o)=>l.forEach(e=>{if(e.isIntersecting){o.disconnect();f()}}),{threshold:s}).observe(el);une(V.fin.el,()=>V.fin.joue(A+BT,N-1,15),.5);
const io=new IntersectionObserver(l=>l.forEach(e=>{if(e.isIntersecting){e.target.classList.add('vu');io.unobserve(e.target)}}),{threshold:.15});$$('.monte').forEach(e=>io.observe(e));
const choix=(seg,f)=>$$('button',seg).forEach((b,i)=>b.onclick=()=>{$$('button',seg).forEach(q=>q.setAttribute('aria-pressed',q===b));seg.style.setProperty('--k',i);f(b,i)});
/* messages */
const M=[{h:'Vos dates, et une raison d’écrire à&nbsp;elle.',m:'Bonjour,\nJe suis en [votre formation], à [votre école]. Je cherche un stage du [date] au [date], avec une convention.\nJ’ai vu que vous [ce qui vous a plu chez elle]. J’aimerais apprendre [une chose précise].\nPuis-je vous envoyer mon CV\u00a0?\nBonne journée,\n[Votre prénom et votre nom]'},{h:'Une semaine sans réponse&nbsp;? Relancez une&nbsp;fois.',m:'Bonjour,\nJe me permets de revenir vers vous au sujet de mon stage. Mes dates n’ont pas changé\u00a0: du [date] au [date]. Est-ce encore possible\u00a0?\nBonne journée,\n[Votre prénom et votre nom]'},{h:'Cherchez trois réponses avant d’y&nbsp;aller.',l:[['Qui va me recevoir\u00a0?','Demandez-le par message, dès qu’on vous propose une date.'],['Combien y aura-t-il d’étapes\u00a0?','La question est normale. Elle montre que vous vous organisez.'],['Qu’attend-on de moi le premier mois\u00a0?','Gardez-la pour la fin de l’entretien.']]}],mg=$('.msg');
function mess(i){const q=M[i];mg.innerHTML=`<div class="dg"><h3>${q.h}</h3>${q.l?`<ol>${q.l.map(([a,b])=>`<li><b>${a}</b>${b}</li>`).join('')}</ol>`:''}</div>`+(q.m?`<div class="mod">${q.m.replace(/\[(.*?)\]/g,'<u>$1</u>').replace(/\n/g,'<br>')}<button type="button">Copier</button></div>`:'');const c=$('.mod button',mg);if(c)c.onclick=async()=>{let ok=0;try{await navigator.clipboard.writeText(q.m);ok=1}catch(e){const t=document.createElement('textarea');t.value=q.m;document.body.append(t);t.select();try{ok=document.execCommand('copy')}catch(e){}t.remove()}c.textContent=ok?'Copié':'Sélectionnez le texte';setTimeout(()=>c.textContent='Copier',1800)}}mess(0);choix($('#message .seg'),(b,i)=>mess(i));
$$('.plus').forEach(c=>{const b=document.createElement('button'),t=$('h3',c).textContent;b.setAttribute('aria-expanded','false');b.setAttribute('aria-label','En savoir plus : '+t);b.onclick=()=>b.setAttribute('aria-expanded',c.classList.toggle('la'));c.append(b)});
/* l'objectif */
const st=$('#tour'),it=$('#tour .im'),ti=$('#tour .tx'),oe=$('.oe'),of=$('.oe .f'),on=$('.oe .n'),lg=$('.lg'),ctl=$('.ctl'),sg=$('.ctl .seg'),mp=$('#mp'),vo=$('.voile'),res=$('.res'),b1=$('#haut .btn'),b2=$('#fin .btn'),ds=x=>x*x*(3-2*x);
const SV=[['Un exposé à&nbsp;quatre.','J’ai réparti les tâches et relancé les&nbsp;retards.','Rendu à&nbsp;l’heure.'],['Un petit boulot du&nbsp;samedi.','J’ai tenu la caisse, même aux heures&nbsp;pleines.','Elle était&nbsp;juste.'],['Une&nbsp;association.','J’ai trouvé la salle et prévenu tout le&nbsp;monde.','La salle était&nbsp;pleine.'],['Mon petit&nbsp;frère.','Je lui ai expliqué ses maths autrement, chaque&nbsp;soir.','Il a&nbsp;compris.']];
let kt=-1,att=0,net=-1,main_=false,larg=1,haut_=1,dia=1;
function souvenir(i){of.innerHTML=SV[i][0];on.innerHTML=SV[i][1]+'<b>'+SV[i][2]+'</b>'}souvenir(0);
const pc=$$('.mp span');function point(f){if(Math.abs(f-net)<.002)return;net=f;const u=dia/360,a=borne(1-(f-.18)/.34),b=borne((f-.36)/.30);of.style.opacity=a.toFixed(3);of.style.filter=`blur(${((2.6+f*22)*u).toFixed(2)}px)`;on.style.opacity=b.toFixed(3);on.style.filter=f>.97?'none':`blur(${((1-f)*17*u).toFixed(2)}px)`;mp.style.setProperty('--v',f*100+'%');if(document.activeElement!==mp||!main_)mp.value=Math.round(f*100);pc[0].classList.toggle('on',f<.5);pc[1].classList.toggle('on',f>=.5);lg.textContent=f<.5?'Ce que vous appelez «\u00a0rien\u00a0»':'Ce qu’une entreprise y voit'}
mp.oninput=()=>{main_=true;point(mp.value/100)};let an_;function glisse(a,b,ms){cancelAnimationFrame(an_);const t0=performance.now();const g=t=>{const q=borne((t-t0)/ms);point(a+(b-a)*ds(q));if(q<1)an_=requestAnimationFrame(g)};doux?point(b):an_=requestAnimationFrame(g)}
choix(sg,(b,i)=>{main_=true;const v=net;souvenir(i);net=-1;point(.001);glisse(0,.24,700)});
function mesure(){larg=innerWidth;haut_=innerHeight-54;dia=it.offsetWidth*.435;net=-1}mesure();addEventListener('resize',()=>{mesure();suivre()});
function suivre(){att=0;res.classList.toggle('la',b1.getBoundingClientRect().bottom<54&&b2.getBoundingClientRect().top>innerHeight-20);$('header').classList.toggle('nuit',$('#fin').getBoundingClientRect().top<=56);
 if(doux){if(kt<0){kt=0;V.tour.va(A+BT-1);ti.classList.add('no');oe.style.opacity=1;ctl.classList.add('la');point(1)}return}
 const r=st.getBoundingClientRect(),p=borne((54-r.top)/(r.height-innerHeight)),k=A-1+Math.round(borne((p-.05)/.37)*BT);if(k!==kt){kt=k;V.tour.va(k)}
 const w0=Math.min(860,larg*1.18,haut_*1.32),s0=w0/it.offsetWidth,e=ds(borne((p-.05)/.34)),z=ds(borne((p-.87)/.115))**1.5,plein=Math.hypot(larg,haut_*1.25)/dia*1.06,sc=(s0+(1-s0)*e)*(1+(plein-1)*z),cy=it.offsetTop,dy=(haut_*.57-cy)*(1-e);
 it.style.transform=`translate(-50%,-50.3%) translateY(${dy.toFixed(1)}px) scale(${sc.toFixed(4)})`;
 ti.classList.toggle('no',p>.17);oe.style.opacity=(borne((p-.375)/.035)*(1-borne((p-.865)/.03))).toFixed(3);vo.style.opacity=borne((p-.955)/.04).toFixed(3);
 if(p<.40)main_=false;if(!main_)point(borne((p-.445)/.15));
 lg.classList.toggle('la',p>.40&&p<.63);ctl.classList.toggle('la',p>.645&&p<.865)}
addEventListener('scroll',()=>{att||(att=requestAnimationFrame(suivre))},{passive:true});suivre();
