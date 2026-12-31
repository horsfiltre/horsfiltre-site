{
const h=document.querySelector('header'),r=document.documentElement,n=document.getElementById('menu'),v=document.querySelector('.mv');let b=h.querySelector('.menu,.mb');
if(!b){b=document.createElement('button');(h.querySelector('div')||h).append(b)}
b.className='mb';b.type='button';b.innerHTML='<i></i><i></i>';b.setAttribute('aria-controls','menu');
const reste=()=>[...document.body.children].filter(e=>e!==h&&e!==n&&e!==v&&!/^(SCRIPT|STYLE)$/.test(e.tagName));
let retour=b;const bascule=(o,de)=>{r.classList.toggle('mo',o);b.setAttribute('aria-expanded',o);b.setAttribute('aria-label',o?'Fermer le menu':'Ouvrir le menu');reste().forEach(e=>e.inert=o);if(o)retour=de||b;else if(de!==0)retour.focus({preventScroll:true})};bascule(false,0);
b.onclick=()=>bascule(!r.classList.contains('mo'));v.onclick=()=>bascule(false);
addEventListener('keydown',e=>{if(!r.classList.contains('mo'))return;if(e.key==='Escape')return bascule(false);if(e.key==='Tab'){const f=[b,...n.querySelectorAll('a')],i=f.indexOf(document.activeElement);e.preventDefault();f[(i<0?(e.shiftKey?f.length-1:0):i+(e.shiftKey?-1:1)+f.length)%f.length].focus()}});
n.addEventListener('click',e=>{if(e.target.closest('a'))bascule(false,0)});addEventListener('pageshow',()=>bascule(false,0));
document.addEventListener('click',e=>{const a=e.target.closest('[data-menu]');if(!a)return;e.preventDefault();bascule(true,a);setTimeout(()=>{const c=n.querySelector('.'+a.dataset.menu+' a');c&&c.focus({preventScroll:true})},60)});
}