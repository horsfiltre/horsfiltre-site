
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)],doux=matchMedia('(prefers-reduced-motion:reduce)').matches,borne=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const SRC=DEPART.then(()=>fetch('/assets/film/chaises-bc9bca705b.json')).then(r=>r.json()),A=26,BT=46,N=98;
async function film(avance=9){const L=await SRC,n=L.length,M=new Map(),E=new Map();let ici=0,sens=1,der=null,cb=null;
 const blob=s=>{const b=atob(s),a=new Uint8Array(b.length);for(let i=0;i<a.length;i++)a[i]=b.charCodeAt(i);return new Blob([a],{type:'image/webp'})},utile=i=>{const d=(i-ici)*sens;return d>=-2&&d<=avance};
 const lire=i=>{if(i<0||i>=n||M.has(i))return;if(E.has(i))return E.get(i);const p=createImageBitmap(blob(L[i])).then(b=>{E.delete(i);if(!utile(i)){b.close();return}M.set(i,b);if(i===ici&&cb)cb(b,i)}).catch(()=>E.delete(i));E.set(i,p);return p};
 const autour=()=>{for(let j=0;j<=avance;j++)lire(ici+sens*j);for(const[i,b]of M)if(!utile(i)&&b!==der){b.close();M.delete(i)}};
 return{montrer(i,f){i=borne(i,0,n-1);if(i!==ici)sens=i>ici?1:-1;ici=i;cb=(b,k)=>{f(b,k);der=b};const b=M.get(i);if(b)cb(b,i);autour()},pret(i){ici=i;sens=1;autour();return Promise.all([...Array(avance+1)].map((_,j)=>E.get(i+j)))},repos(){for(const[i,b]of M)if(b!==der){b.close();M.delete(i)}}}}

class Vue{constructor(el){this.x=$('canvas',el).getContext('2d');this.el=el;this.f=film()}
 async va(k){const f=await this.f;f.montrer(k,b=>{this.x.clearRect(0,0,800,688);this.x.drawImage(b,0,0)})}
 async joue(a,b,ips){if(doux){this.va(b);return}const f=await this.f;await f.pret(a);const t0=performance.now();let k=-1;const g=t=>{const i=Math.min(b,a+Math.floor((t-t0)/1000*ips));if(i!==k){k=i;this.va(i)}if(i<b)requestAnimationFrame(g)};requestAnimationFrame(g)}}
const V={};$$('.im').forEach(e=>V[e.dataset.i]=new Vue(e));V.haut.joue(0,A-1,15);V.tour.va(A-1);V.fin.va(A+BT);
const une=(el,f,s=.45)=>new IntersectionObserver((l,o)=>l.forEach(e=>{if(e.isIntersecting){o.disconnect();f()}}),{threshold:s}).observe(el);une(V.fin.el,()=>V.fin.joue(A+BT,N-1,15),.5);
const io=new IntersectionObserver(l=>l.forEach(e=>{if(e.isIntersecting){e.target.classList.add('vu');io.unobserve(e.target)}}),{threshold:.15});$$('.monte').forEach(e=>io.observe(e));
/* cent places */
const pl=$('.pl'),big=$('.big');pl.innerHTML=[...Array(100)].map((_,i)=>`<svg viewBox="0 0 34 44" style="--q:${(i%20)*.012+Math.floor(i/20)*.05}s"><path d="M9 5c3-3 13-3 16 0 2 4 1 12 1 15l3 5c-2 3-22 3-24 0l3-5c0-3-1-11 1-15z"/><path d="M10 29L6 41M24 29l4 12"/></svg>`).join('');const S=$$('svg',pl);let vb=0,ab;
function places(v){const e=Math.floor(v);S.forEach((s,i)=>{s.classList.toggle('la',i<=e&&i<Math.ceil(v));s.classList.toggle('mi',i===e&&v%1>0)});const d=vb,t0=performance.now();cancelAnimationFrame(ab);const g=t=>{const q=doux?1:borne((t-t0)/800);vb=d+(v-d)*(1-(1-q)**3);big.textContent=vb.toLocaleString('fr-FR',{minimumFractionDigits:1,maximumFractionDigits:1})+'\u00a0%';if(q<1)ab=requestAnimationFrame(g)};g(t0)}
const seg1=$('#marche .seg');$$('button',seg1).forEach((b,i)=>b.onclick=()=>{$$('button',seg1).forEach(q=>q.setAttribute('aria-pressed',q===b));$('#marche').classList.toggle('pro2',i===1);places(+b.dataset.v)});
une(pl,()=>{places(51.5);touche||setTimeout(()=>{touche||$$('button',seg1)[1].onclick()},2400)},.6);let touche=0;seg1.addEventListener('pointerdown',()=>touche=1);
/* traduire */
$('.off').insertAdjacentHTML('beforeend',[['2 ans d’expérience','Saurez-vous faire ce travail&nbsp;?','Un stage, une alternance ou un projet peut déjà répondre.'],['Autonome','Saurez-vous demander de l’aide avant d’être bloqué&nbsp;?','Racontez une fois où vous l’avez fait.'],['Maîtrise de nos outils','Apprenez-vous vite un outil nouveau&nbsp;?','Dites lequel vous avez appris en dernier, et comment.'],['Bon relationnel','Pourra-t-on compter sur vous&nbsp;?','Un travail d’équipe, même à l’école, compte.']].map(([a,b,c])=>`<button class="tr" aria-expanded="false"><span class="a_">${a}<i>Traduire</i></span><span class="b_"><b>${b}</b>${c}</span></button>`).join(''));$$('.tr').forEach(b=>b.onclick=()=>b.setAttribute('aria-expanded',b.classList.toggle('la')));
/* contrat */
const T={cdi:[['La fin','Aucune date prévue'],['L’essai, au plus','2 à 4 mois selon le poste'],['Renouveler l’essai','Une fois, si c’est écrit et que vous acceptez'],['Partir pendant l’essai','Prévenir 24 à 48\u00a0h avant']],cdd:[['La fin','Prévue dès le départ'],['L’essai, au plus','2 semaines, ou 1 mois si le contrat dépasse 6 mois'],['Renouveler l’essai','Jamais'],['Partir pendant l’essai','Prévenir 24 à 48\u00a0h avant']]},tab=$('.tab'),lig=k=>tab.innerHTML=T[k].map(([a,b])=>`<div><dt>${a}</dt><dd><span>${b}</span></dd></div>`).join('');lig('cdi');
$$('#contrat .seg button').forEach((b,i)=>b.onclick=()=>{$$('#contrat .seg button').forEach(q=>q.setAttribute('aria-pressed',q===b));$('#contrat').classList.toggle('pro2',i===1);tab.classList.add('ch');setTimeout(()=>{lig(b.dataset.k);tab.classList.remove('ch')},220)});
$$('.plus').forEach(c=>{const b=document.createElement('button'),t=$('h3',c).textContent;b.setAttribute('aria-expanded','false');b.setAttribute('aria-label','En savoir plus : '+t);b.onclick=()=>b.setAttribute('aria-expanded',c.classList.toggle('la'));c.append(b)});
/* défilement */
const st=$('#tour'),tx=$$('#tour .tx>div'),pt=$$('.pts i'),res=$('.res'),b1=$('#haut .btn'),b2=$('#fin .btn');let kt=-1,att=0;
function etape(n){tx.forEach((e,i)=>{e.classList.toggle('la',i===n);e.classList.toggle('passe',i<n)});pt.forEach((e,i)=>e.classList.toggle('la',i===n))}
function suivre(){att=0;res.classList.toggle('la',b1.getBoundingClientRect().bottom<54&&b2.getBoundingClientRect().top>innerHeight-20);$('header').classList.toggle('nuit',$('#fin').getBoundingClientRect().top<=56);
 if(doux){if(kt<0){kt=0;etape(2);V.tour.va(A+BT-1)}return}
 const r=st.getBoundingClientRect(),p=borne((54-r.top)/(r.height-innerHeight)),k=A-1+Math.round(borne((p-.20)/.55)*BT);if(k!==kt){kt=k;V.tour.va(k)}etape(p<.20?0:p<.66?1:2)}
addEventListener('scroll',()=>{att||(att=requestAnimationFrame(suivre))},{passive:true});addEventListener('resize',suivre);suivre();
