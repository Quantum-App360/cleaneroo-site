// Expérience immersive des six territoires (23/12/2026, directive de Michael) : Guadeloupe, Martinique, Guyane, La Réunion,
// Mayotte et Saint-Martin. Saint-Barthélemy garde sa page (référence) : ce module ne la touche pas.
// Chaque territoire a sa scène « signature » dessinée en direct (WebGL, shaders GLSL écrits ici : aucune image externe) :
//   Guadeloupe : eau turquoise vue du ciel, caustiques et gouttes-lentilles qui traversent la scène.
//   Martinique : feuillage tropical en trois profondeurs, gouttes et lumière traversante, qui suit la souris.
//   Guyane : couches de canopée indépendantes ; une vague liquide révèle une surface parfaitement propre.
//   La Réunion : flux lumineux d'énergie qui se cristallisent en facettes brillantes au défilement (aucune éruption).
//   Mayotte : lagon vu de l'intérieur, rayons de lumière, caustiques et particules en suspension.
//   Saint-Martin : façade vitrée contemporaine, reflets du ciel et éclat qui balaie les vitres.
// Puis une « transformation » (avant/après) sur une vraie photo de Vincent, nettoyée au défilement ou au doigt.
// Performance : une seule boucle d'animation, pause hors écran et onglet caché, résolution réduite sur téléphone,
// image fixe si « réduire les animations » est demandé, dégradé de secours sans WebGL.
import { tr } from "./langue.js";
import { esc } from "./commun.js";
import { animerPhoto } from "./scene-animee.js";

export const ILES_IMMERSIVES = ["guadeloupe", "martinique", "guyane", "reunion", "mayotte", "saint-martin", "saint-barthelemy", "metropole"];   // 23/12 : + Saint-Barth et la métropole (Michael)
const IMG = "/assets/img/";
const RUBRIQUE = { locations: "rental", hotels: "hospitality", maisons: "home", piscines: "pool", bateaux: "boat", bureaux: "office", chantier: "construction", villas: "home", conciergeries: "rental" };

/** Identité de chaque territoire : palette, accroche, scène, transformation (photo de Vincent + type de surface). */
export const ILES = {
  guadeloupe: { scene: 0, c1: "#7CE3E8", c2: "#F5C451", accroche: "Là où l'eau a la clarté du propre.",
    sous: "Locations, villas, bateaux : des Cleaners vérifiés, réservés et suivis en ligne, de Pointe-à-Pitre à Deshaies.",
    transfo: { img: "pont", titre: "Un pont en teck qui retrouve sa couleur", texte: "Sel, sable, taches : le teck redevient net et l'inox des chandeliers brille à nouveau." } },
  martinique: { scene: 1, c1: "#9BE7A8", c2: "#F7D47A", accroche: "La fraîcheur des tropiques, jusque dans la maison.",
    sous: "Maisons, locations et hôtels : des Cleaners vérifiés près de chez vous, de Fort-de-France au Diamant.",
    transfo: { img: "terrasse", titre: "Une terrasse en pierre qui retrouve son éclat", texte: "Sable, boue, traces de pas : les dalles redeviennent nettes et lumineuses." } },
  guyane: { scene: 2, c1: "#5FE0A0", c2: "#E8F7EE", accroche: "Au cœur de la forêt, le propre parfait.",
    sous: "Maisons, bureaux et fins de chantier : de Cayenne à Saint-Laurent-du-Maroni, des Cleaners vérifiés et suivis en ligne.",
    transfo: { img: "terrasse", titre: "Une terrasse en pierre qui retrouve son éclat", texte: "Sable, boue, traces de pas : les dalles redeviennent nettes et lumineuses." } },
  reunion: { scene: 3, c1: "#FFB36B", c2: "#9EE8FF", accroche: "De l'énergie brute à l'éclat cristallin.",
    sous: "Locations, maisons, hôtels et piscines : de Saint-Denis à Saint-Pierre, des Cleaners vérifiés, réservés en ligne.",
    transfo: { img: "cuisine", titre: "Un plan de travail et un inox qui brillent à nouveau", texte: "Café, miettes, traces sur le plan, inox terne et taché : tout retrouve son éclat." } },
  mayotte: { scene: 4, c1: "#6FD3FF", c2: "#B8F3E2", accroche: "La transparence du lagon, dans chaque intervention.",
    sous: "Maisons, bureaux et fins de chantier : à Mamoudzou, Koungou, Dzaoudzi et Dembéni, des Cleaners vérifiés.",
    transfo: { img: "cuisine", titre: "Un plan de travail et un inox qui brillent à nouveau", texte: "Café, miettes, traces sur le plan, inox terne et taché : tout retrouve son éclat." } },
  "saint-barthelemy": { scene: 7, c1: "#F5C451", c2: "#9FE3F0", accroche: "L'exigence de Saint-Barth, à chaque passage.",
    sous: "Villas, conciergeries, piscines et yachts : de Gustavia à Grand Cul-de-Sac, des Cleaners Pro vérifiés, au niveau de l'île.",
    transfo: { img: "bateau", titre: "Teck et inox : le yacht retrouve son éclat", texte: "Teck taché, rambarde en inox terne : après le passage du Cleaner, le pont est net et l'inox brille comme un miroir." } },
  metropole: { scene: 6, c1: "#9FD9FF", c2: "#F5C451", accroche: "Le ménage 100 % digitalisé, partout en France.",
    sous: "Maisons, locations, bureaux, hôtels : des Cleaners vérifiés près de chez vous, de Paris à Marseille, de Lille à Gap.",
    illu: "espaces/cleaner-cesu.webp", illuPos: "74% 50%",
    transfo: { img: "salon", titre: "Une table et un parquet qui retrouvent leur éclat", texte: "Ronds de café, miettes, traces de pas : le bois redevient net et brillant." } },
  "saint-martin": { scene: 5, c1: "#BFE6FF", c2: "#F5C451", accroche: "Des surfaces impeccables, au reflet près.",
    sous: "Villas, conciergeries et bateaux : de Marigot à la Baie Orientale, des Cleaners Pro vérifiés et suivis en ligne.",
    transfo: { img: "bateau", titre: "Teck et inox : le yacht retrouve son éclat", texte: "Teck taché, rambarde en inox terne : après le passage du Cleaner, le pont est net et l'inox brille comme un miroir." } },
};

/** L'illustration de chaque île (Vincent, assets/img/outre-mer/en-tete-<île>.webp) : zones d'eau et de feuillage animées. */
const ILLU = {
  guadeloupe: { eau: [[.66, .13, 1, .22, 1]], vent: [[.58, 0, 1, .36, .9]] },
  martinique: { eau: [[.8, .11, 1, .18, 1]], vent: [[.52, .08, .98, .3, .8]] },
  guyane: { vent: [[.64, .04, 1, .4, 1]] },
  reunion: { eau: [[.55, .2, 1, .3, .8]], vent: [[0, .3, .24, .62, .7], [.2, .55, .7, .72, .5]] },
  mayotte: { eau: [[.6, .26, .98, .42, 1]], vent: [[.55, .08, 1, .27, .8]] },
  "saint-martin": { eau: [[.45, .43, .96, .5, 1], [.56, .28, 1, .4, .8]], vent: [[.74, .06, 1, .3, .8]] },
  "saint-barthelemy": { eau: [[.5, .27, 1, .36, 1], [.78, .36, 1, .44, .8]], vent: [[.62, .1, 1, .26, .7]] },
  metropole: { vent: [[.82, 0, 1, .25, .5]], centreFixe: .74 },
};

/* ---------------------------------------------------------------- shaders */
const TETE = `precision highp float;
uniform vec2 uR; uniform float uT; uniform vec2 uM; uniform float uS; uniform float uQ;
float h1(float n){return fract(sin(n*91.345)*47453.5453);}
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n2(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float caus(vec2 p,float t){vec2 q=p;float c=0.;for(int i=0;i<3;i++){float fi=float(i);q+=vec2(sin(q.y*1.7+t*.6+fi),cos(q.x*1.3-t*.5+fi*1.7))*.45;c+=.55/(1.+abs(sin(q.x*2.1+q.y*1.6))*9.);}return c;}
`;
// Chaque scène écrit gl_FragColor. uv : 0..1 ; p : coordonnées centrées, l'axe y vaut 1 sur la hauteur.
const SCENES = [
  // 0 · Guadeloupe : eau vue du ciel + gouttes-lentilles
  `void main(){vec2 uv=gl_FragCoord.xy/uR;vec2 p=(gl_FragCoord.xy-.5*uR)/uR.y;
   float t=uT;vec2 m=(uM-.5)*vec2(uR.x/uR.y,1.);
   vec2 q=p*(1.6-uS*.4)+vec2(0.,uS*.6);
   // gouttes : lentilles qui traversent la scène en diagonale et déforment l'eau
   vec3 spec=vec3(0.);float lens=0.;
   for(int i=0;i<7;i++){float fi=float(i);float r=.05+h1(fi+1.)*.1;
     vec2 c=vec2(fract(h1(fi+3.)+t*(.012+h1(fi+7.)*.02))*(uR.x/uR.y+.6)-.5*uR.x/uR.y-.3,fract(h1(fi+5.)-t*(.02+h1(fi+9.)*.03))*1.6-.8);
     vec2 d=p-c;float l=length(d);
     if(l<r){float z=sqrt(1.-l*l/(r*r));q+=d/r*(1.-z)*.35;lens=max(lens,z);
       spec+=vec3(1.)*pow(max(0.,dot(normalize(vec3(d/r,z)),normalize(vec3(m-c,1.2)))),40.)*1.4;
       spec+=vec3(.6,.95,1.)*smoothstep(r*.92,r,l)*.5;}}
   float c=caus(q*3.+vec2(t*.05,0.),t);
   float prof=fbm(q*1.2+t*.03);
   vec3 fond=mix(vec3(.02,.33,.42),vec3(.05,.62,.66),prof);
   fond=mix(fond,vec3(.55,.92,.88),smoothstep(.35,1.1,c)*.55);
   fond+=vec3(1.,.95,.8)*pow(c,3.)*.35;
   fond+=vec3(.9,1.,1.)*exp(-length(p-m)*2.2)*.18;
   fond=mix(fond,fond*1.15+.05,lens*.4)+spec;
   fond*=1.-.35*length(uv-.5);
   gl_FragColor=vec4(fond,1.);}`,
  // 1 · Martinique : feuilles tropicales en trois profondeurs + gouttes + lumière traversante
  `vec3 feuille(vec2 p,float s){p/=s;float y=p.y;if(abs(y)>1.)return vec3(0.);float w=.42*sqrt(max(0.,1.-y*y))*(1.-.18*y)*(1.+.08*sin(y*9.));
     float d=abs(p.x)-w;float a=smoothstep(.015,-.01,d);if(a<=0.)return vec3(0.);
     float nerv=smoothstep(.022,.0,abs(p.x))*.55;float lat=smoothstep(.06,.0,abs(fract((y+abs(p.x)*1.1)*6.)-.5))*smoothstep(.0,.08,abs(p.x))*.22;
     float relief=.65+.5*(p.x/max(w,.01))*.5+.25*(1.-abs(p.x)/max(w,.01));
     return vec3(a,relief*(1.-nerv)*(1.-lat)+nerv*.6,d);}
   vec4 couche(vec2 p,float prof,float t){vec2 g=floor(p),f=fract(p)-.5;vec4 o=vec4(0.);
     for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 cel=g+vec2(i,j);float r=h(cel+prof*17.);if(r<.25)continue;
       vec2 lp=f-vec2(i,j)-(vec2(h(cel+3.),h(cel+5.))-.5)*.55;lp=rot(h(cel+9.)*6.28+sin(t*.6+r*9.)*.05)*lp;
       vec3 L=feuille(lp,.62+r*.4);if(L.x>o.a){float ton=.3+.5*h(cel+11.);vec3 c=mix(vec3(.03,.22,.1),vec3(.22,.6,.24),ton)*L.y;
         // gouttes rondes posées sur la feuille
         vec2 gq=lp*9.;vec2 gi=floor(gq);vec2 gf=fract(gq)-.5-(vec2(h(gi+cel),h(gi+cel+2.))-.5)*.5;float gr=step(.86,h(gi+cel+4.))*smoothstep(.16,.1,length(gf));
         c=mix(c,c*1.4+.08,gr*.7);c+=vec3(1.)*gr*smoothstep(.06,.0,length(gf+vec2(.04,-.04)))*.9;
         o=vec4(c*(1.-prof*.45),L.x);}}
     return o;}
   void main(){vec2 uv=gl_FragCoord.xy/uR;vec2 p=(gl_FragCoord.xy-.5*uR)/uR.y;vec2 m=uM-.5;float t=uT;
   vec3 col=mix(vec3(.01,.08,.05),vec3(.45,.7,.38),smoothstep(-.7,1.,p.y+p.x*.35));
   float ray=pow(max(0.,sin((p.x-p.y*.6)*6.+t*.15)*.5+.5),10.)*smoothstep(-.4,.9,p.y);col+=vec3(1.,.95,.7)*ray*.22;
   for(int k=0;k<3;k++){float pk=float(k)/2.;vec2 lp=p*(2.2-pk*1.2)+m*(.1+pk*.4)+vec2(t*.008*(1.+pk)+pk*3.1,uS*(.3+pk*.7)+pk*1.7);
     vec4 c=couche(lp,1.-pk,t);c.rgb+=vec3(.9,1.,.6)*ray*c.a*.25*(1.-pk);col=mix(col,c.rgb,c.a);}
   col+=vec3(1.,.97,.8)*exp(-length(p-vec2(.9,.6))*1.6)*.25;
   col*=1.-.4*length(uv-.5);gl_FragColor=vec4(col,1.);}`,
  // 2 · Guyane : canopée en couches + vague liquide qui révèle une surface propre
  `void main(){vec2 uv=gl_FragCoord.xy/uR;vec2 p=(gl_FragCoord.xy-.5*uR)/uR.y;vec2 m=uM-.5;float t=uT;
   float ar=uR.x/uR.y;
   // surface propre : grand carrelage clair en perspective, reflets qui glissent
   float z=1./max(.25,.9-p.y*.9);vec2 sol=vec2(p.x*z,z*.8+t*.02);vec2 gc=fract(sol*1.4);
   float joint=max(smoothstep(.015,.0,gc.x)+smoothstep(.985,1.,gc.x),smoothstep(.015,.0,gc.y)+smoothstep(.985,1.,gc.y));
   vec3 propre=mix(vec3(.93,.98,.97),vec3(.8,.93,.9),fbm(sol*3.)*.6+uv.y*.3);propre=mix(propre,vec3(.62,.78,.75),clamp(joint,0.,1.)*.6);
   propre+=vec3(1.)*pow(max(0.,sin((sol.x*.7+sol.y*.4)*3.-t*.7)),20.)*.4;propre+=vec3(.6,1.,.85)*exp(-length(p-m*vec2(ar,1.))*2.)*.12;
   // forêt : 4 couches de canopée, chacune à sa vitesse, bords feuillus et lumière en lisière
   vec3 foret=mix(vec3(.0,.05,.03),vec3(.08,.3,.16),smoothstep(-.6,.8,p.y));
   for(int k=0;k<4;k++){float fk=float(k);float vit=.015+fk*.02;vec2 q=vec2(p.x*(1.2+fk*.5)+t*vit+fk*3.7+m.x*(fk+1.)*.08,fk*1.3);
     float hau=.35-fk*.28+(fbm(q)-.5)*.55+(fbm(q*6.+vec2(0.,t*.05))-.5)*.12;
     float bordf=p.y-hau;float a=smoothstep(.012,-.012,bordf);
     float grappes=fbm(p*(7.+fk*4.)+vec2(t*vit*3.,fk*5.));float tou=smoothstep(.3,.78,grappes);
     float creux=smoothstep(.5,.35,fbm(p*(16.+fk*6.)+fk));
     vec3 c=mix(vec3(.01,.08,.04),vec3(.1,.32+fk*.04,.15),tou)*(.6+fk*.16)*(1.-creux*.25);
     c+=vec3(.5,.85,.4)*pow(tou,5.)*.08;
     c+=vec3(.75,1.,.55)*exp(-abs(bordf)*28.)*.35*(fk*.25+.25);
     foret=mix(foret,c,a);}
   foret+=vec3(.8,1.,.6)*pow(max(0.,sin(p.x*4.-p.y*2.5+t*.25)),14.)*.1;
   // la vague liquide : avance, recule légèrement, et s'étend au défilement
   float av=.38+.18*sin(t*.22)+uS*.9;
   float bord=uv.x-av+(fbm(vec2(uv.y*5.,t*.5))-.5)*.18;
   float rev=smoothstep(.015,-.015,bord);
   vec3 col=mix(foret,propre,rev);
   col+=vec3(.8,1.,.97)*exp(-abs(bord)*70.)*.95;col+=vec3(.45,.95,.85)*exp(-abs(bord)*14.)*.22*caus(p*6.,t);
   col*=1.-.3*length(uv-.5);gl_FragColor=vec4(col,1.);}`,
  // 3 · La Réunion : flux d'énergie lumineux qui se cristallisent
  `vec2 vor(vec2 p){vec2 g=floor(p),f=fract(p);float d=8.,d2=8.;vec2 id=vec2(0.);for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 o=vec2(i,j);vec2 r=o+vec2(h(g+o),h(g+o+7.))-f;float l=dot(r,r);if(l<d){d2=d;d=l;id=g+o;}else if(l<d2)d2=l;}return vec2(sqrt(d2)-sqrt(d),h(id));}
   void main(){vec2 uv=gl_FragCoord.xy/uR;vec2 p=(gl_FragCoord.xy-.5*uR)/uR.y;vec2 m=uM-.5;float t=uT;
   vec2 q=p*1.4;vec2 w=vec2(fbm(q+vec2(0.,-t*.15)),fbm(q+vec2(5.2,1.3-t*.12)));
   float f=fbm(q+w*2.2+vec2(m*.4));
   float fil=pow(1.-abs(sin(f*14.+t*.6)),6.);
   vec3 flux=mix(vec3(.05,.01,.06),vec3(.5,.08,.2),f);flux+=vec3(1.,.55,.2)*fil*.9+vec3(1.,.85,.5)*pow(fil,4.)*.6;
   // cristal : facettes ombrées, éclats
   vec2 v=vor(p*3.5+vec2(0.,uS*2.));float fac=v.y;
   float face=.55+.45*sin(fac*20.+t*.4+dot(p,vec2(2.,3.)));
   vec3 cri=mix(vec3(.45,.75,.95),vec3(.95,.99,1.),face);cri=mix(cri,vec3(1.,.85,.75),smoothstep(.7,1.,fac)*.35);
   cri+=vec3(1.)*smoothstep(.025,0.,v.x)*.6;cri+=vec3(1.)*pow(max(0.,sin(fac*50.+t*2.)),40.)*.9;
   cri+=vec3(.7,.95,1.)*exp(-length(p-m*vec2(1.6,1.))*2.)*.25;
   // passage : une ligne qui monte avec le défilement et respire
   float bas=-.3+uS*1.5+sin(t*.25)*.1;float ligne=p.y-bas+(fbm(p*3.+t*.2)-.5)*.3;
   float k=smoothstep(.04,-.04,ligne);
   vec3 col=mix(flux,cri,k);col+=vec3(1.,.9,.7)*exp(-abs(ligne)*30.)*.8;
   col*=1.-.35*length(uv-.5);gl_FragColor=vec4(col,1.);}`,
  // 4 · Mayotte : sous le lagon, rayons, caustiques, particules
  `void main(){vec2 uv=gl_FragCoord.xy/uR;vec2 p=(gl_FragCoord.xy-.5*uR)/uR.y;vec2 m=uM-.5;float t=uT;
   float prof=uv.y+uS*.4;
   vec3 col=mix(vec3(.0,.06,.16),vec3(.05,.55,.65),smoothstep(-.1,1.1,prof));
   vec2 sl=vec2(m.x*.6,1.);float a=atan(p.x-sl.x,sl.y-p.y);
   float ray=pow(max(0.,sin(a*14.+sin(t*.4+a*5.)*1.5)),6.)*smoothstep(-.6,.6,p.y)*(.4+.6*fbm(vec2(a*3.,t*.2)));
   col+=vec3(.6,.95,1.)*ray*.35;
   float c=caus(p*4.+vec2(0.,t*.1),t*1.2);col+=vec3(.7,1.,.95)*pow(c,2.)*.25*smoothstep(-.2,.7,p.y);
   // fond de sable clair en bas
   float sable=smoothstep(-.35,-.6,p.y+fbm(vec2(p.x*2.,0.))*.15);col=mix(col,vec3(.6,.8,.75)*(.6+.6*c),sable*.7);
   // particules en suspension, trois profondeurs
   for(int k=0;k<3;k++){float fk=float(k);vec2 g=p*(6.+fk*5.)+vec2(m*(1.+fk))+vec2(t*.05,t*(.08+fk*.04));vec2 id=floor(g),f=fract(g)-.5;
     float r=h(id+fk*13.);vec2 o=(vec2(h(id+1.),h(id+2.))-.5)*.6;float d=length(f-o);col+=vec3(.8,1.,1.)*smoothstep(.06-fk*.015,0.,d)*step(.7,r)*(.5-fk*.12);}
   col*=1.-.4*length(uv-.5);gl_FragColor=vec4(col,1.);}`,
  // 5 · Saint-Martin : façade vitrée, reflets du ciel, éclat qui balaie
  `void main(){vec2 uv=gl_FragCoord.xy/uR;vec2 p=(gl_FragCoord.xy-.5*uR)/uR.y;vec2 m=uM-.5;float t=uT;
   // légère perspective : la façade fuit vers le haut
   float z=1./(1.2-p.y*.35);vec2 f=vec2(p.x*z,p.y*z+uS*1.2+t*.01);
   vec2 cell=vec2(.26,.19);vec2 id=floor(f/cell),g=fract(f/cell);
   float meneau=max(smoothstep(.035,.0,g.x)+smoothstep(.965,1.,g.x),smoothstep(.05,.0,g.y)+smoothstep(.95,1.,g.y));
   // reflet : ciel et nuages, chaque vitre légèrement désaxée
   vec2 rf=f*.6+vec2(m.x*.5,-m.y*.3)+(vec2(h(id),h(id+3.))-.5)*.04;
   float sy=uv.y+(h(id)-.5)*.06+m.y*.08+(rf.x*.03);
   vec3 ciel=mix(vec3(1.,.8,.6),vec3(.1,.36,.78),smoothstep(.05,.95,sy));ciel=mix(ciel,vec3(.35,.8,.85),smoothstep(.25,.0,abs(sy-.3))*.35);
   float nu=fbm(rf*1.6+vec2(t*.03,0.));ciel=mix(ciel,vec3(.98,.97,.95),smoothstep(.55,.8,nu)*smoothstep(.15,.6,sy)*.8);
   float eclat=exp(-pow((f.x+f.y*.5-(fract(t*.07)*6.-3.))*2.2,2.));ciel+=vec3(1.,.95,.85)*eclat*.85;
   ciel*=.85+.15*h(id+7.);
   vec3 col=mix(ciel,vec3(.16,.19,.23)+eclat*.3,clamp(meneau,0.,1.));
   col+=vec3(1.)*pow(max(0.,1.-length(g-vec2(.8,.8))*3.),6.)*.15*(1.-meneau);
   col=mix(col,vec3(.02,.05,.1),smoothstep(.35,1.1,length(uv-.5))*.8);
   gl_FragColor=vec4(col,1.);}`,
  // 6 · Métropole : lumière du matin à travers une fenêtre, posée sur un parquet ciré ; poussières dans le rayon
  `void main(){vec2 uv=gl_FragCoord.xy/uR;vec2 p=(gl_FragCoord.xy-.5*uR)/uR.y;vec2 m=uM-.5;float t=uT;
   float hor=.58;vec3 col;
   if(uv.y<hor){float d=hor-uv.y;float z=.32/(d+.03);vec2 f=vec2(p.x*z,z+uS*.8);
     vec2 pl=vec2(f.x/.22,f.y/1.6+floor(f.x/.22)*.37);vec2 id=floor(pl),g=fract(pl);
     float grain=fbm(vec2(f.x*2.,f.y*28.)+id*7.);vec3 bois=mix(vec3(.42,.27,.15),vec3(.66,.47,.29),grain*.8+h(id)*.25);
     float joint=max(smoothstep(.03,.0,g.x)+smoothstep(.97,1.,g.x),smoothstep(.006,.0,g.y));bois*=1.-joint*.45;
     // taches de soleil : la fenêtre projetée sur le sol, qui glisse lentement
     vec2 s=vec2(f.x*.9-1.1+m.x*.6-sin(t*.05)*.3,f.y*.35-1.15);vec2 sg=fract(s*vec2(2.,1.6));
     float soleil=step(abs(s.x+.25),.62)*step(abs(s.y),.55)*smoothstep(.06,.12,sg.x)*smoothstep(.06,.12,sg.y)*smoothstep(.94,.88,sg.x)*smoothstep(.94,.88,sg.y);
     bois=mix(bois,bois*2.1+vec3(.25,.18,.08),soleil*.8);
     float reflet=pow(max(0.,1.-abs(f.x-.6-m.x)*1.2),6.)*smoothstep(2.5,.5,z);bois+=vec3(1.,.92,.8)*reflet*.25;
     col=bois*(.55+.45*smoothstep(4.,.6,z));
   } else {float y=(uv.y-hor)/(1.-hor);col=mix(vec3(.9,.86,.8),vec3(.78,.74,.68),y);
     // fenêtre à droite, croisillons, lumière douce
     vec2 w=vec2(uv.x-.78-m.x*.03,y-.45);float dans=step(abs(w.x),.13)*step(abs(w.y),.38);
     float crois=step(abs(w.x),.006)+step(abs(w.y-.08),.008)+step(abs(w.y+.2),.008);
     col=mix(col,mix(vec3(1.,.97,.9),vec3(.75,.88,1.),y),dans);col=mix(col,vec3(.95,.93,.9),dans*clamp(crois,0.,1.));
     col+=vec3(1.,.9,.75)*exp(-length(w*vec2(1.,.6))*4.)*.35;
     col*=.85+.15*smoothstep(.0,.2,y);}
   // le rayon de lumière et ses poussières
   vec2 rd=p-vec2(.95,.55);float rayon=smoothstep(.22,.0,abs(rd.x*.8+rd.y*1.1+.05))*smoothstep(-1.,.2,p.y)*.35;
   col+=vec3(1.,.9,.72)*rayon;
   for(int k=0;k<2;k++){float fk=float(k);vec2 g=p*(10.+fk*8.)+vec2(t*.03,-t*(.04+fk*.02))+m*(1.+fk);vec2 id=floor(g),f=fract(g)-.5;
     float r=h(id+fk*9.);float d=length(f-(vec2(h(id+1.),h(id+2.))-.5)*.6);col+=vec3(1.,.95,.8)*smoothstep(.07,.0,d)*step(.82,r)*rayon*3.;}
   col*=1.-.35*length(uv-.5);gl_FragColor=vec4(col,1.);}`,
  // 7 · Saint-Barthélemy : piscine à débordement au coucher du soleil, chemin de lumière sur la mer
  `void main(){vec2 uv=gl_FragCoord.xy/uR;vec2 p=(gl_FragCoord.xy-.5*uR)/uR.y;vec2 m=uM-.5;float t=uT;
   float hor=.6+m.y*.02,bord=.36-uS*.08;vec2 sol=vec2(.55+m.x*.15,.7);
   vec3 col;
   if(uv.y>hor){float y=(uv.y-hor)/(1.-hor);col=mix(vec3(1.,.62,.38),vec3(.22,.32,.62),smoothstep(.0,1.,y));
     col+=vec3(1.,.85,.55)*exp(-length((uv-sol)*vec2(uR.x/uR.y,1.))*9.)*1.2;
     col=mix(col,vec3(.98,.9,.85),smoothstep(.62,.85,fbm(vec2(uv.x*3.+t*.01,y*6.)))*.25*(1.-y));
   } else if(uv.y>bord){float y=(hor-uv.y)/(hor-bord);float z=1./(y+.05);
     vec3 mer=mix(vec3(.12,.25,.45),vec3(.02,.1,.22),y);
     float vag=n2(vec2(uv.x*40.*(.3+y),z*3.-t*.6));float chemin=exp(-abs(uv.x-sol.x)*(5.+y*10.));
     mer+=vec3(1.,.8,.45)*pow(vag,6.)*chemin*1.6;mer+=vec3(1.,.7,.4)*chemin*.15*(1.-y);col=mer;
     // voilier au loin
     vec2 v=vec2(uv.x-.22-sin(t*.02)*.02,uv.y-hor);float voile=step(0.,v.y+.004)*step(v.y,.05)*step(abs(v.x),.012*(1.-v.y/.05))*step(.0,v.x+.012);col=mix(col,vec3(.95,.88,.8),voile*.9);
   } else {float y=(bord-uv.y)/bord;vec2 q=vec2(p.x*(1.+y),y*3.+t*.05);
     float c=caus(q*3.,t);vec3 eau=mix(vec3(.05,.45,.55),vec3(.02,.22,.32),y);eau+=vec3(1.,.82,.5)*pow(c,2.5)*.45;eau+=vec3(.6,.95,1.)*smoothstep(.9,1.4,c)*.2;
     col=eau;col+=vec3(1.,.85,.6)*exp(-abs(uv.y-bord)*90.)*.7;}
   col*=1.-.3*length(uv-.5);gl_FragColor=vec4(col,1.);}`,
];

// « Nettoyez vous-même » (23/12/2026, demandes de Michael) : une vraie illustration où UN élément est sale (teck, inox, plan de
// travail, dalles, table, parquet), le reste de l'image reste intact. Le masque de l'élément (assets/img/nettoyage/*-masque.png,
// fait par outils) dit où et quoi : R bois/teck, G inox, B surface dure. Nettoyé au doigt, à la souris ou par la démonstration :
// net, brillant, reflet et étincelles sur l'élément seulement.
const TRANSFO = TETE + `uniform sampler2D uI; uniform sampler2D uK; uniform sampler2D uE; uniform vec2 uIs; uniform vec2 uKt; uniform float uP;
float K(vec2 q){return texture2D(uK,q).r;}
float etoile(vec2 q,float r){vec2 a=abs(q);return max(0.,1.-length(q)/r)*.6+smoothstep(r*.12,0.,a.x)*smoothstep(r,0.,a.y)+smoothstep(r*.12,0.,a.y)*smoothstep(r,0.,a.x);}
float rond(vec2 q,vec2 c,float r,float w){return smoothstep(w,0.,abs(length(q-c)-r));}
void main(){vec2 uv=gl_FragCoord.xy/uR;uv.y=1.-uv.y;
  float ar=uR.x/uR.y,ia=uIs.x/uIs.y;vec2 tc=uv;if(ar>ia){tc.y=(uv.y-.5)*ia/ar+.5;}else{tc.x=(uv.x-.5)*ar/ia+.5;}
  vec2 q=tc*vec2(ia,1.);   // repère de l'image : la saleté reste collée à l'élément
  float k=K(uv);vec2 e=uKt;
  vec2 gr=vec2(K(uv+vec2(e.x,0.))-K(uv-vec2(e.x,0.)),K(uv+vec2(0.,e.y))-K(uv-vec2(0.,e.y)));float bord=length(gr)*2.;
  vec3 E=texture2D(uE,tc).rgb;float el=max(E.r,max(E.g,E.b));
  vec3 img=texture2D(uI,tc+gr*.006*el).rgb;float l=dot(img,vec3(.3,.59,.11));
  // bois / teck : terni, taches sombres, moisissures, sel, ronds
  vec3 bois=mix(img,vec3(l),.55)*vec3(.55,.47,.38);
  bois=mix(bois,vec3(.15,.09,.04),smoothstep(.5,.6,fbm(q*5.+3.))*.9);
  bois=mix(bois,vec3(.05,.05,.04),smoothstep(.68,.71,fbm(q*14.+1.))*.8);
  bois=mix(bois,vec3(.82,.8,.74),smoothstep(.62,.72,fbm(q*7.+8.))*.55);
  for(int i=0;i<6;i++){float fi=float(i);vec2 c=vec2(h(vec2(fi,1.))*ia,h(vec2(fi,2.)));bois=mix(bois,vec3(.25,.15,.07),rond(q,c,.025+.03*h(vec2(fi,3.)),.006)*.8);}
  // inox : terne, gris plat, gouttes séchées, sel, rouille
  vec3 inox=mix(vec3(l*.35+.3),img,.12)*vec3(.85,.82,.76);
  vec2 g=q*38.;vec2 ig=floor(g);inox=mix(inox,vec3(.86,.85,.8),rond(fract(g),vec2(.5),.22+.1*h(ig),.07)*step(.55,h(ig+2.))*.85);
  inox=mix(inox,vec3(.9,.9,.86),smoothstep(.58,.68,fbm(q*9.))*.6);
  inox=mix(inox,vec3(.5,.28,.12),smoothstep(.7,.74,fbm(q*22.+2.))*.85);
  // surface dure (plan, dalles, carrelage) : voile gris-brun, ronds de café, traces de pas, miettes
  vec3 dur=mix(img,vec3(l)*vec3(.72,.64,.52),.65)*.72;
  dur=mix(dur,vec3(.3,.2,.1),smoothstep(.5,.6,fbm(q*4.+5.))*.8);
  vec2 f2=q*vec2(9.,12.);vec2 i2=floor(f2);vec2 fp=(fract(f2)-.5)*vec2(1.6,1.);dur=mix(dur,vec3(.28,.2,.12),smoothstep(.27,.17,length(fp))*step(.6,h(i2))*.75);
  for(int i=0;i<5;i++){float fi=float(i);vec2 c=vec2(h(vec2(fi,4.))*ia,h(vec2(fi,5.)));dur=mix(dur,vec3(.3,.18,.08),rond(q,c,.02+.025*h(vec2(fi,6.)),.005)*.85);}
  vec2 g3=q*70.;vec2 i3=floor(g3);dur=mix(dur,vec3(.88,.75,.5),smoothstep(.3,.1,length(fract(g3)-.5))*step(.94,h(i3))*.9);
  vec3 sale=img;sale=mix(sale,bois,E.r);sale=mix(sale,inox,E.g);sale=mix(sale,dur,E.b);
  // propre : l'élément brille
  vec3 vif=clamp((img-.5)*1.1+.5,0.,1.);vif=mix(vec3(dot(vif,vec3(.3,.59,.11))),vif,1.15)*1.02+.01;
  float metal=E.g;
  vif+=vec3(1.)*pow(max(0.,sin((tc.x*1.3-tc.y)*4.-uT*1.2)),30.)*(.3+.5*metal);
  float ec=0.;for(int j=0;j<2;j++){float fj=float(j);vec2 qq=q*(9.+fj*7.);vec2 iq=floor(qq);float r=h(iq+fj*11.);
    float vie=max(0.,sin(uT*(1.5+r*2.)+r*40.));vec2 c=fract(qq)-.5-(vec2(h(iq+7.),h(iq+9.))-.5)*.6;ec+=etoile(c,.32)*step(.7,r)*pow(vie,6.);}
  vif+=vec3(1.,.98,.9)*ec*(.6+uP*.6)*smoothstep(.35,.8,l+metal*.3);
  vec3 net=mix(img,vif,el);
  float m=smoothstep(.2,.8,k);
  vec3 col=mix(sale,net,m);
  col+=vec3(.75,1.,1.)*clamp(bord*2.5,0.,1.)*.55*el;
  gl_FragColor=vec4(col,1.);}`;

/* ---------------------------------------------------------------- moteur */
function programme(gl, fs) {
  const vs = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
  const mk = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const pr = gl.createProgram(); gl.attachShader(pr, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
  gl.useProgram(pr);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(pr, "a"); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  const u = {}; ["uR", "uT", "uM", "uS", "uQ", "uI", "uK", "uE", "uKt", "uIs", "uP", "uMode"].forEach(n => { u[n] = gl.getUniformLocation(pr, n); });
  return u;
}
const calme = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const petit = () => matchMedia("(max-width: 760px)").matches;

/** Anime une toile WebGL ; etat() renvoie {s, m, p} à chaque image. Renvoie une fonction d'arrêt. */
function animer(cv, fs, etat, avant) {
  const gl = cv.getContext("webgl", { antialias: false, alpha: false, preserveDrawingBuffer: false });
  if (!gl) { cv.classList.add("hi-sans"); return () => {}; }
  let u; try { u = programme(gl, fs); } catch (e) { console.warn("[heros-iles]", e.message); cv.classList.add("hi-sans"); return () => {}; }
  avant?.(gl, u);
  let vu = true, fin = false, t0 = performance.now(), dernier = 0;
  const echelle = () => Math.min(petit() ? 0.6 : 0.85, (devicePixelRatio || 1) * (petit() ? 0.6 : 0.75));
  const taille = () => { const r = cv.getBoundingClientRect(), k = echelle(); const w = Math.max(2, Math.round(r.width * k)), hh = Math.max(2, Math.round(r.height * k));
    if (cv.width !== w || cv.height !== hh) { cv.width = w; cv.height = hh; gl.viewport(0, 0, w, hh); } };
  const io = new IntersectionObserver(e => { vu = e[0].isIntersecting; }, { rootMargin: "100px" }); io.observe(cv);
  const image = now => {
    if (fin) return;
    if (!cv.isConnected) { arreter(); return; }
    requestAnimationFrame(image);
    if (!vu || document.hidden) return;
    if (petit() && now - dernier < 30) return;   // ~30 images/s sur téléphone
    dernier = now; taille();
    const e = etat();
    gl.uniform2f(u.uR, cv.width, cv.height); gl.uniform1f(u.uT, calme() ? 12.0 : (now - t0) / 1000);
    gl.uniform2f(u.uM, e.m[0], e.m[1]); gl.uniform1f(u.uS, e.s || 0); if (u.uP) gl.uniform1f(u.uP, e.p ?? 0.5);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    cv.classList.add("pret");
    if (calme() && e.fixe) fin = true;   // mouvement réduit : une image fixe (relancée par l'interaction)
  };
  const arreter = () => { fin = true; io.disconnect(); };
  requestAnimationFrame(image);
  return arreter;
}

/* ---------------------------------------------------------------- HTML */
export function heroImmersif(t, info, c) {
  const I = ILES[t.id];
  const lettres = s => [...s].map((ch, i) => ch === " " ? " " : `<span style="--i:${i}">${esc(ch)}</span>`).join("");
  const besoins = info.besoins;
  return `<section class="hi" data-hi="${esc(t.id)}" style="--c1:${I.c1};--c2:${I.c2}">
    <canvas class="hi-scene" aria-hidden="true"></canvas><div class="hi-voile" aria-hidden="true"></div>
    <div class="hi-contenu">
      <span class="hi-badge">${tr("INSCRIPTIONS OUVERTES")}</span>
      <h1 class="hi-titre"><span class="hi-marque">Cleaneroo</span><span class="hi-nom${tr(t.nom).length > 12 ? " long" : ""}" aria-label="${esc(tr(t.nom))}">${lettres(tr(t.nom))}</span></h1>
      <p class="hi-accroche">${tr(I.accroche)}</p>
      <p class="hi-sous">${tr(I.sous)}</p>
      <form class="hi-recherche" data-hi-recherche role="search" aria-label="${esc(tr("Rechercher une prestation"))}">
        <label class="hi-champ"><span>${tr("Votre besoin")}</span>
          <select name="besoin">${besoins.map(k => `<option value="${esc(k)}">${tr(BESOIN_COURT[k] || k)}</option>`).join("")}</select></label>
        <label class="hi-champ"><span>${tr("Commune")}</span><input name="commune" list="hi-villes-${esc(t.id)}" placeholder="${esc(info.villes[0])}" autocomplete="address-level2"></label>
        <datalist id="hi-villes-${esc(t.id)}">${info.villes.map(v => `<option value="${esc(v)}">`).join("")}</datalist>
        <button class="hi-go" type="submit"><span>${tr("Rechercher")}</span></button>
      </form>
      <div class="hi-resultat" data-hi-resultat aria-live="polite" hidden></div>
      <p class="hi-mention">${t.metro ? tr("Les réservations ouvriront bientôt : les inscrits sont prévenus en premier.") : tr("Les réservations ouvriront bientôt dans votre territoire : les inscrits sont prévenus en premier.")}</p>
      <!-- 27/12/2026 (Vincent : « comble ce vide sous la ligne Votre besoin ») : accès rapide aux besoins du territoire et trois repères vrais -->
      <div class="hi-rapide"><span>${tr("Accès rapide")}</span>${besoins.map(k => `<button type="button" class="hi-puce" data-hi-puce="${esc(k)}">${tr(BESOIN_COURT[k] || k)}</button>`).join("")}</div>
      <div class="hi-reperes">
        <div class="hi-repere">${(n => n >= 5 ? `<b>${n}</b><span>${tr("Cleaners déjà inscrits")}</span>` : `<b>${tr("Top départ")}</b><span>${tr("Soyez parmi les premiers inscrits")}</span>`)((c ? (c.cleaners || 0) + (c.sans_siret || 0) : 0))}</div>
        <div class="hi-repere"><b data-hi-heure="${esc(t.fuseau || "Europe/Paris")}">--:--</b><span>${tr("Heure locale")}</span></div>
        <div class="hi-repere"><b>${tr("Inscription gratuite")}</b><span>${tr("Sans engagement")}</span></div>
      </div>
    </div>
    <figure class="hi-illu" aria-hidden="true">
      <div class="hi-illu-cadre">${I.illu ? `<img src="${IMG}${esc(I.illu)}" style="object-position:${esc(I.illuPos || "50% 50%")}" width="1672" height="941" alt="" fetchpriority="high">`
        : `<img src="${IMG}outre-mer/en-tete-${esc(t.id)}.webp" srcset="${IMG}outre-mer/en-tete-${esc(t.id)}-480.webp 480w, ${IMG}outre-mer/en-tete-${esc(t.id)}.webp 900w"
        sizes="(max-width: 760px) 90vw, 520px" width="900" height="1125" alt="" fetchpriority="high">`}<canvas class="hi-illu-gl"></canvas><i class="hi-reflet"></i></div>
      <div class="hi-flottant hi-f1"><b>${tr("Cleaner vérifié")}</b><span>${tr("Identité et statut contrôlés")}</span></div>
      <div class="hi-flottant hi-f2"><b>${tr("Photos avant / après")}</b><span>${tr("À chaque passage")}</span></div>
    </figure>
    <div class="hi-defile" aria-hidden="true"><i></i></div>
  </section>`;
}
const BESOIN_COURT = { locations: "Location saisonnière", hotels: "Hôtel ou résidence", maisons: "Maison ou appartement", piscines: "Piscine et extérieurs",
  bateaux: "Bateau", bureaux: "Bureaux et commerces", chantier: "Fin de chantier", villas: "Villa", conciergeries: "Conciergerie" };

export function transformationHtml(t) {
  const X = ILES[t.id].transfo;
  return `<section class="ss-sec hi-transfo" data-hi-transfo="${esc(t.id)}"><span class="ss-sur">${tr("À VOUS DE JOUER")}</span>
    <h2 class="hi-revele">${tr(X.titre)}</h2><p class="ss-lead">${tr(X.texte)}</p>
    <div class="hi-cadre"><canvas class="hi-avap" role="img" aria-label="${esc(tr("Image à nettoyer : passez la souris ou le doigt dessus"))}"></canvas>
      <i class="hi-chiffon" aria-hidden="true"></i>
      <div class="hi-jauge" aria-live="polite"><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19"/><circle class="hi-jauge-v" cx="22" cy="22" r="19"/></svg>
        <div><b data-pct>0 %</b><span>${tr("propre")}</span></div></div>
      <p class="hi-astuce">${tr("Passez la souris ou le doigt sur l'image pour nettoyer.")}</p>
      <div class="hi-bravo" hidden><b>${tr("Impeccable.")}</b><span>${tr("C'est ce que fait un Cleaner, à chaque passage.")}</span>
        <button type="button" class="hi-recommencer">${tr("Recommencer")}</button></div>
    </div>
    <p class="ss-mention">${tr("Illustration : la saleté est simulée, seulement sur l'élément nettoyé.")}</p></section>`;
}

export function metierHtml(sansSiret = true) {
  // 26/12/2026 : « statut de salarié CESU » seulement là où l'emploi direct est proposé (fiche du territoire).
  const cartes = [["rubriques/cleaner-outdoor-640.webp", "Des Cleaners vérifiés", sansSiret ? "Pièce d'identité contrôlée, SIRET ou statut de salarié CESU, assurance pour les indépendants." : "Pièce d'identité, SIRET et assurance contrôlés."],
    ["rubriques/cleaner-hospitality-640.webp", "Le bon matériel", "Chaque prestation précise le matériel et les produits prévus, avant la réservation."],
    ["rubriques/cleaner-pool-640.webp", "Des photos à chaque passage", "Photos avant et après envoyées depuis l'application : vous voyez le résultat."]];
  return `<section class="ss-sec hi-metier"><span class="ss-sur">${tr("LE MÉTIER")}</span><h2 class="hi-revele">${tr("Des professionnels au cœur de chaque intervention")}</h2>
    <div class="hi-cartes">${cartes.map(([img, h, p]) => `<article class="hi-carte" tabindex="0"><div class="hi-photo"><img src="${IMG}${img}" alt="" loading="lazy" width="640" height="480"></div>
      <div class="hi-txt"><h3>${tr(h)}</h3><p>${tr(p)}</p></div></article>`).join("")}</div></section>`;
}

/* ---------------------------------------------------------------- branchement */
export function brancherHeroImmersif(vue, t, BESOINS = {}) {
  stylesHi();
  const sec = vue.querySelector("[data-hi]"); if (!sec) return;
  const I = ILES[t.id], cv = sec.querySelector(".hi-scene");
  let m = [0.5, 0.5], mc = [0.5, 0.5];
  const sur = e => { const r = sec.getBoundingClientRect(); mc = [(e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height]; };
  sec.addEventListener("pointermove", sur);
  const s = () => { const r = sec.getBoundingClientRect(); return Math.min(1, Math.max(0, -r.top / Math.max(1, r.height))); };
  const contenu = sec.querySelector(".hi-contenu"), illu = sec.querySelector(".hi-illu"), f1 = sec.querySelector(".hi-f1"), f2 = sec.querySelector(".hi-f2");
  animerPhoto(sec.querySelector(".hi-illu-gl"), I.illu ? IMG + I.illu : `${IMG}outre-mer/en-tete-${t.id}.webp`, ILLU[t.id] || {});
  animer(cv, TETE + SCENES[I.scene], () => {
    m = [m[0] + (mc[0] - m[0]) * 0.06, m[1] + (mc[1] - m[1]) * 0.06];
    const k = s();
    if (!calme()) { const dx = m[0] - 0.5, dy = m[1] - 0.5;
      contenu.style.transform = `translate3d(${dx * -14}px,${k * 90}px,0)`; contenu.style.opacity = String(1 - k * 1.1); cv.style.transform = `scale(${1 + k * 0.12})`;
      // profondeur : l'illustration tourne doucement vers le pointeur, les cartes flottantes bougent plus (premier plan)
      illu.style.transform = `translate3d(0,${k * 40}px,0) perspective(1100px) rotateY(${dx * 10}deg) rotateX(${dy * 7}deg)`;
      f1.style.transform = `translate3d(${dx * 40}px,${-dy * 30 - k * 60}px,60px)`; f2.style.transform = `translate3d(${dx * 55}px,${-dy * 40 - k * 90}px,90px)`; }
    return { m, s: k, fixe: true };
  });
  // recherche : la rubrique choisie, la commune gardée pour la réservation
  const f = sec.querySelector("[data-hi-recherche]");
  // accès rapide (27/12/2026) : un besoin en un clic, comme si on l'avait choisi puis cherché
  sec.querySelectorAll("[data-hi-puce]").forEach(b => b.onclick = () => { f.besoin.value = b.dataset.hiPuce; f.requestSubmit(); });
  // heure locale du territoire, mise à jour chaque minute tant que la page est affichée
  const hEl = sec.querySelector("[data-hi-heure]");
  const majHeure = () => { if (!hEl?.isConnected) return clearInterval(hMin);
    try { hEl.textContent = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: hEl.dataset.hiHeure }).format(new Date()); } catch { hEl.parentElement.hidden = true; } };
  const hMin = setInterval(majHeure, 30000); majHeure();
  const res = sec.querySelector("[data-hi-resultat]");
  f.onsubmit = e => { e.preventDefault();
    const k = f.besoin.value, b = BESOINS[k] || [k, ""], commune = f.commune.value.trim() || tr(t.nom);
    try { sessionStorage.setItem("cleaneroo-commune", commune); sessionStorage.setItem("cleaneroo-rubrique", RUBRIQUE[k] || ""); } catch {}
    res.hidden = false; res.classList.remove("hi-apparait"); void res.offsetWidth; res.classList.add("hi-apparait");
    res.innerHTML = `${b[2] ? `<img src="${IMG}${esc(b[2])}" alt="" width="120" height="90">` : ""}<div><b>${esc(tr(b[0]))} · ${esc(commune)}</b>
      <p>${esc(tr(b[1]))}</p><p class="hi-res-etat">${tr("Disponible à l'ouverture de Cleaneroo dans votre territoire. Inscrivez-vous : vous serez prévenu en premier.")}</p>
      <div class="hi-res-actions"><a class="hi-go hi-go-petit" href="#/compte/creer">${tr("M'inscrire")}</a><a class="hi-lien" href="#/devenir-cleaneur">${tr("Je suis Cleaner")}</a></div></div>`; };
  // « Nettoyez vous-même » : masque de propreté peint au pointeur, ou par la démonstration tant que personne n'a touché
  const tf = vue.querySelector("[data-hi-transfo]");
  if (tf) brancherNettoyage(tf, I.transfo);
  // révélations au défilement et cartes réactives (lumière qui suit le pointeur, légère inclinaison)
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("vu"); io.unobserve(e.target); } }), { threshold: 0.2 });
  vue.querySelectorAll(".hi-revele, .hi-carte, .om-besoin").forEach(el => { el.classList.add("hi-a-reveler"); io.observe(el); });
  vue.querySelectorAll(".hi-carte, .om-besoin").forEach(el => {
    el.addEventListener("pointermove", e => { if (calme()) return; const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      el.style.setProperty("--lx", `${x * 100}%`); el.style.setProperty("--ly", `${y * 100}%`); el.style.transform = `perspective(800px) rotateX(${(0.5 - y) * 5}deg) rotateY(${(x - 0.5) * 7}deg) translateY(-4px)`; });
    el.addEventListener("pointerleave", () => { el.style.transform = ""; });
  });
}

function brancherNettoyage(tf, X) {
  const cv = tf.querySelector(".hi-avap"), cadre = tf.querySelector(".hi-cadre"), chiffon = tf.querySelector(".hi-chiffon");
  const pct = tf.querySelector("[data-pct]"), jauge = tf.querySelector(".hi-jauge-v"), bravo = tf.querySelector(".hi-bravo"), astuce = tf.querySelector(".hi-astuce");
  const masque = document.createElement("canvas"), mc = masque.getContext("2d", { willReadFrequently: true });
  let change = true, interagi = false, dernier = null, propre = 0, fini = false, vu = false, t0 = 0, phase = "demo";
  const dimension = () => { const r = cv.getBoundingClientRect(); const w = 256, h = Math.max(64, Math.round(256 * r.height / Math.max(1, r.width)));
    if (masque.width !== w || masque.height !== h) { masque.width = w; masque.height = h; mc.fillStyle = "#000"; mc.fillRect(0, 0, w, h); change = true; calculerPoids(); } };
  const frotter = (x, y, force = 1) => {   // x, y en fractions du cadre
    const w = masque.width, h = masque.height, r = w * 0.085, g = mc.createRadialGradient(x * w, y * h, 0, x * w, y * h, r);
    g.addColorStop(0, `rgba(255,255,255,${0.55 * force})`); g.addColorStop(0.6, `rgba(255,255,255,${0.3 * force})`); g.addColorStop(1, "rgba(255,255,255,0)");
    mc.fillStyle = g; mc.beginPath(); mc.arc(x * w, y * h, r, 0, 6.3); mc.fill(); change = true;
  };
  const trait = (a, b) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(d / 0.012)); for (let i = 1; i <= n; i++) frotter(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n); };
  // poids de chaque point du masque de nettoyage : seul l'élément compte dans le « % propre »
  let poids = null, eData = null, eW = 0, eH = 0, LIG = [0.14, 0.28, 0.42, 0.56, 0.7, 0.85];
  const calculerPoids = () => {
    if (!eData) return; const w = masque.width, hh = masque.height, ar = w / hh, ia = 4 / 3; poids = new Float32Array(w * hh); const lignes = new Float32Array(12);
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
      let u = (x + 0.5) / w, v = (y + 0.5) / hh; if (ar > ia) v = (v - 0.5) * ia / ar + 0.5; else u = (u - 0.5) * ar / ia + 0.5;
      const i = (Math.min(eH - 1, Math.floor(v * eH)) * eW + Math.min(eW - 1, Math.floor(u * eW))) * 4;
      const p = Math.max(eData[i], eData[i + 1], eData[i + 2]) / 255; poids[y * w + x] = p; lignes[Math.min(11, Math.floor(y / hh * 12))] += p; }
    const mx = Math.max(...lignes); LIG = [...lignes].map((p, i) => [p, (i + 0.5) / 12]).filter(([p]) => p > mx * 0.08).map(([, y]) => y);
    if (!LIG.length) LIG = [0.5];
  };
  const mesurer = () => { if (!poids) return; const w = masque.width, hh = masque.height, d = mc.getImageData(0, 0, w, hh).data; let s = 0, nb = 0;
    for (let i = 0; i < poids.length; i += 2) if (poids[i] > 0.05) { s += d[i * 4] * poids[i]; nb += poids[i]; }
    propre = nb ? s / nb / 255 : 0;
    const v = Math.min(100, Math.round(propre * 100 / 0.93)); pct.textContent = `${v} %`; jauge.style.strokeDashoffset = String(119.4 * (1 - v / 100));
    if (v >= 100 && !fini && interagi) { fini = true; bravo.hidden = false; cadre.classList.add("hi-net"); } };
  const salir = () => { mc.fillStyle = "#000"; mc.fillRect(0, 0, masque.width, masque.height); change = true; fini = false; bravo.hidden = true; cadre.classList.remove("hi-net"); };
  const place = (x, y) => { chiffon.style.transform = `translate(${x * cv.clientWidth}px,${y * cv.clientHeight}px)`; };
  const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  cv.addEventListener("pointerdown", e => { interagi = true; phase = "main"; astuce.classList.add("cache"); dernier = pos(e); frotter(...dernier); chiffon.classList.add("actif"); place(...dernier); });
  cv.addEventListener("pointermove", e => { const q = pos(e); place(...q); chiffon.classList.add("actif");
    if (e.pointerType === "mouse" || e.buttons) { if (!interagi) { interagi = true; phase = "main"; astuce.classList.add("cache"); } if (dernier) trait(dernier, q); else frotter(...q); dernier = q; } });
  cv.addEventListener("pointerleave", () => { dernier = null; if (interagi) chiffon.classList.remove("actif"); });
  cv.addEventListener("pointerup", () => { dernier = null; });
  tf.querySelector(".hi-recommencer").onclick = () => { salir(); interagi = true; phase = "main"; };
  new IntersectionObserver(es => { vu = es[0].isIntersecting; if (vu && !t0) t0 = performance.now(); }, { threshold: 0.35 }).observe(cv);
  // démonstration : le chiffon passe en lignes, de haut en bas, puis la saleté revient doucement et ça recommence
  let demoAvant = null, n = 0;
  const demo = now => {
    if (interagi || !vu || calme()) return;
    const L = LIG.length, dur = 0.85, T = (now - t0) / 1000;
    if (T < L * dur) { const r = Math.floor(T / dur), u = (T % dur) / dur, e = u * u * (3 - 2 * u);
      const x = r % 2 ? 1.05 - e * 1.1 : -0.05 + e * 1.1, y = LIG[r] + Math.sin(e * 9) * 0.012;
      if (demoAvant) trait(demoAvant, [x, y]); demoAvant = [x, y]; place(x, y); chiffon.classList.add("actif"); }
    else if (T < L * dur + 2) { demoAvant = null; chiffon.classList.remove("actif"); }
    else if (T < L * dur + 3.2) { mc.fillStyle = "rgba(0,0,0,.07)"; mc.fillRect(0, 0, masque.width, masque.height); change = true; }
    else { salir(); t0 = now; }
  };
  let glT = null;
  const charger = url => new Promise((ok, ko) => { const im = new Image(); im.onload = () => ok(im); im.onerror = ko; im.src = url; });
  Promise.all([charger(`${IMG}nettoyage/${X.img}.webp`), charger(`${IMG}nettoyage/${X.img}-masque.png`)]).then(([photo, elem]) => {
  const c2 = document.createElement("canvas"); eW = c2.width = elem.naturalWidth; eH = c2.height = elem.naturalHeight;
  const x2 = c2.getContext("2d"); x2.drawImage(elem, 0, 0); eData = x2.getImageData(0, 0, eW, eH).data;
  animer(cv, TRANSFO, () => {
    const now = performance.now(); dimension(); demo(now);
    if (change && glT) { glT.gl.activeTexture(glT.gl.TEXTURE1); glT.gl.bindTexture(glT.gl.TEXTURE_2D, glT.k);
      glT.gl.texImage2D(glT.gl.TEXTURE_2D, 0, glT.gl.RGBA, glT.gl.RGBA, glT.gl.UNSIGNED_BYTE, masque);
      glT.gl.uniform2f(glT.u.uKt, 1.5 / masque.width, 1.5 / masque.height); glT.gl.activeTexture(glT.gl.TEXTURE0); change = false; if (++n % 6 === 0 || interagi) mesurer(); }
    return { m: [0.5, 0.5], s: 0, p: fini ? 1 : propre, fixe: false };
  }, (gl, u) => {
    const tex = (unite, source) => { const t = gl.createTexture(); gl.activeTexture(unite); gl.bindTexture(gl.TEXTURE_2D, t);
      [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(k => gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source); return t; };
    dimension(); calculerPoids(); const k = tex(gl.TEXTURE1, masque); tex(gl.TEXTURE2, elem); tex(gl.TEXTURE0, photo);
    gl.uniform1i(u.uI, 0); gl.uniform1i(u.uK, 1); gl.uniform1i(u.uE, 2); gl.uniform2f(u.uIs, photo.naturalWidth, photo.naturalHeight);
    glT = { gl, u, k };
  });
  }).catch(() => cv.classList.add("hi-sans"));
}

function stylesHi() {
  if (document.getElementById("styles-heros-iles")) return;
  const s = document.createElement("style"); s.id = "styles-heros-iles";
  s.textContent = `
  .hi{position:relative;min-height:min(100svh,920px);margin:0 calc(50% - 50vw + var(--sb, 0px) / 2);display:flex;align-items:center;overflow:hidden;isolation:isolate;background:#04161c}
  .hi-scene{position:absolute;inset:0;width:100%;height:100%;display:block;opacity:0;transition:opacity 1.2s ease;transform-origin:50% 40%;will-change:transform}
  .hi-scene.pret{opacity:1}
  .hi-scene.hi-sans{opacity:1;background:radial-gradient(120% 90% at 70% 20%,var(--c1),transparent 60%),linear-gradient(160deg,#06323a,#020d12)}
  .hi-voile{position:absolute;inset:0;background:linear-gradient(90deg,rgba(2,12,16,.75) 0%,rgba(2,12,16,.4) 45%,rgba(2,12,16,.15) 75%),linear-gradient(0deg,rgba(2,12,16,.75),rgba(2,12,16,0) 35%);pointer-events:none}
  .hi-contenu{position:relative;z-index:2;width:min(1180px,100%);margin:0 auto;padding:110px 24px 120px;padding-right:calc(40px + min(34vw,450px));will-change:transform,opacity}
  .hi-illu{position:absolute;z-index:2;right:max(24px,calc(50vw - 590px));top:50%;margin:-0 0 0;width:min(32vw,430px);aspect-ratio:4/5;translate:0 -50%;transform-style:preserve-3d;will-change:transform;
    opacity:0;animation:hi-illu 1.4s .3s cubic-bezier(.2,.8,.2,1) forwards}
  @keyframes hi-illu{from{opacity:0;scale:.92;filter:blur(8px)}to{opacity:1;scale:1;filter:none}}
  .hi-illu-cadre{position:absolute;inset:0;border-radius:34px;overflow:hidden;box-shadow:0 40px 100px rgba(0,0,0,.55),0 0 0 1px rgba(255,255,255,.18) inset;background:#0b2a30}
  .hi-illu-cadre img,.hi-illu-gl{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
  .hi-illu-gl{opacity:0;transition:opacity 1s}.hi-illu-gl.pret{opacity:1}
  .hi-reflet{position:absolute;inset:0;pointer-events:none;background:linear-gradient(115deg,transparent 35%,rgba(255,255,255,.28) 48%,transparent 60%);transform:translateX(-120%);animation:hi-reflet 7s 2s ease-in-out infinite}
  @keyframes hi-reflet{0%,60%{transform:translateX(-120%)}85%,100%{transform:translateX(120%)}}
  .hi-flottant{position:absolute;display:flex;flex-direction:column;gap:2px;padding:12px 16px;border-radius:18px;background:rgba(2,16,20,.62);border:1px solid rgba(255,255,255,.22);
    backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:0 18px 40px rgba(0,0,0,.35);color:#fff;will-change:transform}
  .hi-flottant b{font-size:15px}.hi-flottant span{font-size:12.5px;color:rgba(255,255,255,.8)}
  .hi-flottant::before{content:"";position:absolute;left:-6px;top:50%;width:12px;height:12px;margin-top:-6px;border-radius:50%;background:var(--c1);box-shadow:0 0 16px var(--c1)}
  .hi-f1{left:22px;bottom:-26px}.hi-f2{right:-34px;top:12%}
  .hi-badge{display:inline-block;font-size:12px;font-weight:700;letter-spacing:.06em;padding:7px 12px;border-radius:999px;color:#04161c;background:var(--c1)}
  .hi-titre{margin:18px 0 10px;line-height:.95;font-weight:800;color:#fff;letter-spacing:-.02em}
  .hi-marque{display:block;font-size:clamp(20px,2.4vw,28px);font-weight:600;letter-spacing:.02em;color:rgba(255,255,255,.75);margin-bottom:8px}
  .hi-nom{display:block;font-size:clamp(44px,6.4vw,100px);white-space:nowrap}
  .hi-nom.long{font-size:clamp(36px,4.9vw,78px)}
  .hi-nom span{display:inline-block;opacity:0;transform:translateY(.5em) rotateX(60deg);animation:hi-lettre .9s cubic-bezier(.2,.8,.2,1) forwards;animation-delay:calc(.25s + var(--i)*.045s);
    background:linear-gradient(120deg,#fff 20%,var(--c1) 60%,var(--c2));-webkit-background-clip:text;background-clip:text;color:transparent}
  @keyframes hi-lettre{to{opacity:1;transform:none}}
  .hi-accroche{font-size:clamp(20px,2.4vw,30px);font-weight:700;color:#fff;max-width:640px;margin:8px 0 6px;opacity:0;animation:hi-monte .8s .7s ease forwards}
  .hi-sous{font-size:clamp(15px,1.4vw,18px);line-height:1.55;color:rgba(230,245,243,.86);max-width:600px;margin:0 0 26px;opacity:0;animation:hi-monte .8s .85s ease forwards}
  @keyframes hi-monte{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
  .hi-recherche{display:grid;grid-template-columns:1.1fr 1fr auto;gap:8px;max-width:760px;padding:8px;border-radius:22px;background:rgba(255,255,255,.12);
    border:1px solid rgba(255,255,255,.22);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:0 20px 60px rgba(0,0,0,.35);opacity:0;animation:hi-monte .8s 1s ease forwards}
  .hi-champ{display:flex;flex-direction:column;gap:2px;padding:8px 14px;border-radius:16px;background:rgba(2,16,20,.45);transition:background .2s}
  .hi-champ:focus-within{background:rgba(2,16,20,.7);outline:2px solid var(--c1)}
  .hi-champ span{font-size:11px;font-weight:700;letter-spacing:.05em;color:var(--c1);text-transform:uppercase}
  .hi-champ select,.hi-champ input{border:0;background:transparent;color:#fff;font-family:inherit;font-weight:600;font-size:16px;padding:2px 0;outline:none;min-width:0}
  .hi-champ select option{color:#04161c}
  .hi-champ input::placeholder{color:rgba(255,255,255,.5)}
  .hi-go{position:relative;overflow:hidden;border:0;border-radius:16px;padding:0 22px;white-space:nowrap;font-family:inherit;font-weight:800;font-size:16px;color:#04161c;background:linear-gradient(120deg,var(--c1),var(--c2));cursor:pointer;
    transition:transform .2s,box-shadow .2s;min-height:58px}
  .hi-go:hover{transform:translateY(-2px);box-shadow:0 10px 30px color-mix(in srgb,var(--c1) 45%,transparent)}
  .hi-go::after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 30%,rgba(255,255,255,.6) 50%,transparent 70%);transform:translateX(-120%);transition:transform .7s}
  .hi-go:hover::after{transform:translateX(120%)}
  .hi-go:focus-visible{outline:3px solid #fff;outline-offset:2px}
  .hi-resultat[hidden]{display:none}.hi-resultat{display:flex;gap:14px;align-items:flex-start;max-width:760px;margin-top:12px;padding:14px;border-radius:20px;background:rgba(2,16,20,.72);border:1px solid rgba(255,255,255,.16);backdrop-filter:blur(12px)}
  .hi-resultat img{width:120px;height:90px;object-fit:cover;border-radius:14px;flex:none}
  .hi-resultat b{color:#fff;font-size:16px}.hi-resultat p{margin:4px 0;color:#CFE3E0;font-size:14px;line-height:1.45}.hi-res-etat{color:var(--c1)!important;font-weight:600}
  .hi-res-actions{display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-top:8px}.hi-go-petit{display:inline-flex;align-items:center;min-height:42px;padding:0 18px;font-size:14px;text-decoration:none}
  .hi-lien{color:#fff;font-weight:700}
  .hi-apparait{animation:hi-monte .5s ease both}
  .hi-mention{font-size:13px;color:rgba(230,245,243,.7);margin:12px 0 0;opacity:0;animation:hi-monte .8s 1.15s ease forwards}
  .hi-rapide{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:22px 0 0;opacity:0;animation:hi-monte .8s 1.25s ease forwards}
  .hi-rapide>span{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--c1);margin-right:4px}
  .hi-puce{font:inherit;font-size:13.5px;font-weight:600;color:#fff;padding:8px 14px;border-radius:999px;border:1px solid rgba(255,255,255,.22);background:rgba(2,16,20,.45);
    backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);cursor:pointer;transition:background .2s,border-color .2s,transform .2s}
  .hi-puce:hover,.hi-puce:focus-visible{background:rgba(255,255,255,.14);border-color:var(--c1);transform:translateY(-1px)}
  .hi-reperes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:22px 0 0;max-width:640px;opacity:0;animation:hi-monte .8s 1.35s ease forwards}
  .hi-repere{display:flex;flex-direction:column;gap:3px;padding:14px 16px;border-radius:18px;background:rgba(2,16,20,.5);border:1px solid rgba(255,255,255,.16);
    backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}
  .hi-repere b{font-size:22px;font-weight:800;color:#fff;line-height:1.1;font-variant-numeric:tabular-nums}
  .hi-repere span{font-size:12.5px;color:rgba(230,245,243,.75)}
  .hi-defile{position:absolute;left:50%;bottom:26px;width:26px;height:42px;margin-left:-13px;border:2px solid rgba(255,255,255,.5);border-radius:14px;z-index:2}
  .hi-defile i{position:absolute;left:50%;top:8px;width:4px;height:8px;margin-left:-2px;border-radius:2px;background:#fff;animation:hi-roule 1.8s ease-in-out infinite}
  @keyframes hi-roule{0%{opacity:0;transform:translateY(0)}30%{opacity:1}100%{opacity:0;transform:translateY(14px)}}
  .hi-a-reveler{opacity:0;transform:translateY(28px);transition:opacity .9s ease,transform .9s cubic-bezier(.2,.8,.2,1)}
  .hi-a-reveler.vu{opacity:1;transform:none}
  .hi-cadre{position:relative;margin:20px auto 0;max-width:min(100%,980px);border-radius:26px;overflow:hidden;aspect-ratio:4/3;background:#0b2a30;box-shadow:0 30px 80px rgba(0,0,0,.35)}
  .hi-avap{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:pan-y}
  .hi-avap{cursor:none}
  .hi-chiffon{position:absolute;left:0;top:0;width:86px;height:86px;margin:-43px 0 0 -43px;border-radius:50%;pointer-events:none;z-index:2;opacity:0;transition:opacity .25s;
    background:radial-gradient(circle at 35% 30%,rgba(255,255,255,.55),transparent 40%),repeating-radial-gradient(circle,rgba(124,227,193,.95) 0 2px,rgba(15,163,150,.95) 2px 4px);
    box-shadow:0 10px 30px rgba(0,0,0,.35),inset 0 0 0 2px rgba(255,255,255,.35)}
  .hi-chiffon.actif{opacity:.92}
  .hi-jauge{position:absolute;top:14px;right:14px;z-index:2;display:flex;align-items:center;gap:8px;padding:6px 12px 6px 6px;border-radius:999px;background:rgba(2,16,20,.7);color:#fff;backdrop-filter:blur(8px)}
  .hi-jauge svg{width:36px;height:36px;transform:rotate(-90deg)}.hi-jauge circle{fill:none;stroke:rgba(255,255,255,.18);stroke-width:4}
  .hi-jauge .hi-jauge-v{stroke:#7CE3C1;stroke-linecap:round;stroke-dasharray:119.4;stroke-dashoffset:119.4;transition:stroke-dashoffset .3s}
  .hi-jauge b{display:block;font-size:16px;line-height:1}.hi-jauge span{font-size:11px;color:rgba(255,255,255,.75)}
  .hi-astuce{position:absolute;left:50%;bottom:16px;translate:-50% 0;z-index:2;margin:0;padding:9px 16px;border-radius:999px;background:rgba(2,16,20,.72);color:#fff;font-size:14px;
    white-space:nowrap;pointer-events:none;transition:opacity .4s}
  .hi-astuce.cache{opacity:0}
  .hi-bravo{position:absolute;left:50%;top:50%;translate:-50% -50%;z-index:3;display:flex;flex-direction:column;align-items:center;gap:6px;padding:20px 26px;border-radius:22px;text-align:center;
    background:rgba(2,16,20,.78);backdrop-filter:blur(10px);color:#fff;animation:hi-monte .5s ease both}
  .hi-bravo[hidden]{display:none}.hi-bravo b{font-size:28px}.hi-bravo span{color:#CFE3E0;font-size:14px}
  .hi-recommencer{margin-top:6px;border:1px solid rgba(255,255,255,.35);background:transparent;color:#fff;border-radius:999px;padding:8px 16px;font:inherit;font-weight:700;cursor:pointer}
  .hi-recommencer:hover{background:rgba(255,255,255,.1)}
  .hi-net::after{content:"";position:absolute;inset:0;z-index:1;pointer-events:none;background:linear-gradient(110deg,transparent 35%,rgba(255,255,255,.5) 50%,transparent 65%);animation:hi-eclat 1.1s ease forwards}
  @keyframes hi-eclat{from{transform:translateX(-100%)}to{transform:translateX(100%)}}
  @media (hover:none){.hi-avap{cursor:auto}.hi-astuce{white-space:normal;width:max-content;max-width:86%;text-align:center}}
  .hi-cartes{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:18px;margin-top:22px}
  .hi-carte,.om-besoin{position:relative;transition:transform .35s cubic-bezier(.2,.8,.2,1),box-shadow .35s,opacity .9s,translate .9s;will-change:transform}
  .hi-carte{border-radius:22px;overflow:hidden;background:rgba(4,32,42,.6);border:1px solid rgba(255,255,255,.1)}
  .hi-carte::after,.om-besoin::after{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;opacity:0;transition:opacity .3s;
    background:radial-gradient(320px circle at var(--lx,50%) var(--ly,50%),rgba(255,255,255,.14),transparent 60%)}
  .hi-carte:hover::after,.om-besoin:hover::after,.hi-carte:focus-visible::after{opacity:1}
  .hi-carte:hover,.hi-carte:focus-visible{box-shadow:0 24px 50px rgba(0,0,0,.35)}
  .hi-photo{aspect-ratio:4/3;overflow:hidden}.hi-photo img{width:100%;height:100%;object-fit:cover;transition:transform 1.2s cubic-bezier(.2,.8,.2,1)}
  .hi-carte:hover .hi-photo img{transform:scale(1.06)}
  .hi-txt{padding:16px 18px 20px}.hi-txt h3{margin:0 0 6px;color:#fff;font-size:18px}.hi-txt p{margin:0;color:#CFE3E0;line-height:1.55}
  @media (max-width:1100px) and (min-width:761px){.hi-contenu{padding-right:calc(30px + 36vw)}.hi-illu{width:34vw}.hi-f2{right:10px;top:-14px}.hi-f1{left:16px}.hi-recherche{grid-template-columns:1fr 1fr}.hi-go{grid-column:1/-1;min-height:50px}.hi-nom{font-size:clamp(40px,6vw,72px)}}
  @media (max-width:760px){
    .hi{min-height:auto}
    .hi-contenu{padding:96px 18px 40px}
    .hi{flex-direction:column;align-items:stretch}
    .hi-illu{position:relative;right:auto;top:auto;translate:none;width:min(86vw,420px);margin:0 auto 70px;order:2}
    .hi-f1{left:-10px;bottom:-24px}.hi-f2{right:-8px;top:-18px}
    .hi-voile{background:linear-gradient(0deg,rgba(2,12,16,.9) 10%,rgba(2,12,16,.35) 70%,rgba(2,12,16,.2))}
    .hi-recherche{grid-template-columns:1fr}.hi-nom{white-space:normal}
    .hi-reperes{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.hi-repere{padding:10px 10px;border-radius:14px}.hi-repere b{font-size:16px}.hi-repere span{font-size:11.5px}
    .hi-go{min-height:52px}
    .hi-defile{display:none}
    .hi-cadre{aspect-ratio:4/3}
    .hi-resultat{flex-direction:column}.hi-resultat img{width:100%;height:140px}
  }
  @media (prefers-reduced-motion:reduce){
    .hi-nom span,.hi-accroche,.hi-sous,.hi-recherche,.hi-mention,.hi-rapide,.hi-reperes{animation:none;opacity:1;transform:none}
    .hi-a-reveler{opacity:1;transform:none;transition:none}.hi-defile i{animation:none}
    .hi-illu{animation:none;opacity:1}.hi-reflet{animation:none;opacity:0}
  }`;
  document.head.appendChild(s);
}
