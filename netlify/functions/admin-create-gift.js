// Création d'un bon cadeau vendu au comptoir (payé sur place).
// Réservé aux admins connectés (jeton Supabase vérifié).
import {
  json, sb, getAdminUser, generateCode, expiryDate, sendVoucherEmails,
  MONTANT_MIN, MONTANT_MAX,
} from "../lib/gift.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MODES = ["CB", "Espèces", "Chèque", "Chèques-Vacances", "Autre"];
const clean = (v, max) => String(v ?? "").trim().slice(0, max);

export async function handler(event) {
  if (event.httpMethod !== "POST") return json(405, { error: "Méthode non autorisée" });

  const user = await getAdminUser(event.headers.authorization || event.headers.Authorization);
  if (!user) return json(401, { error: "Non autorisé" });

  let input;
  try { input = JSON.parse(event.body || "{}"); }
  catch { return json(400, { error: "Requête invalide" }); }

  const montant = Number(input.montant);
  if (!Number.isInteger(montant) || montant < MONTANT_MIN || montant > MONTANT_MAX) {
    return json(400, { error: `Le montant doit être un nombre entier entre ${MONTANT_MIN} € et ${MONTANT_MAX} €.` });
  }

  const acheteur_nom = clean(input.acheteur_nom, 80);
  if (!acheteur_nom) return json(400, { error: "Indiquez le nom de l'acheteur." });

  const acheteur_email = clean(input.acheteur_email, 120).toLowerCase();
  if (!EMAIL_RE.test(acheteur_email)) return json(400, { error: "Indiquez un email valide : le bon y est envoyé." });

  const mode_paiement = MODES.includes(input.mode_paiement) ? input.mode_paiement : null;
  if (!mode_paiement) return json(400, { error: "Choisissez le moyen de paiement." });

  const base = {
    montant_cents: montant * 100,
    solde_cents: montant * 100,
    acheteur_nom,
    acheteur_email,
    beneficiaire_nom: clean(input.beneficiaire_nom, 80) || null,
    message: clean(input.message, 300) || null,
    envoyer_au_beneficiaire: false,
    statut: "paye",
    paye_le: new Date().toISOString(),
    expire_le: expiryDate(),
    origine: "comptoir",
    mode_paiement,
    note_admin: `Vendu au comptoir par ${user.email || "admin"}`,
  };

  let bon;
  try {
    for (let attempt = 0; attempt < 3 && !bon; attempt++) {
      try {
        [bon] = await sb("bons_cadeaux", {
          method: "POST",
          prefer: "return=representation",
          body: { ...base, code: generateCode() },
        });
      } catch (e) {
        // Code déjà pris (très improbable) : on réessaie avec un autre
        if (!String(e.message).includes("duplicate")) throw e;
      }
    }
    if (!bon) throw new Error("Impossible de générer un code unique");
  } catch (error) {
    console.error("admin-create-gift :", error);
    const hint = /origine|mode_paiement/.test(error.message)
      ? " — exécutez le script supabase/bons_cadeaux_comptoir.sql dans Supabase."
      : "";
    return json(500, { error: (error.message || "Erreur serveur") + hint });
  }

  let emailError = null;
  try { await sendVoucherEmails(bon, { notifyAdmin: false, onlyTo: "acheteur" }); }
  catch (e) { emailError = e.message; console.error("admin-create-gift (email) :", e); }

  return json(200, { bon, emailError });
}
