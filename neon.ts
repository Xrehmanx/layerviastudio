import { defineConfig } from "@neon/config/v1";

// Values come from the environment (or a file passed with `neon deploy --env`).
// Missing optional secrets are left out, so the functions keep their fallbacks.
const secret = (key: string) => ({ value: process.env[key], required: false as const });

const mailEnv = {
  RESEND_API_KEY: secret("RESEND_API_KEY"),
  EMAIL_FROM: secret("EMAIL_FROM"),
  ADMIN_EMAIL: secret("ADMIN_EMAIL"),
  SITE_URL: secret("SITE_URL"),
};

export default defineConfig({
  auth: {
    appName: "Layervia Studio",
    emailAndPassword: { enabled: true },
    socialProviders: { google: true },
  },
  dataApi: true,
  buckets: {
    "project-files": { access: "private" },
    "payment-proofs": { access: "private" },
  },
  functions: {
    submitlead: {
      name: "Submit lead",
      source: "./neon/functions/submitlead/index.ts",
      env: {
        ...mailEnv,
        TURNSTILE_SECRET: secret("TURNSTILE_SECRET"),
      },
    },
    chat: {
      name: "Chat assistant",
      source: "./neon/functions/chat/index.ts",
      env: {
        RESEND_API_KEY: secret("RESEND_API_KEY"),
        SITE_URL: secret("SITE_URL"),
        AI_API_KEY: secret("AI_API_KEY"),
        AI_MODEL: secret("AI_MODEL"),
        AI_BASE_URL: secret("AI_BASE_URL"),
      },
    },
    paymentproof: {
      name: "Submit payment proof",
      source: "./neon/functions/paymentproof/index.ts",
      env: mailEnv,
    },
    files: {
      name: "Project files",
      source: "./neon/functions/files/index.ts",
      env: {
        RESEND_API_KEY: secret("RESEND_API_KEY"),
        SITE_URL: secret("SITE_URL"),
      },
    },
    adminapi: {
      name: "Admin API",
      source: "./neon/functions/adminapi/index.ts",
      env: mailEnv,
    },
  },
  // Branch policy: per-branch tuning
  branch: (branch) => {
    if (branch.isDefault) {
      // Default branch: no overrides, uses project defaults
      return {};
    }
    if (!branch.exists) {
      // New non-default branches: auto-expire
      return { ttl: "7d" };
    }
    return {};
  },
});
