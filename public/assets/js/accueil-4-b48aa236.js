{
const g=s=>document.querySelector(s);
const im=new IntersectionObserver(l=>l.forEach(e=>{if(e.isIntersecting){e.target.classList.add('vu');im.unobserve(e.target)}}),{threshold:.2});document.querySelectorAll('.monte').forEach(e=>im.observe(e));
new IntersectionObserver(e=>g('.res').classList.toggle('la',!e[0].isIntersecting),{rootMargin:'-54px 0px 0px'}).observe(g('.a'));
}