// L'étoffe : la seule matière des Coulisses. Un calcul, pas une image : rien à télécharger, et une affiche par entreprise.
import { h } from './dom.js';

const FRAG = `precision highp float;uniform vec2 r;uniform float o,g,t,z;uniform vec3 a,b;
float n2(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
float pli(float u,float y){float s=.55*sin(y*1.7+g)+.22*sin(y*3.9+g*2.3);
 float p=u*z+s*.55+g;return .58*sin(p*3.1+.8*sin(p*.73+g))+.27*sin(p*6.7+1.3*sin(p*1.1))+.1*sin(p*13.3+s*2.);}
void main(){vec2 q=gl_FragCoord.xy/r;float y=q.y,x=q.x,asp=r.x/r.y;
 float cote=x<.5?0.:1.;float d=x<.5?x:1.-x;
 float ouv=o*(1.-.13*y*y)+o*.05*sin(y*5.+t*3.)*(1.-o);float w=.5*(1.-ouv)+.0001;
 if(o>.001&&d>w){gl_FragColor=vec4(0.);return;}
 float u=o>.001?(d/w)*.5*asp*(1.+.25*o)+cote*3.7:x*asp;if(o<=.001&&cote>.5&&z>6.9)u=(1.-x)*asp+3.7;
 float serre=1.+2.2*o;float e=.004;float yy=y*1.6;
 float h0=pli(u,yy),h1=pli(u+e,yy),h2=pli(u,yy+e);
 vec3 N=normalize(vec3(-(h1-h0)/e*.16*serre,-(h2-h0)/e*.16,1.));
 vec3 L=normalize(vec3(.42,.55,.75));float df=max(dot(N,L),0.);
 float creux=smoothstep(-.95,.75,h0);float velours=pow(1.-max(N.z,0.),1.6);
 vec2 c=vec2((x-.5)*asp,(y-.72));float foyer=exp(-dot(c,c)*1.9);float haut=smoothstep(-.1,1.,y);
 vec3 col=mix(a,b,df*df*.95)*(.22+.95*creux);col+=b*velours*.42*creux;col+=vec3(1.,.97,.92)*pow(df,22.)*.16*creux;
 col*=.34+1.25*foyer+.28*haut;col*=mix(1.,.55,o*smoothstep(.72,1.,d/w));
 col+=(n2(gl_FragCoord.xy)-.5)*.022;col=pow(max(col,0.),vec3(.92));gl_FragColor=vec4(col,1.);}`;

/** Prépare une toile et rend la fonction qui la peint. `null` si l'appareil ne sait pas faire : une couleur unie prend sa place. */
export function atelier(cv) {const gl=cv.getContext('webgl',{alpha:true,premultipliedAlpha:false,preserveDrawingBuffer:true,antialias:false});if(!gl)return null;
 const S=(k,s)=>{const x=gl.createShader(k);gl.shaderSource(x,s);gl.compileShader(x);if(!gl.getShaderParameter(x,gl.COMPILE_STATUS))console.error(gl.getShaderInfoLog(x));return x},p=gl.createProgram();
 gl.attachShader(p,S(gl.VERTEX_SHADER,'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'));gl.attachShader(p,S(gl.FRAGMENT_SHADER,FRAG));gl.linkProgram(p);gl.useProgram(p);
 gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.bindAttribLocation(p,0,'p');gl.vertexAttribPointer(gl.getAttribLocation(p,'p'),2,gl.FLOAT,false,0,0);
 const U=Object.fromEntries(['r','o','g','t','z','a','b'].map(k=>[k,gl.getUniformLocation(p,k)]));
 return(c,o=0,t=0,z=3.4)=>{gl.viewport(0,0,cv.width,cv.height);gl.uniform2f(U.r,cv.width,cv.height);gl.uniform1f(U.o,o);gl.uniform1f(U.g,c.g);gl.uniform1f(U.t,t);gl.uniform1f(U.z,z);gl.uniform3fv(U.a,c.a);gl.uniform3fv(U.b,c.b);gl.drawArrays(gl.TRIANGLES,0,3)}}

const TEINTES = [[[.012, .05, .12], [.16, .47, .82]], [[.055, .02, .13], [.5, .32, .86]], [[.005, .06, .08], [.1, .56, .6]], [[.1, .015, .055], [.78, .24, .44]], [[.1, .06, .035], [.86, .63, .44]], [[.02, .022, .03], [.42, .45, .53]]];
export const BLEU = 0, VIOLET = 1, MER = 2, PRUNE = 3, SABLE = 4, ENCRE = 5;
/** Le même nom donne toujours les mêmes plis. */
const plis = (nom) => { let x = 7; for (const c of nom) x = (x * 31 + c.codePointAt(0)) % 9973; return x % 97 / 10; };
export const tissu = (teinte, nom) => { const t = TEINTES[teinte] ?? TEINTES[ENCRE]; return { a: t[0], b: t[1], g: plis(nom) }; };

let peindre;
const garde = new Map(), file = [];
function suivant() {
  const travail = file.shift();
  if (!travail) return;
  travail();
  if (file.length) requestAnimationFrame(suivant);
}
function image(teinte, nom) {
  const cle = `${teinte}:${nom}`;
  if (!garde.has(cle)) {
    if (peindre === undefined) { const toile = document.createElement('canvas'); toile.width = 640; toile.height = 880; const f = atelier(toile); peindre = f && ((c) => { f(c); return toile.toDataURL('image/webp', .9); }); }
    if (!peindre) return null;
    garde.set(cle, peindre(tissu(teinte, nom)));
  }
  return garde.get(cle);
}
/** Une affiche par image affichée, l'une après l'autre : la page ne se fige jamais. */
export function drap(teinte, nom, classe = 'drap') {
  const el = h('img', { class: `${classe} t${teinte}`, alt: '' }), poser = () => { const src = image(teinte, nom); if (src) el.src = src; };
  if (garde.has(`${teinte}:${nom}`)) poser();
  else { file.push(poser); if (file.length === 1) requestAnimationFrame(suivant); }
  return el;
}
