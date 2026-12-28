import webpush from "web-push";

webpush.setVapidDetails(
  process.env.VAPID_SUBJECT,
  process.env.VAPID_PUBLIC_KEY,
  process.env.VAPID_PRIVATE_KEY
);

export async function handler(event) {
  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      body: JSON.stringify({ error: "Méthode non autorisée" }),
    };
  }

  try {
    const { subscription, userAgent, oldEndpoint } = JSON.parse(event.body || "{}");

    if (!subscription?.endpoint) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: "Abonnement push manquant" }),
      };
    }

    const supabaseUrl = process.env.PUBLIC_SUPABASE_URL;
    const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY;

    const headers = {
      apikey: supabaseSecretKey,
      Authorization: `Bearer ${supabaseSecretKey}`,
      "Content-Type": "application/json",
    };
    const table = `${supabaseUrl}/rest/v1/push_subscriptions`;
    const byEndpoint = `endpoint=eq.${encodeURIComponent(subscription.endpoint)}`;
    const row = {
      endpoint: subscription.endpoint,
      subscription,
      user_agent: userAgent || "",
    };

    // Appareil déjà inscrit (nouvel appui sur le bouton) : on met à jour
    // au lieu de créer un doublon, que la base refuserait.
    const existing = await fetch(`${table}?${byEndpoint}&select=endpoint`, { headers });
    const found = existing.ok ? await existing.json() : [];

    const response = found.length
      ? await fetch(`${table}?${byEndpoint}`, { method: "PATCH", headers, body: JSON.stringify(row) })
      : await fetch(table, { method: "POST", headers, body: JSON.stringify(row) });

    const result = await response.text();

    if (!response.ok) {
      return {
        statusCode: response.status,
        body: JSON.stringify({
          error: "Erreur Supabase",
          details: result,
        }),
      };
    }

    // L'appareil vient de renouveler son abonnement : l'ancien ne sert plus.
    if (oldEndpoint && oldEndpoint !== subscription.endpoint) {
      const deletion = await fetch(`${table}?endpoint=eq.${encodeURIComponent(oldEndpoint)}`, {
        method: "DELETE",
        headers,
      });
      if (!deletion.ok) console.error("Suppression ancien abonnement échouée :", deletion.status);
    }

    // Notification de test : prouve que cet appareil reçoit vraiment les envois.
    try {
      await webpush.sendNotification(
        subscription,
        JSON.stringify({
          title: "Notifications activées",
          body: "Cet appareil recevra les nouvelles réservations.",
          url: "/admin/reservations",
        }),
        { urgency: "high" }
      );
    } catch (error) {
      console.error("Push de test refusé :", error.statusCode, error.body || error.message);
      return {
        statusCode: 502,
        body: JSON.stringify({
          error: "Appareil enregistré, mais la notification de test a été refusée",
          details: `${error.statusCode || ""} ${error.body || error.message}`.trim(),
        }),
      };
    }

    return {
      statusCode: 200,
      body: JSON.stringify({ success: true }),
    };
  } catch (error) {
    return {
      statusCode: 500,
      body: JSON.stringify({
        error: error.message || "Erreur serveur",
      }),
    };
  }
}