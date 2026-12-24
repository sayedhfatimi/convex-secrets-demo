import authPassword from "@convex-dev/auth/components/password/convex.config.js";
import authUsername from "@convex-dev/auth/components/username/convex.config.js";
import auth from "@convex-dev/auth/convex.config.js";
import rateLimiter from "@convex-dev/rate-limiter/convex.config.js";
import secrets from "@sayedhfatimi/convex-secrets/convex.config.js";
import { defineApp } from "convex/server";
import { v } from "convex/values";

// #region mount
// The env keyring's keys live in the deployment's SECRETS_KEKS. The app
// declares it and binds it as a reference the deployment resolves, never a
// literal (which would bake the key into the pushed config).
const app = defineApp({ env: { SECRETS_KEKS: v.optional(v.string()) } });
app.use(auth);
app.use(authUsername);
app.use(authPassword);
app.use(secrets, { env: { SECRETS_KEKS: app.env.SECRETS_KEKS } });
app.use(rateLimiter);
// #endregion

export default app;
