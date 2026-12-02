# Suppliers Portal

Suppliers Portal is a home-level entry at `/{locale}/suppliers-portal`. It is available to active APAC Super Admin accounts. Automated health identities, department administrators, editors, and viewers are outside its access scope. The page and the private same-origin gateway check the current Dashboard account on each request. Attachments, report links, and supplier form links go through the same gateway. Dashboard logout ends access to all of them.

The existing private supplier onboarding v1.5.1 package runs as a single Express service on loopback. For a new release, prepare a private runtime directory from the handover package:

```sh
node scripts/prepare-suppliers-portal.mjs <private-v1.5.1-source> <new-private-output>
cd <new-private-output>
npm install --omit=dev --ignore-scripts
npm audit --omit=dev
```

Keep the handover package, prepared runtime, generated lockfile, credentials, data copies and uploads outside the public Dashboard repository. Use the generated lockfile and `npm ci --omit=dev --ignore-scripts` for deployments of that runtime. The preparation uses the included PostgreSQL adapter. Its four tables are explicitly prefixed `public.diam_supplier_` and are separate from Dashboard storage.

- Run the generated `schema.sql` against private PostgreSQL before starting the runtime. Keep `data/` and `uploads/` in a private, persistent location with backups. Production startup requires PostgreSQL to initialize successfully.
- Set the same 32-byte hex value in `DIAM_SUPPLIER_PROXY_SECRET` on the Dashboard and supplier runtime. Set `PORT=4317` and `DIAM_SUPPLIER_PUBLIC_ORIGIN` to the Dashboard HTTPS origin on the runtime. Set `DIAM_SUPPLIER_PORT` on the Dashboard when using a different loopback port.
- Run the runtime under systemd as a single unprivileged process. Leave its port private. The Dashboard gateway is the browser entry point. Configure the existing HTTPS proxy to allow the vendor's bounded upload requests at `/suppliers-portal-runtime/`.

The runtime starts with an empty supplier store. Historical vendor records and attachments require a separate verified export and migration. Supplier-facing access, public report sharing, and legacy login are closed under the current permission policy. AI assessment requires separately configured infrastructure.
