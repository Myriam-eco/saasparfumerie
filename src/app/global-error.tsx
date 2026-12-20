"use client";

export default function ErreurGlobale({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="fr">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0, background: "#f7f5f0" }}>
        <div style={{ textAlign: "center", maxWidth: 420, padding: 24 }}>
          <h1 style={{ fontWeight: 500 }}>Le logiciel ne répond pas</h1>
          <p style={{ color: "#6f6a62" }}>Réessayez dans un instant. Si cela continue, la base de données ou l&apos;hébergeur est peut-être indisponible.</p>
          <button onClick={reset} style={{ marginTop: 16, padding: "10px 20px", borderRadius: 999, border: 0, background: "#141311", color: "#f7f5f0" }}>Réessayer</button>
        </div>
      </body>
    </html>
  );
}
