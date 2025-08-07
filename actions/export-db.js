#!/usr/bin/env node

const { MongoClient } = require("mongodb");
const { EJSON } = require("bson"); // Preserves ObjectId, Date, etc.
const fs = require("fs");
const path = require("path");
const cliProgress = require("cli-progress");

// --- CLI parsing -----------------------------------------------------------
const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const cleaned = arg.replace(/^--/, "");
    const eq = cleaned.indexOf("=");
    if (eq === -1) return [cleaned, true];
    return [cleaned.slice(0, eq), cleaned.slice(eq + 1)];
  })
);

const MONGO_URI = args.mongodb ?? "mongodb://127.0.0.1:27017";
const DB_NAME = args.db;
const PRETTY = args.pretty === "true" || args.pretty === true;
const OUT = args.out ?? `${DB_NAME}-${new Date().valueOf()}`;
const OUT_DIR = `./backups/${OUT}`;

if (!DB_NAME) {
  console.error("❌  --db flag is required (name of the database to export)");
  process.exit(1);
}

// --- Helpers ---------------------------------------------------------------
/** Ensures directory exists */
function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

/** Returns a writable stream that starts a JSON array */
function createJsonArrayStream(filePath) {
  const stream = fs.createWriteStream(filePath, { flags: "w" });
  stream.write("[\n");
  return stream;
}

/** Closes the JSON array by writing `]` (and newline) */
function closeJsonArrayStream(stream) {
  stream.end("\n]");
}

// --- Main ------------------------------------------------------------------
async function exportDatabase() {
  ensureDir(OUT_DIR);
  const client = new MongoClient(MONGO_URI);
  await client.connect();
  console.log(`🚀 Connected to MongoDB (${MONGO_URI})`);

  const db = client.db(DB_NAME);
  const collections = await db.listCollections().toArray();
  console.log(`📂 Found ${collections.length} collections in "${DB_NAME}"`);
  console.log(`📤 Exporting to directory: ${path.resolve(OUT_DIR)}\n`);

  for (const { name } of collections) {
    console.log(`➜ Exporting collection: ${name}`);

    const collection = db.collection(name);
    const totalDocs = await collection.estimatedDocumentCount();

    // Progress bar (only if we know total)
    const pbar = new cliProgress.SingleBar({
      format: `  [{bar}] {percentage}% | {value}/{total} docs`,
      barCompleteChar: "#",
      barIncompleteChar: "-",
      hideCursor: true,
      clearOnComplete: true,
    });
    pbar.start(totalDocs || 1, 0); // totalDocs==0 handled later

    const filePath = path.join(OUT_DIR, `${name}.json`);
    const stream = createJsonArrayStream(filePath);

    // Stream documents in batches to avoid high memory use.
    const cursor = collection.find().batchSize(500);
    let first = true;
    for await (const doc of cursor) {
      // Add comma + newline between documents
      if (!first) stream.write(",\n");
      first = false;
      stream.write(
        EJSON.stringify(doc, null, PRETTY ? 2 : 0) // pretty‑print if requested
      );
      pbar.increment();
    }

    // Handle empty collection
    if (first) {
      console.log("  (collection is empty)");
    }

    closeJsonArrayStream(stream);
    await new Promise((res) => stream.on("finish", res));

    pbar.stop();
    console.log(`  ✅ Saved ${totalDocs} docs → ${filePath}\n`);
  }

  await client.close();
  console.log("🎉 Export completed successfully!");
}

exportDatabase().catch((err) => {
  console.error("❌  Error during export:", err);
  process.exit(1);
});
