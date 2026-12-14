import { revalidatePath } from "next/cache";
import { depuisWebhook, verifierWebhook, type CommandeWebhook } from "@/lib/shopify";
import { importerVente } from "@/lib/ventes";
import { journaliserSync } from "@/lib/reglages";

const SUJETS = new Set(["orders/create", "orders/paid", "orders/updated", "orders/cancelled"]);

/** Réception des webhooks Shopify (commandes). Authentifiés par signature HMAC. */
export async function POST(req: Request) {
  const corps = await req.text();
  if (!verifierWebhook(corps, req.headers.get("x-shopify-hmac-sha256"))) {
    return new Response("Signature invalide", { status: 401 });
  }
  const sujet = req.headers.get("x-shopify-topic") ?? "";
  if (!SUJETS.has(sujet)) return new Response("Ignoré", { status: 200 });
  try {
    const commande = JSON.parse(corps) as CommandeWebhook;
    const r = await importerVente(await depuisWebhook(commande));
    if (r.resultat !== "doublon" || r.skusInconnus.length) {
      await journaliserSync({
        source: "shopify", operation: `webhook ${sujet}`, statut: r.skusInconnus.length ? "partiel" : "ok",
        resume: `Commande ${commande.name ?? commande.id} : ${r.resultat}${r.numero ? ` (${r.numero})` : ""}${r.skusInconnus.length ? `, SKU inconnus : ${r.skusInconnus.join(", ")}` : ""}`,
      });
    }
    revalidatePath("/", "layout");
    return Response.json({ ok: true, ...r });
  } catch (e) {
    await journaliserSync({ source: "shopify", operation: `webhook ${sujet}`, statut: "erreur", resume: e instanceof Error ? e.message : "Erreur inconnue" });
    // 500 : Shopify renverra le webhook plus tard
    return new Response("Erreur", { status: 500 });
  }
}
