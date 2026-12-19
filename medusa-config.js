const { loadEnv, defineConfig } = require("@medusajs/framework/utils");

loadEnv(process.env.NODE_ENV || "development", process.cwd());

// Patch pg global defaults so ALL connections (including per-module
// migrations that create their own pools) use SSL without cert verification.
// databaseDriverOptions alone only covers Medusa's main connection.
// A local development database (localhost) has no SSL, so it is skipped there.
const isLocalDb = /@(localhost|127\.0\.0\.1)(:|\/)/.test(process.env.DATABASE_URL || "");
const dbSsl = isLocalDb ? false : { rejectUnauthorized: false };
const pg = require("pg");
pg.defaults.ssl = dbSsl;

// SSL is set above (encrypted, Supabase's pooler certificate not verified).
// MikroORM 6.6.20+ lets sslmode/ssl in DATABASE_URL replace that, and
// "sslmode=require" now means full certificate verification, which the
// Supabase pooler fails, so the database connection would fail.
// Remove those URL settings so the SSL config above always applies.
const SSL_URL_PARAMS = ["sslmode", "ssl", "sslcert", "sslkey", "sslrootcert", "sslpassword", "uselibpqcompat"];
function withoutSslParams(url) {
  if (!url || !/[?&](ssl|uselibpqcompat)/i.test(url)) return url;
  try {
    const parsed = new URL(url);
    SSL_URL_PARAMS.forEach((key) => parsed.searchParams.delete(key));
    return parsed.toString();
  } catch {
    return url;
  }
}
process.env.DATABASE_URL = withoutSslParams(process.env.DATABASE_URL);

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    databaseDriverOptions: { ssl: dbSsl },
    redisUrl: process.env.REDIS_URL,
    http: {
      port: parseInt(process.env.PORT || "9000"),
      storeCors: process.env.STORE_CORS,
      adminCors: process.env.ADMIN_CORS,
      authCors: process.env.AUTH_CORS,
      jwtSecret: process.env.JWT_SECRET || "supersecret",
      cookieSecret: process.env.COOKIE_SECRET || "supersecret",
    },
  },
  admin: {
    disable: false,
    // "/" = the admin calls the server it is served from, so the same build
    // works on localhost, the Hostinger temporary domain and admin.ecozynth.com.
    // Set MEDUSA_ADMIN_BACKEND_URL only if the admin is ever hosted separately.
    backendUrl: process.env.MEDUSA_ADMIN_BACKEND_URL || "/",
    // Branding, logo and extra product fields (see admin-customizations.js).
    // Only called while building the admin, so the production server, which
    // runs from .medusa/server, never loads that file.
    vite: () => require("./admin-customizations").viteConfig(),
  },
  modules: [
    // Custom modules must use an absolute path from this file's folder
    // (require("path").join(__dirname, "src", "modules", "<name>")): Hostinger
    // starts start.js from the project root, and a relative "./src/..." then
    // finds the TypeScript source instead of the compiled module (503).
    {
      // Leads (website forms, chat, WhatsApp) and chat sessions
      resolve: require("path").join(__dirname, "src", "modules", "lead"),
    },
    // Emails (new lead alerts) through SendGrid, only when it is set up.
    ...(process.env.SENDGRID_API_KEY
      ? [
          {
            resolve: "@medusajs/medusa/notification",
            options: {
              providers: [
                {
                  resolve: "@medusajs/notification-sendgrid",
                  id: "sendgrid",
                  options: {
                    channels: ["email"],
                    api_key: process.env.SENDGRID_API_KEY,
                    from: process.env.SENDGRID_FROM,
                  },
                },
              ],
            },
          },
        ]
      : []),
    {
      resolve: "@medusajs/medusa/fulfillment",
      options: {
        providers: [
          {
            resolve: "@medusajs/fulfillment-manual",
            id: "manual",
          },
        ],
      },
    },
    ...(process.env.STRIPE_API_KEY
      ? [
          {
            resolve: "@medusajs/medusa/payment",
            options: {
              providers: [
                {
                  resolve: "@medusajs/payment-stripe",
                  id: "stripe",
                  options: {
                    apiKey: process.env.STRIPE_API_KEY,
                  },
                },
              ],
            },
          },
        ]
      : []),
    {
      // Files (product images): Cloudflare R2 when S3_* settings are present,
      // otherwise the local "static" folder (fine for development only).
      resolve: "@medusajs/medusa/file",
      options: {
        providers: [
          process.env.S3_BUCKET
            ? {
                resolve: "@medusajs/file-s3",
                id: "s3",
                options: {
                  file_url: process.env.S3_FILE_URL,
                  access_key_id: process.env.S3_ACCESS_KEY_ID,
                  secret_access_key: process.env.S3_SECRET_ACCESS_KEY,
                  region: process.env.S3_REGION || "auto",
                  bucket: process.env.S3_BUCKET,
                  endpoint: process.env.S3_ENDPOINT,
                  additional_client_config: { forcePathStyle: true },
                },
              }
            : {
                resolve: "@medusajs/file-local",
                id: "local",
                options: {
                  upload_dir: "static",
                  backend_url: `${
                    process.env.MEDUSA_BACKEND_URL || "http://localhost:9000"
                  }/static`,
                },
              },
        ],
      },
    },
  ],
});
