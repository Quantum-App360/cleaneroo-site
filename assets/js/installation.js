// S'installer comme une application (01/12/2026, prompt « L'app web au plus près de l'app iPhone », partie 6).
// Encart discret dans « Mon compte », sur téléphone seulement, tant que le site n'est pas déjà ouvert comme une app :
//   - Android (Chrome) : l'invite d'installation du navigateur ;
//   - iPhone (Safari) : l'explication « Partager › Sur l'écran d'accueil ».
// L'encart se ferme définitivement d'un geste. Pas de service worker : aucune page ni donnée mise en cache (pas de prix périmé).
import { tr, traduire } from "./langue.js";
import { icone } from "./icones.js";

const CLE = "cleaneroo-installation-fermee";
let invite = null;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); invite = e; document.querySelectorAll("[data-installer]").forEach(b => b.hidden = false); });
addEventListener("appinstalled", () => { document.querySelectorAll(".encart-installation").forEach(x => x.remove()); try { localStorage.setItem(CLE, "1"); } catch { /* rien */ } });

const dejaApp = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const iphone = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const telephone = () => matchMedia("(max-width: 1099px) and (pointer: coarse)").matches;

/** Ajoute l'encart avant l'élément donné (liste « Mon compte »), si c'est utile. */
export function encartInstallation(avant) {
  if (!avant || avant.previousElementSibling?.classList.contains("encart-installation")) return;
  try { if (localStorage.getItem(CLE)) return; } catch { /* rien */ }
  if (dejaApp() || !telephone()) return;
  const d = document.createElement("div");
  d.className = "encart-installation carte";
  d.innerHTML = `<span class="tuile-ligne" style="background:#0E9FD3">${icone("ajouter")}</span>
    <div class="corps"><b>${tr("Ajoutez Cleaneroo à votre écran d'accueil")}</b>
      <p class="petit">${iphone() ? tr("Dans Safari, touchez Partager, puis « Sur l'écran d'accueil ». Cleaneroo s'ouvrira en plein écran, comme une app.")
        : tr("Cleaneroo s'ouvrira en plein écran, comme une app, sans passer par le navigateur.")}</p>
      ${iphone() ? "" : `<button type="button" class="bouton petit-bouton" data-installer ${invite ? "" : "hidden"}>${tr("Installer")}</button>`}</div>
    <button type="button" class="fermer-encart" aria-label="${tr("Fermer")}">×</button>`;
  avant.before(d);
  traduire(d);
  d.querySelector(".fermer-encart").onclick = () => { d.remove(); try { localStorage.setItem(CLE, "1"); } catch { /* rien */ } };
  d.querySelector("[data-installer]")?.addEventListener("click", async () => {
    if (!invite) return;
    invite.prompt();
    const r = await invite.userChoice.catch(() => null);
    invite = null;
    if (r?.outcome === "accepted") d.remove();
  });
}
