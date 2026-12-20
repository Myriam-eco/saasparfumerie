/** Refuse les mots de passe évidents (en plus de la longueur minimale de 10 caractères). */
export function motDePasseTropSimple(mdp: string, email: string) {
  const m = mdp.toLowerCase();
  const local = email.split("@")[0].toLowerCase();
  return /^(.)\1+$/.test(m) || m.includes("gamalion") || (local.length >= 4 && m.includes(local)) || /^(0123456789|1234567890|azertyuiop|motdepasse|password)/.test(m);
}

/** Mot de passe provisoire lisible (sans caractères ambigus), à transmettre de vive voix. */
export function motDePasseProvisoire() {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const octets = crypto.getRandomValues(new Uint8Array(14));
  const brut = [...octets].map((o) => alphabet[o % alphabet.length]).join("");
  return `${brut.slice(0, 4)}-${brut.slice(4, 9)}-${brut.slice(9)}`;
}
