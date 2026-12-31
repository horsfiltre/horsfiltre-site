
/* Lecteur d'images : garde les fichiers compressés et ne décode que quelques images d'avance. */
window.film=async(url,avance=10)=>{const L=await(await DEPART.then(()=>fetch(url))).json(),n=L.length,M=new Map(),E=new Map();let ici=0,sens=1,derniere=null,peindre=null;
 const blob=s=>{const b=atob(s),a=new Uint8Array(b.length);for(let i=0;i<a.length;i++)a[i]=b.charCodeAt(i);return new Blob([a],{type:'image/webp'})};
 const utile=i=>{const d=(i-ici)*sens;return d>=-2&&d<=avance};
 const lire=i=>{if(i<0||i>=n||M.has(i))return;if(E.has(i))return E.get(i);const p=createImageBitmap(blob(L[i])).then(b=>{E.delete(i);if(!utile(i)){b.close();return}M.set(i,b);if(i===ici&&peindre)peindre(b,i)}).catch(()=>E.delete(i));E.set(i,p);return p};
 const autour=()=>{for(let j=0;j<=avance;j++)lire(ici+sens*j);for(const[i,b]of M)if(!utile(i)&&b!==derniere){b.close();M.delete(i)}};
 return{n,lis:i=>M.get(i),montrer(i,f){i=Math.max(0,Math.min(n-1,i));if(i!==ici)sens=i>ici?1:-1;ici=i;peindre=(b,k)=>{f(b,k);derniere=b};const b=M.get(i);if(b)peindre(b,i);autour()},pret(i,s=1){ici=i;sens=s;autour();const w=[];for(let j=0;j<=avance;j++)w.push(E.get(i+s*j));return Promise.all(w)}}};
/* Une animation sortie de l'écran se met en pause. */
addEventListener('DOMContentLoaded',()=>{const o=new IntersectionObserver(l=>l.forEach(e=>e.target.classList.toggle('dort',!e.isIntersecting)),{rootMargin:'60px'});document.querySelectorAll('main>section').forEach(s=>o.observe(s))});
