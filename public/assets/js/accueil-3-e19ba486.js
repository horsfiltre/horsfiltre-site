{
const $=s=>document.querySelector(s),N=61,cv=$('canvas'),x=cv.getContext('2d'),ec=$('.ecran'),tel=$('.tel'),rej=$('.rejouer'),doux=matchMedia('(prefers-reduced-motion:reduce)').matches;
const C=[[.38493,.16053],[.71051,.18838],[.60177,.80172],[.28249,.75199]],CX=320,CY=762.5;
document.querySelectorAll('.ecran i,.ecran b').forEach(e=>{e.style.left=CX+'px';e.style.top=CY+'px'});
function poser(){const w=tel.clientWidth,h=tel.clientHeight,[a,b,c,d]=C.map(p=>[p[0]*w,p[1]*h]),W=640,H=1380;
 const dx1=b[0]-c[0],dx2=d[0]-c[0],dx3=a[0]-b[0]+c[0]-d[0],dy1=b[1]-c[1],dy2=d[1]-c[1],dy3=a[1]-b[1]+c[1]-d[1],q=dx1*dy2-dx2*dy1,g=(dx3*dy2-dx2*dy3)/q,i=(dx1*dy3-dx3*dy1)/q;
 const m=[(b[0]-a[0]+g*b[0])/W,(d[0]-a[0]+i*d[0])/H,a[0],(b[1]-a[1]+g*b[1])/W,(d[1]-a[1]+i*d[1])/H,a[1],g/W,i/H];
 ec.style.transform=`matrix3d(${m[0]},${m[3]},0,${m[6]},${m[1]},${m[4]},0,${m[7]},0,0,1,0,${m[2]},${m[5]},0,1)`}
poser();addEventListener('resize',poser);
const jeux={},charger=async t=>jeux[t]||(jeux[t]=await film({"bleu": "/assets/film/bleu-02335e2ada.json", "violet": "/assets/film/violet-11d5213121.json"}[t]));
let t='bleu',ims,tour=0;
const gr=x.createLinearGradient(0,0,cv.width,0);[[0,0],[.02,0],[.24,1],[.76,1],[.98,0],[1,0]].forEach(([p,a])=>gr.addColorStop(p,`rgba(0,0,0,${a})`));
const image=k=>ims.montrer(k,b=>{x.clearRect(0,0,cv.width,cv.height);x.drawImage(b,0,0)});
function sonner(){ec.classList.add('la');if(!doux)tel.classList.add('sonne');rej.classList.add('la')}
function jouer(de=0){const moi=++tour;tel.classList.remove('sonne');ec.classList.remove('la');rej.classList.remove('la');if(doux){image(N-1);return sonner()}
 const t0=performance.now(),D=2200;image(de);(function pas(n){if(moi!==tour)return;const u=Math.min(1,(n-t0)/D);image(Math.round(de+(N-1-de)*u));u<1?requestAnimationFrame(pas):sonner()})(t0)}
async function choisir(n){t=n;document.documentElement.dataset.t=n;document.querySelectorAll('.teintes button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.t===n));const l=await charger(n);if(t!==n)return;await l.pret(doux?N-1:0);if(t!==n)return;ims=l;jouer()}
document.querySelectorAll('.teintes button').forEach(b=>b.onclick=()=>choisir(b.dataset.t));rej.onclick=()=>jouer();
choisir('bleu');
new IntersectionObserver(e=>{tel.style.visibility=e[0].isIntersecting?'':'hidden'},{rootMargin:'100px'}).observe($('section'));
const F=new Intl.DateTimeFormat('fr-FR',{weekday:'long',day:'numeric',month:'long'});
$('#cr').innerHTML=[[2,'18 h 30'],[4,'12 h 30'],[5,'10 h']].map(([j,h])=>{const d=new Date();d.setDate(d.getDate()+j);const s=F.format(d).replace(/ 1 /,' 1er ');return `<a href="/reserver/"><span>${s[0].toUpperCase()+s.slice(1)}</span><b>${h}</b></a>`}).join('');
}