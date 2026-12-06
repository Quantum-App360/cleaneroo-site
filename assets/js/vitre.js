// Transition entre les espaces (profils). 06/12/2026, demande de Vincent : « quelque chose de très rapide ».
// Un voile clair couvre l'écran une fraction de seconde, puis une raclette turquoise l'essuie d'un seul passage, de gauche à droite
// (≈ 0,32 s au total). Désactivée si l'utilisateur préfère moins d'animations. Remplace la vitre savonneuse en 5 bandes (≈ 2,35 s).
let derniere = 0;

export function transitionVitre() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || Date.now() - derniere < 400) return;
  derniere = Date.now();
  if (!document.getElementById("styles-vitre")) {
    const s = document.createElement("style"); s.id = "styles-vitre";
    s.textContent = `.vitre{position:fixed;inset:0;z-index:9999;pointer-events:none;background:linear-gradient(90deg,rgba(236,247,246,.92),rgba(244,250,251,.92));
        animation:vitre-essuie .3s cubic-bezier(.25,.8,.3,1) forwards}
      .vitre b{position:absolute;top:0;bottom:0;left:0;width:5px;border-radius:3px;background:linear-gradient(180deg,#22C55E,#12A6A0);
        box-shadow:0 0 18px rgba(18,166,160,.55);animation:vitre-lame .3s cubic-bezier(.25,.8,.3,1) forwards}
      @keyframes vitre-essuie{from{clip-path:inset(0 0 0 0)}to{clip-path:inset(0 0 0 100%)}}
      @keyframes vitre-lame{from{transform:translateX(0)}to{transform:translateX(100vw)}}`;
    document.head.appendChild(s);
  }
  document.querySelectorAll(".vitre").forEach(x => x.remove());
  const v = document.createElement("div");
  v.className = "vitre"; v.setAttribute("aria-hidden", "true");
  v.innerHTML = "<b></b>";
  document.body.append(v);
  setTimeout(() => v.remove(), 360);
  setTimeout(() => v.isConnected && v.remove(), 1000);   // jamais plus d'une seconde
}
