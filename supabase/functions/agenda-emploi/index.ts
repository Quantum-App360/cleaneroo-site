// Agenda synchronisé de l'emploi CESU et TESE (17/12/2026, choix de Michael) : flux iCalendar privé, lu par Google Agenda,
// Apple Calendrier ou Outlook à partir du lien donné dans l'espace (jeton au hasard, propre à chaque compte, changeable).
// GET ?j=<jeton> → les passages de 30 jours en arrière à 120 jours devant, à l'heure du lieu de travail. Rien d'autre n'est exposé.
import { createClient } from "jsr:@supabase/supabase-js@2";

const ics = (t: string) => String(t ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const plier = (ligne: string) => { const o: string[] = []; let l = ligne; while (new TextEncoder().encode(l).length > 74) { let n = 74; while (new TextEncoder().encode(l.slice(0, n)).length > 74) n--; o.push(l.slice(0, n)); l = " " + l.slice(n); } o.push(l); return o.join("\r\n"); };
const horodatage = (d = new Date()) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const ajouterMinutes = (date: string, heure: string, min: number) => {
  const [h, m] = heure.split(":").map(Number), t = new Date(`${date}T00:00:00Z`); t.setUTCMinutes(h * 60 + m + min);
  return t.toISOString().slice(0, 16).replace(/[-:]/g, "") + "00";
};
const ETAT: Record<string, string> = { ANNULE_DU: "annulé (payé)", ABSENCE_PREVUE: "absence prévue", ABSENCE_SALARIE: "absence", FERIE: "jour férié", CONFIRME: "heures confirmées", A_CONFIRMER: "heures à confirmer" };

Deno.serve(async (req) => {
  const jeton = new URL(req.url).searchParams.get("j") ?? "";
  if (!/^[0-9a-f]{32,}$/.test(jeton)) return new Response("Lien d'agenda invalide.", { status: 404 });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data, error } = await admin.rpc("emploi_agenda_passages", { p_jeton: jeton });
  if (error) return new Response("Agenda momentanément indisponible.", { status: 503 });
  const lignes = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Cleaneroo//Emploi CESU et TESE//FR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "X-WR-CALNAME:Cleaneroo - mes passages", "X-PUBLISHED-TTL:PT1H", "REFRESH-INTERVAL;VALUE=DURATION:PT1H"];
  for (const v of (data ?? []) as Array<Record<string, any>>) {
    const debut = String(v.debut ?? "09:00").slice(0, 5), annule = ["ANNULE_DU", "ABSENCE_PREVUE", "ABSENCE_SALARIE", "FERIE"].includes(v.statut);
    const titre = (v.role === "employeur" ? `Passage de ${v.avec ?? "votre salarié(e)"}` : `Travail chez ${v.avec ?? "votre employeur"}`) + (ETAT[v.statut] ? ` (${ETAT[v.statut]})` : "");
    lignes.push("BEGIN:VEVENT", `UID:${v.id}@cleaneroo.fr`, `DTSTAMP:${horodatage()}`,
      `DTSTART;TZID=${v.fuseau}:${ajouterMinutes(v.date, debut, 0)}`, `DTEND;TZID=${v.fuseau}:${ajouterMinutes(v.date, debut, Number(v.minutes) || 60)}`,
      `SUMMARY:${ics(titre)}`, ...(v.adresse ? [`LOCATION:${ics(v.adresse)}`] : []),
      `DESCRIPTION:${ics("Géré par Cleaneroo : pointage, heures et relevés dans votre espace. https://cleaneroo.fr/#/emploi-cesu")}`,
      `STATUS:${annule ? "CANCELLED" : "CONFIRMED"}`, "END:VEVENT");
  }
  lignes.push("END:VCALENDAR");
  return new Response(lignes.map(plier).join("\r\n") + "\r\n", { headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "max-age=900" } });
});
