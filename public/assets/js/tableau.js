// L'afficheur de la page de réservation : il lit les choix du formulaire, sans rien changer au moteur de réservation.
import{DEUX,MOIS,SEM,afficher,doux,vider}from'./horloge.js';
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)],obj=$('.obj');
// les choix
const form=$('#resa');
form.addEventListener('change',e=>{const i=e.target;if(i.name==='creneau-jour'){const[a,m,j]=i.value.split('-').map(Number);afficher({sem:SEM[new Date(Date.UTC(a,m-1,j)).getUTCDay()],num:String(j),mois:MOIS[m-1],h:'',m:''})}
 if(i.name==='creneau')heure_(i)});
const heure_=i=>{const x=$('strong',i.closest('label')).textContent.match(/(\d+)\D+(\d+)?/);const r=$('input[name="creneau-jour"]:checked',form);if(r)r.dispatchEvent(new Event('hf',{bubbles:false}));const[a,m,j]=r.value.split('-').map(Number);afficher({sem:SEM[new Date(Date.UTC(a,m-1,j)).getUTCDay()],num:String(j),mois:MOIS[m-1],h:DEUX(x[1]),m:x[2]||'00'})};
addEventListener('hf:mesure',e=>{if(e.detail.evenement!=='reservation_confirmee')return;afficher({sem:'C’EST',num:'BIEN',mois:'NOTÉ'},120)});
const repos=()=>afficher({sem:'VOS',num:'30',mois:'MIN',h:'0',m:'€'},130);
vider();setTimeout(()=>{const c=$('input[name="creneau"]:checked',form);c?heure_(c):repos()},doux?0:700);
const io=new IntersectionObserver(l=>l.forEach(e=>{if(e.isIntersecting){e.target.classList.add('vu');io.unobserve(e.target)}}),{threshold:.15});$$('.monte').forEach(e=>io.observe(e));
const mi=$('.mini'),pr=$('#prendre');const vm=()=>{const a=obj.getBoundingClientRect(),b=$('.carte').getBoundingClientRect();mi.classList.toggle('la',a.bottom-a.height*.3<54&&b.top>160&&!pr.hidden)};addEventListener('scroll',vm,{passive:true});vm();
