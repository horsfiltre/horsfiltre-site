
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)],doux=matchMedia('(prefers-reduced-motion:reduce)').matches,borne=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
/* FILM : mettre true quand boussole.json existe, et retirer la classe « vide » des .im */
const FILM=true,SRC=FILM?DEPART.then(()=>fetch('/assets/film/boussole-60eb655d2b.json')).then(r=>r.json()):null,A=22,BT=50,N=90;
async function film(avance=9){const L=await SRC,n=L.length,M=new Map(),E=new Map();let ici=0,sens=1,der=null,cb=null;
 const blob=s=>{const b=atob(s),a=new Uint8Array(b.length);for(let i=0;i<a.length;i++)a[i]=b.charCodeAt(i);return new Blob([a],{type:'image/webp'})},utile=i=>{const d=(i-ici)*sens;return d>=-2&&d<=avance};
 const lire=i=>{if(i<0||i>=n||M.has(i))return;if(E.has(i))return E.get(i);const p=createImageBitmap(blob(L[i])).then(b=>{E.delete(i);if(!utile(i)){b.close();return}M.set(i,b);if(i===ici&&cb)cb(b,i)}).catch(()=>E.delete(i));E.set(i,p);return p};
 const autour=()=>{for(let j=0;j<=avance;j++)lire(ici+sens*j);for(const[i,b]of M)if(!utile(i)&&b!==der){b.close();M.delete(i)}};
 return{montrer(i,f){i=borne(i,0,n-1);if(i!==ici)sens=i>ici?1:-1;ici=i;cb=(b,k)=>{f(b,k);der=b};const b=M.get(i);if(b)cb(b,i);autour()},pret(i){ici=i;sens=1;autour();return Promise.all([...Array(avance+1)].map((_,j)=>E.get(i+j)))},repos(){for(const[i,b]of M)if(b!==der){b.close();M.delete(i)}}}}

class Vue{constructor(el){this.x=$('canvas',el).getContext('2d');this.el=el;this.f=film()}
 async va(k){const f=await this.f;f.montrer(k,b=>{this.x.clearRect(0,0,1040,832);this.x.drawImage(b,0,0)})}
 async joue(a,b,ips){if(doux){this.va(b);return}const f=await this.f;await f.pret(a);const t0=performance.now();let k=-1;const g=t=>{const i=Math.min(b,a+Math.floor((t-t0)/1000*ips));if(i!==k){k=i;this.va(i)}if(i<b)requestAnimationFrame(g)};requestAnimationFrame(g)}}
const V={};if(FILM){$$('.im').forEach(e=>V[e.dataset.i]=new Vue(e));V.haut.joue(0,A-1,15);V.tour.va(A-1);V.fin.va(A+BT);new IntersectionObserver((l,o)=>l.forEach(e=>{if(e.isIntersecting){o.disconnect();V.fin.joue(A+BT,N-1,15)}}),{threshold:.5}).observe(V.fin.el);SRC.then(L=>{const i=new Image;i.onload=()=>$('.cd canvas').getContext('2d').drawImage(i,0,0);i.src='data:image/webp;base64,'+L[91]})}
const io=new IntersectionObserver(l=>l.forEach(e=>{if(e.isIntersecting){e.target.classList.add('vu');io.unobserve(e.target)}}),{threshold:.15});$$('.monte').forEach(e=>io.observe(e));
$$('.plus').forEach(c=>{const b=document.createElement('button'),t=$('h3',c).textContent;b.setAttribute('aria-expanded','false');b.setAttribute('aria-label','En savoir plus : '+t);b.onclick=()=>b.setAttribute('aria-expanded',c.classList.toggle('la'));c.append(b)});
const cp=$('.mod button');cp.onclick=async()=>{const t=$('.mod span').innerText;let ok=0;try{await navigator.clipboard.writeText(t);ok=1}catch(e){}cp.textContent=ok?'Copié':'Sélectionnez le texte';setTimeout(()=>cp.textContent='Copier',1800)};
/* la boussole */
const im=$('#tour .im'),st=$('#tour'),tx=$$('#tour .tx>div'),bx=$('.av_'),cd=$('.cd'),ai=$('.cd canvas'),rp=$('.rp'),res=$('.res'),b1=$('#haut .btn'),b2=$('#fin .btn');let att=0,ph=-1,kt=-1,p=0;
const PE=innerWidth<800,AV=[['Prends une voie sûre.',PE?70:72,PE?25:33],['Tes amis savent, eux.',PE?70:80,PE?75:70],['Tu vas perdre une année.',PE?33:28,PE?83:80],['Alors, tu veux faire quoi\u00a0?',PE?62:22,PE?91:30]];bx.innerHTML=AV.map(([t,x,y],i)=>`<b style="left:${x}%;top:${PE&&i?`calc(var(--cy) + 80px + var(--d)*.456 + ${i-1}*max(45px,min(54px,7.7svh)))`:y+'%'}">«\u00a0${t}\u00a0»</b>`).join('');const BB=$$('b',bx);
const Q=[['Qu’est-ce que vous faites sans qu’on vous le demande\u00a0?','Cherchez dans votre semaine, pas dans vos rêves.'],['Pour quoi vient-on vous demander de l’aide\u00a0?','Les autres voient souvent vos points forts avant vous.'],['Qu’est-ce que vous ne voulez plus revivre\u00a0?','Un refus clair, c’est déjà une direction.'],['Qu’est-ce qui compte dans votre vie réelle\u00a0?','Budget, distance, durée\u00a0: ce ne sont pas des excuses, ce sont vos repères.']];
/* aiguille : ressort amorti, comme une vraie */
let an=0,vi=0,ci=0,raf=0,t1=0;function aiguille(t){raf=0;const d=Math.min(.032,(t-t1)/1000||.016);t1=t;vi+=(-(an-ci)*46-vi*4.4)*d;an+=vi*d;ai.style.transform=`rotate(${an.toFixed(2)}deg)`;if(Math.abs(vi)>.15||Math.abs(an-ci)>.08)raf=requestAnimationFrame(aiguille)}
function vers(c){let e=(c-an)%360;if(e>180)e-=360;if(e<-180)e+=360;ci=an+e;if(doux){an=ci;ai.style.transform=`rotate(${an}deg)`}else if(!raf){t1=performance.now();raf=requestAnimationFrame(aiguille)}}
const lire_=i=>rp.innerHTML=`<b>${Q[i][0]}</b><p>${Q[i][1]}</p>`;lire_(0);$$('button',cd).forEach((b,i,l)=>b.onclick=()=>{l.forEach(e=>e.setAttribute('aria-pressed',e===b));vers(i*90);rp.classList.add('ch');setTimeout(()=>{lire_(i);rp.classList.remove('ch')},doux?0:200)});
function etape(k){if(k===ph)return;ph=k;tx.forEach((e,i)=>{e.classList.toggle('la',i===k);e.classList.toggle('passe',i<k)});const o=k===2;if(o&&!cd.classList.contains('la')){an=0;vi=0;vers(90*$$('button',cd).findIndex(b=>b.getAttribute('aria-pressed')==='true'))}cd.classList.toggle('la',o);rp.classList.toggle('la',o)}
function suivre(){att=0;res.classList.toggle('la',b1.getBoundingClientRect().bottom<54&&b2.getBoundingClientRect().top>innerHeight-20);$('header').classList.toggle('nuit',$('#fin').getBoundingClientRect().top<=56);
 if(doux){etape(2);im.style.setProperty('--m','13%');bx.style.display='none';if(FILM&&kt<0){kt=0;V.tour.va(90)}return}
 const r=st.getBoundingClientRect();p=borne((54-r.top)/(r.height-innerHeight));if(FILM){const k=p>=.78?90:A-1+Math.round(borne((p-.10)/.66)*BT);if(k!==kt){kt=k;V.tour.va(k)}}
 const g=borne((p-.46)/.28),w=1-g*g*(3-2*g);im.style.transform=`translate(-50%,-50%) translateY(${(w*(PE?56:64)).toFixed(1)}px) scale(${(1-(PE?.26:.2)*w).toFixed(4)})`;im.style.setProperty('--m',(7+6*(1-w)).toFixed(2)+'%');
 BB.forEach((b,i)=>{const v=p<.22+i*.09;b.style.opacity=v?1:0;b.style.transform=`translate(-50%,-50%) translate(${v?0:(AV[i][1]>50?120:-120)}px,0)`});etape(p<.22?0:p<.78?1:2)}
addEventListener('scroll',()=>{att||(att=requestAnimationFrame(suivre))},{passive:true});addEventListener('resize',suivre);suivre();
