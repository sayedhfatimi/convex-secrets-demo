import { useConvexAuth } from "convex/react";

const NPM = "https://www.npmjs.com/package/@sayedhfatimi/convex-secrets";
const DOCS = "https://convex-secrets.dev";

/** A placeholder until the demo's panels land. */
export function App() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  return (
    <main>
      <h1>convex-secrets demo</h1>
      <p>
        <a href={NPM}>npm</a> · <a href={DOCS}>docs</a>
      </p>
      <p>
        {isLoading
          ? "Loading…"
          : isAuthenticated
            ? "Signed in."
            : "Signed out."}
      </p>
    </main>
  );
}
