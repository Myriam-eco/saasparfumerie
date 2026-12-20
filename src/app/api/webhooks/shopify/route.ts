import { revalidatePath } from "next/cache";
import { depuisWebhook, verifierWebhook, type CommandeWebhook } from "@/lib/shopify";
import { importerVente } from "@/lib/ventes";
import { journaliserSync } from "@/lib/reglages";
import { rattrapageShopify } from "@/lib/synchro";

const SUJETS = new Set(["orders/create", "orders/paid", "orders/updated", "orders/cancelled", "refunds/create"]);

/** Réception des webhooks Shopify (commandes). Authentifiés par signature HMAC. */
export async function POST(req: Request) {
  const corps = await req.text();
  if (!verifierWebhook(corps, req.headers.get("x-shopify-hmac-sha256"))) {
    return new Response("Signature invalide", { status: 401 });
  }
  const sujet = req.headers.get("x-shopify-topic") ?? "";
  if (!SUJETS.has(sujet)) return new Response("Ignoré", { status: 200 });
  try {
    if (sujet === "refunds/create") {
      // Le remboursement ne contient pas la commande : on relit les commandes récentes (rattrapage),
      // qui portent le statut « remboursée » ou « partiellement remboursée ».
      await rattrapageShopify(null).catch(() => undefined);
      revalidatePath("/", "layout");
      return Response.json({ ok: true });
    }
    const commande = JSON.parse(corps) as CommandeWebhook;
    if (!commande?.id || !Array.isArray(commande.line_items)) return new Response("Commande illisible", { status: 400 });
    const r = await importerVente(await depuisWebhook(commande));
    if (r.resultat !== "doublon" || r.skusInconnus.length || r.avertissement) {
      await journaliserSync({
        source: "shopify", operation: `webhook ${sujet}`, statut: r.skusInconnus.length || r.avertissement ? "partiel" : "ok",
        resume: `Commande ${commande.name ?? commande.id} : ${r.resultat}${r.numero ? ` (${r.numero})` : ""}${r.skusInconnus.length ? `, SKU inconnus : ${r.skusInconnus.join(", ")}` : ""}${r.avertissement ? `. ${r.avertissement}` : ""}`,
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
