import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const prefix = "/suppliers-portal-runtime";
const tablePrefix = "diam_supplier_";
const [sourcePath, destinationPath] = process.argv.slice(2);
if (!sourcePath || !destinationPath) {
  throw new Error("Usage: node scripts/prepare-suppliers-portal.mjs <private-v1.5.1-source> <new-private-output>");
}
const source = resolve(sourcePath);
const destination = resolve(destinationPath);
if (existsSync(destination)) throw new Error("Choose a new output directory.");
const read = (path) => readFileSync(join(source, path), "utf8").replaceAll("\r\n", "\n");
const manifest = JSON.parse(read("package.json"));
if (manifest.name !== "diam-supplier-onboarding" || manifest.version !== "1.5.1") {
  throw new Error("Expected the DIAM supplier onboarding v1.5.1 code package.");
}
function write(path, content) {
  writeFileSync(join(destination, path), content, { flag: "wx" });
}
function replaceOnce(content, from, to) {
  const start = content.indexOf(from);
  if (start === -1 || content.indexOf(from, start + from.length) !== -1) {
    throw new Error("The vendor source does not match its expected integration point: " + from);
  }
  return content.slice(0, start) + to + content.slice(start + from.length);
}

let server = read("server.js");
server = replaceOnce(server, "const app = express();", `const app = express();
const portalSecret = process.env.DIAM_SUPPLIER_PROXY_SECRET || '';
const portalOrigin = new URL(process.env.DIAM_SUPPLIER_PUBLIC_ORIGIN || '');
if (!/^[a-f0-9]{64}$/i.test(portalSecret) ||
    (portalOrigin.protocol !== 'https:' &&
      !(portalOrigin.protocol === 'http:' && portalOrigin.hostname === '127.0.0.1')) ||
    portalOrigin.origin !== portalOrigin.href.slice(0, -1)) {
  throw new Error('Suppliers Portal requires its private gateway credentials and public origin.');
}
if (!process.env.DATABASE_URL && process.env.DIAM_SUPPLIER_LOCAL_ONLY !== '1') {
  throw new Error('Suppliers Portal requires a database connection.');
}
const portalAuthorization = Buffer.from('Bearer ' + portalSecret);
app.disable('x-powered-by');
app.use((req, res, next) => {
  const supplied = Buffer.from(req.get('authorization') || '');
  if (supplied.length !== portalAuthorization.length ||
      !crypto.timingSafeEqual(supplied, portalAuthorization)) {
    return res.status(401).json({ error: 'Dashboard session required' });
  }
  if (['/api/login', '/api/logout', '/login.html'].includes(req.path.toLowerCase())) {
    return res.sendStatus(404);
  }
  const actor = Buffer.from(req.get('x-diam-supplier-actor') || '', 'base64url').toString();
  if (!actor.trim() || actor.length > 200) return res.sendStatus(403);
  req.user = { name: actor, role: '采购', dept: '采购', isAdmin: true };
  next();
});`);
server = replaceOnce(server, "function requireAuth(req, res, next) {", "function requireAuth(req, res, next) {\n  if (req.user) return next();");
const startBase = server.indexOf("function baseUrlOf(req) {");
const endBase = server.indexOf("function withShare(url) {");
if (startBase < 0 || endBase <= startBase) throw new Error("Cannot locate the portal link configuration.");
server = server.slice(0, startBase) + `function baseUrlOf() {
  return portalOrigin.origin + '${prefix}';
}
function shareCodeOf() { return ''; }

` + server.slice(endBase);
server = replaceOnce(server, "app.listen(PORT, '0.0.0.0',", `if (!status.ready && process.env.DIAM_SUPPLIER_LOCAL_ONLY !== '1') {
    throw new Error('Suppliers Portal could not load its database.');
  }
  app.listen(PORT, '127.0.0.1',`);

const publicFiles = [
  "admin.html", "admin.js", "detail.html", "detail.js", "form.html",
  "form.js", "guide.html", "mobile.css", "report.html", "scoring-guide.html", "style.css",
];
const browserLinks = /(["'`])\/(?=(?:api\/|apps\/|reports\/|r\/|login\.html|(?:admin|guide|scoring-guide)(?=["'`])|(?:admin|detail|form)\.js|(?:style|mobile)\.css))/g;
let formScript = read("public/form.js");
formScript = replaceOnce(formScript, "decodeURIComponent(location.pathname.replace", `decodeURIComponent(location.pathname.slice('${prefix}'.length).replace`);
let adminPage = read("public/admin.html");
adminPage = replaceOnce(adminPage, '<button class="link" onclick="logout()">退出</button>', "");
let blobs = read("lib/blobs.js");
blobs = replaceOnce(blobs, "url: `/uploads/", "url: `" + prefix + "/uploads/");
blobs = replaceOnce(blobs, "url: `/api/file/", "url: `" + prefix + "/api/file/");
let postgres = read("deploy/cloud-pg.js");
postgres = replaceOnce(postgres, "this.table = id(table);", `this.table = 'public.' + id('${tablePrefix}' + table);
    this.primaryKey = DEFAULT_PK[table];`);
postgres = replaceOnce(postgres, "const pk = DEFAULT_PK[this.table];", "const pk = this.primaryKey;");
const schema = read("deploy/schema.sql").replace(
  /\b(applications|app_settings|app_users|attachments)(?=\b|_)/g,
  tablePrefix + "$1",
);

if (!existsSync(dirname(destination))) throw new Error("The private output parent directory must exist.");
for (const folder of ["lib", "public", "data"]) mkdirSync(join(destination, folder), { recursive: true });
write("package.json", JSON.stringify({
  name: manifest.name, version: manifest.version, private: true,
  scripts: { start: "node server.js" },
  dependencies: { express: "^4.22.1", pg: "^8.23.0", qrcode: "^1.5.4" },
}, null, 2) + "\n");
write("server.js", server);
write("lib/cloud.js", postgres);
write("lib/blobs.js", blobs);
for (const file of ["aireview.js", "config.js", "db.js", "session.js", "users.js"]) {
  let contents = read("lib/" + file);
  if (file === "db.js") {
    contents = contents.replace(/^(    (?:shareCode|publicUrl): )'[^']*',/gm, "$1'',");
  }
  write("lib/" + file, contents);
}
for (const file of publicFiles) {
  const content = file === "admin.html" ? adminPage : file === "form.js" ? formScript : read("public/" + file);
  write("public/" + file, content.replace(browserLinks, "$1" + prefix + "/"));
}
write("schema.sql", schema);
write("data/db.json", JSON.stringify({
  settings: { users: [], shareCode: "", publicUrl: "", baseUrl: "" },
  seq: 0,
  applications: [],
}, null, 2) + "\n");
