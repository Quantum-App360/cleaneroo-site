// Photo animée en WebGL (19/12/2026) : l'eau ondule et scintille, les feuillages et les herbes bougent avec le vent. Le reste
// de l'image (maisons, yacht, montagne) ne bouge pas. Sert aux décors de l'espace Voyageur. Les zones sont données en fractions
// de l'image, origine en haut à gauche. Sans WebGL, ou avec « réduire les animations », la photo reste fixe.
const VS = `attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;v.y=1.-v.y;gl_Position=vec4(p,0.,1.);}`;
const FS = `precision mediump float;varying vec2 v;uniform sampler2D img;uniform float t,zoom;uniform vec4 cad,ex;
uniform vec4 e0,e1,e2,s0,s1;uniform vec3 ea,sa;
float bx(vec2 u,vec4 b,float f){vec2 a=smoothstep(b.xy-f,b.xy+f,u)*(1.-smoothstep(b.zw-f,b.zw+f,u));return a.x*a.y;}
void main(){
  vec2 u=cad.xy+v*cad.zw; vec2 c=cad.xy+cad.zw*.5; u=(u-c)/zoom+c;
  float eau=max(max(bx(u,e0,.02)*ea.x,bx(u,e1,.02)*ea.y),bx(u,e2,.02)*ea.z)*(1.-bx(u,ex,.02));
  float vent=max(bx(u,s0,.03)*sa.x,bx(u,s1,.03)*sa.y);
  float a=t*.9;
  vec2 d=vec2(sin(u.y*46.+a+sin(u.x*13.+a*.6)*2.2)+sin(u.y*91.-a*1.3)*.4, cos(u.x*38.-a*.8+cos(u.y*17.+a*.5)*2.)+cos(u.x*77.+a*1.1)*.35)*.0021*eau;
  float r=sin(t*1.25+u.y*22.+u.x*9.)+.45*sin(t*2.3+u.y*47.-u.x*13.);
  d.x+=r*.0026*vent; d.y+=sin(t*1.7+u.x*31.)*.0008*vent;
  vec2 uu=clamp(u+d,0.,1.);
  vec3 col=texture2D(img,uu).rgb;
  float n=sin(uu.x*420.+t*2.7)*sin(uu.y*360.-t*2.1)*sin((uu.x+uu.y)*250.+t*1.7);
  col+=vec3(1.,.97,.9)*smoothstep(.93,1.,n)*eau*(.25+dot(col,vec3(.33))*.6);
  float bande=exp(-pow((u.x*.8+u.y*.5-fract(t*.035)*2.2+.4)*7.,2.));
  col+=vec3(1.,.93,.78)*bande*.08*eau;
  gl_FragColor=vec4(col,1.);
}`;

/** Partie visible de l'image dans un cadre de rapport rc (centrage horizontal sur cx) : [x0, y0, largeur, hauteur]. */
export function cadrage(rc, ri, cx = .5) {
  if (rc < ri) { const w = rc / ri, x = Math.min(1 - w / 2, Math.max(w / 2, cx)); return [x - w / 2, 0, w, 1]; }
  const h = ri / rc; return [0, .5 - h / 2, 1, h];
}

/**
 * Anime une photo dans un canvas.
 * cfg : { eau: [[x0,y0,x1,y1,force]…] (3 au plus), vent: [[x0,y0,x1,y1,force]…] (2 au plus), sauf: [x0,y0,x1,y1], centre: x }
 */
export function animerPhoto(cv, url, cfg = {}) {
  if (!cv || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const gl = cv.getContext("webgl", { antialias: false }); if (!gl) return;
  const img = new Image(); img.decoding = "async"; img.src = url;
  img.onload = () => {
    const sh = (ty, src) => { const s = gl.createShader(ty); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const lp = gl.getAttribLocation(pr, "p"); gl.enableVertexAttribArray(lp); gl.vertexAttribPointer(lp, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(k => gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const U = n => gl.getUniformLocation(pr, n), vide = [0, 0, 0, 0, 0];
    const eau = [...(cfg.eau || []), vide, vide, vide].slice(0, 3), vent = [...(cfg.vent || []), vide, vide].slice(0, 2);
    eau.forEach((z, i) => gl.uniform4f(U(`e${i}`), z[0], z[1], z[2], z[3])); gl.uniform3f(U("ea"), eau[0][4], eau[1][4], eau[2][4]);
    vent.forEach((z, i) => gl.uniform4f(U(`s${i}`), z[0], z[1], z[2], z[3])); gl.uniform3f(U("sa"), vent[0][4], vent[1][4], 0);
    gl.uniform4f(U("ex"), ...(cfg.sauf || [0, 0, 0, 0]));
    const ri = img.width / img.height, leger = innerWidth < 760;
    const taille = () => { const r = cv.getBoundingClientRect(), k = Math.min(leger ? 1.25 : 1.6, devicePixelRatio || 1);
      cv.width = Math.max(2, r.width * k | 0); cv.height = Math.max(2, r.height * k | 0); gl.viewport(0, 0, cv.width, cv.height);
      gl.uniform4f(U("cad"), ...cadrage(r.width / r.height, ri, cfg.centreFixe ?? (innerWidth < 760 ? (cfg.centre ?? .5) : .5))); };   // centreFixe : cadrage imposé partout (23/12)
    taille(); addEventListener("resize", taille);
    let visible = true, dernier = 0; const t0 = performance.now();
    new IntersectionObserver(es => { visible = es[0].isIntersecting; }).observe(cv);
    const image = now => {
      if (!document.body.contains(cv)) return; requestAnimationFrame(image);
      if (!visible || document.hidden || (leger && now - dernier < 33)) return; dernier = now;
      const e = Math.min(1, (now - t0) / 5000);
      gl.uniform1f(U("t"), now / 1000); gl.uniform1f(U("zoom"), 1.06 - .06 * (1 - Math.pow(1 - e, 3)));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      cv.classList.add("pret");
    };
    requestAnimationFrame(image);
  };
}
