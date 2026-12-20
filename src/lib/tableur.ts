import "server-only";
import { inflateRawSync } from "node:zlib";

/**
 * Lecture d'un tableau envoyé par un revendeur : CSV (séparateur ; , ou tabulation, UTF-8 ou Windows-1252)
 * ou classeur Excel .xlsx (première feuille). Sans dépendance externe : le .xlsx est une archive ZIP
 * dont on lit les chaînes partagées et la première feuille.
 */
export function lireTableau(octets: Buffer, nom: string): string[][] {
  const zip = octets.length > 4 && octets.readUInt32LE(0) === 0x04034b50;
  if (zip || /\.xlsx$/i.test(nom)) return lireXlsx(octets);
  if (/\.xls$/i.test(nom)) throw new Error("L'ancien format Excel .xls n'est pas lu : enregistrez le fichier en .xlsx ou en CSV.");
  let texte = new TextDecoder("utf-8").decode(octets).replace(/^\uFEFF/, "");
  if (texte.includes("\uFFFD")) texte = new TextDecoder("windows-1252").decode(octets);
  const lignes = texte.split(/\r?\n/).filter((l) => l.trim());
  if (!lignes.length) return [];
  const entete = lignes[0];
  const sep = [";", "\t", ","].sort((a, b) => entete.split(b).length - entete.split(a).length)[0];
  return lignes.map((l) => decouper(l, sep));
}

function decouper(ligne: string, sep: string) {
  const out: string[] = [];
  let cur = "", guillemets = false;
  for (let i = 0; i < ligne.length; i++) {
    const c = ligne[i];
    if (c === '"') {
      if (guillemets && ligne[i + 1] === '"') { cur += '"'; i++; } else guillemets = !guillemets;
    } else if (c === sep && !guillemets) { out.push(cur); cur = ""; } else cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim());
}

/** Fichiers d'une archive ZIP (répertoire central), décompressés à la demande. */
function lireZip(b: Buffer) {
  let fin = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (b.readUInt32LE(i) === 0x06054b50) { fin = i; break; }
  if (fin < 0) throw new Error("Fichier Excel illisible.");
  const nb = b.readUInt16LE(fin + 10);
  let p = b.readUInt32LE(fin + 16);
  const fichiers = new Map<string, () => Buffer>();
  for (let i = 0; i < nb; i++) {
    if (b.readUInt32LE(p) !== 0x02014b50) throw new Error("Fichier Excel illisible.");
    const methode = b.readUInt16LE(p + 10);
    const taille = b.readUInt32LE(p + 20);
    const lNom = b.readUInt16LE(p + 28), lExtra = b.readUInt16LE(p + 30), lCom = b.readUInt16LE(p + 32);
    const local = b.readUInt32LE(p + 42);
    const nom = b.toString("utf8", p + 46, p + 46 + lNom);
    fichiers.set(nom, () => {
      const debut = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
      const brut = b.subarray(debut, debut + taille);
      if (methode === 0) return Buffer.from(brut);
      if (methode === 8) return inflateRawSync(brut, { maxOutputLength: 50 * 1024 * 1024 });
      throw new Error("Compression non prise en charge.");
    });
    p += 46 + lNom + lExtra + lCom;
  }
  return fichiers;
}

const entites = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, "&");
const texteXml = (fragment: string) => entites([...fragment.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(""));

function colonne(ref: string) {
  const lettres = ref.replace(/\d+/g, "");
  let n = 0;
  for (const c of lettres) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

/** Numéro de série Excel (jours depuis 1899-12-30) vers AAAA-MM-JJ, pour les cellules au format date. */
const dateExcel = (n: number) => new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 864e5).toISOString().slice(0, 10);

function lireXlsx(b: Buffer): string[][] {
  const z = lireZip(b);
  const lire = (n: string) => z.get(n)?.().toString("utf8");
  const partagees = [...(lire("xl/sharedStrings.xml") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texteXml(m[1]));
  // Styles de date (formats intégrés 14 à 22 et formats personnalisés contenant j/d, m, a/y)
  const styles = lire("xl/styles.xml") ?? "";
  const formatsDate = new Set([14, 15, 16, 17, 22]);
  for (const m of styles.matchAll(/<numFmt numFmtId="(\d+)" formatCode="([^"]*)"/g)) if (/[dj].*m|m.*[dj]|y{2}|a{2}/i.test(m[2]) && !/h|s/i.test(m[2])) formatsDate.add(Number(m[1]));
  const xfs = /<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/.exec(styles)?.[1] ?? "";
  const styleDate = [...xfs.matchAll(/<xf [^>]*numFmtId="(\d+)"/g)].map((m) => formatsDate.has(Number(m[1])));
  const classeur = lire("xl/workbook.xml") ?? "";
  const rels = lire("xl/_rels/workbook.xml.rels") ?? "";
  const rid = /<sheet [^>]*r:id="([^"]+)"/.exec(classeur)?.[1];
  const cible = rid ? new RegExp(`<Relationship [^>]*Id="${rid}"[^>]*Target="([^"]+)"`).exec(rels)?.[1] ?? new RegExp(`Target="([^"]+)"[^>]*Id="${rid}"`).exec(rels)?.[1] : null;
  const chemin = cible ? (cible.startsWith("/") ? cible.slice(1) : `xl/${cible}`) : "xl/worksheets/sheet1.xml";
  const feuille = lire(chemin) ?? lire("xl/worksheets/sheet1.xml");
  if (!feuille) throw new Error("Aucune feuille trouvée dans le fichier Excel.");
  const lignes: string[][] = [];
  for (const r of feuille.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const ligne: string[] = [];
    for (const c of r[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1];
      const ref = /r="([A-Z]+\d+)"/.exec(attrs)?.[1];
      const type = /t="(\w+)"/.exec(attrs)?.[1];
      const s = Number(/s="(\d+)"/.exec(attrs)?.[1] ?? -1);
      const v = /<v>([\s\S]*?)<\/v>/.exec(c[2] ?? "")?.[1];
      let val = "";
      if (type === "s" && v != null) val = partagees[Number(v)] ?? "";
      else if (type === "inlineStr") val = texteXml(c[2] ?? "");
      else if (v != null) val = type === "str" || type === "b" || type === "e" ? entites(v) : styleDate[s] ? dateExcel(Number(v)) : v;
      ligne[ref ? colonne(ref) : ligne.length] = val.trim();
    }
    if (ligne.some((x) => x)) lignes.push(Array.from(ligne, (x) => x ?? ""));
  }
  return lignes;
}
