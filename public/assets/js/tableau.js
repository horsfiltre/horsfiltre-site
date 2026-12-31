// L'afficheur à palettes : il lit les choix du formulaire, sans rien changer au moteur de réservation.
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)],doux=matchMedia('(prefers-reduced-motion:reduce)').matches;
const SEM=['DIM','LUN','MAR','MER','JEU','VEN','SAM'],MOIS=['JANV','FÉVR','MARS','AVR','MAI','JUIN','JUIL','AOÛT','SEPT','OCT','NOV','DÉC'],DEUX=n=>String(n).padStart(2,'0');
const SUITE={sem:SEM,mois:MOIS,num:[...Array(31)].map((_,i)=>String(i+1)),h:[...Array(24)].map((_,i)=>DEUX(i)),m:[...Array(12)].map((_,i)=>DEUX(i*5))};
const face=(c,t)=>{const d=document.createElement('div');d.className='fp '+c;const s=document.createElement('span');s.textContent=t;s.style.setProperty('--k',Math.min(1,3/Math.max(3,t.length)*(t.length>3?1.02:1)));d.append(s);return d};
class Palette{constructor(el){this.el=el;this.v='';this.j=0;el.append(face('h',''),face('b',''))}
 poser(t){this.v=t;$('.h',this.el).replaceWith(face('h',t));$('.b',this.el).replaceWith(face('b',t));$$('.vol',this.el).forEach(e=>e.remove())}
 tour(t,ms){return new Promise(ok=>{const a=this.v,h=face('h',t),b=face('b',a),v1=face('h vol',a),v2=face('b vol',t);$('.h',this.el).replaceWith(h);$('.b',this.el).replaceWith(b);this.el.append(v1,v2);
  v1.animate([{transform:'rotateX(0)',filter:'brightness(1)'},{transform:'rotateX(-90deg)',filter:'brightness(.35)'}],{duration:ms*.5,easing:'cubic-bezier(.5,0,.9,.5)',fill:'forwards'}).onfinish=()=>v1.remove();
  v2.animate([{transform:'rotateX(90deg)',filter:'brightness(1.5)'},{transform:'rotateX(0)',filter:'brightness(1)'}],{duration:ms*.5,delay:ms*.5,easing:'cubic-bezier(.1,.6,.3,1.25)',fill:'both'}).onfinish=()=>{b.replaceWith(face('b',t));v2.remove();this.v=t;ok()}})}
 async vers(t){if(t===this.but)return;this.but=t;const j=++this.j;if(doux){this.poser(t);return}const S=SUITE[this.el.dataset.p],f=S.indexOf(t);let L=[t];if(f>=0){const n=4;L=[...Array(n)].map((_,i)=>S[(f-n+1+i+S.length*2)%S.length])}
  while(this.libre)await this.libre;if(j!==this.j)return;for(let i=0;i<L.length;i++){if(j!==this.j)return;this.libre=this.tour(L[i],i===L.length-1?300:120+i*28);await this.libre;this.libre=null}}}
const P={};$$('.pal').forEach(e=>(P[e.dataset.p]??=[]).push(new Palette(e)));
export const afficher=(o,pas=70)=>['sem','num','mois','h','m'].forEach((k,i)=>k in o&&setTimeout(()=>P[k].forEach(p=>p.vers(o[k])),doux?0:i*pas));
const obj=$('.obj'),mini=$('.obj .tabl');
// posé dans l'espace réel de l'image : la même caméra que le boîtier
let MA=null;const PW=1000;export function placer(m){MA=m;const r=()=>{const W=obj.clientWidth,H=obj.clientHeight,u=m.w/PW,M=m.m,R=[0,4,8].map(i=>[M[i]*u,-M[i+1]*u,-M[i]*m.w/2+M[i+1]*m.h/2+M[i+3]]),t=R[2][2],[X,Y,Z]=[R[0].map(v=>v*W/t),R[1].map(v=>v*H/t),R[2].map(v=>v/t)];mini.style.transform=`matrix3d(${[X[0],Y[0],0,Z[0],X[1],Y[1],0,Z[1],0,0,1,0,X[2],Y[2],0,Z[2]].map(v=>v.toFixed(8)).join()})`};r();return r}
// les choix
const form=$('#resa');
form.addEventListener('change',e=>{const i=e.target;if(i.name==='creneau-jour'){const[a,m,j]=i.value.split('-').map(Number);afficher({sem:SEM[new Date(Date.UTC(a,m-1,j)).getUTCDay()],num:String(j),mois:MOIS[m-1],h:'',m:''})}
 if(i.name==='creneau')heure_(i)});
const heure_=i=>{const x=$('strong',i.closest('label')).textContent.match(/(\d+)\D+(\d+)?/);const r=$('input[name="creneau-jour"]:checked',form);if(r)r.dispatchEvent(new Event('hf',{bubbles:false}));const[a,m,j]=r.value.split('-').map(Number);afficher({sem:SEM[new Date(Date.UTC(a,m-1,j)).getUTCDay()],num:String(j),mois:MOIS[m-1],h:DEUX(x[1]),m:x[2]||'00'})};
addEventListener('hf:mesure',e=>{if(e.detail.evenement!=='reservation_confirmee')return;afficher({sem:'C’EST',num:'BIEN',mois:'NOTÉ'},120)});
const repos=()=>afficher({sem:'VOS',num:'30',mois:'MIN',h:'0',m:'€'},130);
Object.values(P).flat().forEach(p=>p.poser(''));setTimeout(()=>{const c=$('input[name="creneau"]:checked',form);c?heure_(c):repos()},doux?0:700);
const io=new IntersectionObserver(l=>l.forEach(e=>{if(e.isIntersecting){e.target.classList.add('vu');io.unobserve(e.target)}}),{threshold:.15});$$('.monte').forEach(e=>io.observe(e));
const mi=$('.mini'),pr=$('#prendre');const vm=()=>{const a=obj.getBoundingClientRect(),b=$('.carte').getBoundingClientRect();mi.classList.toggle('la',a.bottom-a.height*.3<54&&b.top>160&&!pr.hidden)};addEventListener('scroll',vm,{passive:true});vm();
addEventListener('resize',placer({"w": 23.0, "h": 16.2, "m": [2.361111, -0.043578, -0.498097, 48.297928, 0.0, -2.983736, -0.240867, 47.403423, 0.0, -0.087156, -0.996195, 96.595856]}));
