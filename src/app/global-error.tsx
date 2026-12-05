"use client";

/** Last-resort error screen if the root layout itself fails. Plain styles: the app's CSS may not have loaded. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en-GB">
      <body style={{ margin: 0, minHeight: "100dvh", display: "grid", placeItems: "center", background: "#0a0a0b", color: "#f4f4f5", fontFamily: "system-ui, sans-serif", textAlign: "center", padding: 24 }}>
        <div>
          <p style={{ fontSize: 56, fontWeight: 800, fontStyle: "italic", color: "#F56404", margin: 0 }}>Oops</p>
          <h1 style={{ fontSize: 22, margin: "8px 0" }}>The Auto Surgeon POS hit a problem</h1>
          <p style={{ color: "#a1a1aa", maxWidth: 420 }}>
            Check the internet connection and try again.
            {error.digest ? ` If it keeps happening, quote ${error.digest}.` : ""}
          </p>
          <button onClick={reset} style={{ marginTop: 20, background: "#F56404", color: "#fff", border: 0, borderRadius: 12, padding: "14px 28px", fontSize: 16, fontWeight: 700, cursor: "pointer" }}>
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
