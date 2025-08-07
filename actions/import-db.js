#!/usr/bin/env node

const { MongoClient } = require("mongodb");
const { EJSON } = require("bson");
const fs = require("fs");
const path = require("path");
const cliProgress = require("cli-progress");

// --- CLI parsing (split only on FIRST '=' so URLs stay intact) -------------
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
const IN = args.in;
const IN_DIR = `./backups/${IN}`;
const DROP_COLS = args.drop === "true" || args.drop === true;
const BATCH = Number(args.batch ?? 500);

if (!DB_NAME) {
  console.error("❌  --db flag is required (target database name)");
  process.exit(1);
}

if (!IN_DIR) {
  console.error("❌  --in flag is required (directory with *.json files)");
  process.exit(1);
}

async function importDatabase() {
  const client = new MongoClient(MONGO_URI);
  await client.connect();
  console.log(`🚀 Connected to MongoDB (${MONGO_URI})`);

  const db = client.db(DB_NAME);

  // Read JSON files in directory
  const files = fs
    .readdirSync(IN_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort();

  if (files.length === 0) {
    console.log(`⚠️  No *.json files found in ${path.resolve(IN_DIR)}`);
    await client.close();
    return;
  }

  console.log(`📥 Importing ${files.length} file(s) into "${DB_NAME}"\n`);

  for (const file of files) {
    const collectionName = path.basename(file, ".json");
    const filePath = path.join(IN_DIR, file);

    console.log(`➜ Collection: ${collectionName}`);

    const collection = db.collection(collectionName);

    if (DROP_COLS) {
      console.log("  🗑️  Dropping existing collection first …");
      await collection.drop().catch(() => {}); // ignore “ns not found”
    }

    // Read entire file (if files are huge, switch to a streaming parser)
    const raw = fs.readFileSync(filePath, "utf8");
    const docs = EJSON.parse(raw); // array

    if (!Array.isArray(docs) || docs.length === 0) {
      console.log("  ⚠️  File is empty, skipping.\n");
      continue;
    }

    // Progress bar
    const pbar = new cliProgress.SingleBar({
      format:
        "  [{bar}] {percentage}% | {value}/{total} docs (inserted {inserted}, skipped {skipped})",
      barCompleteChar: "#",
      barIncompleteChar: "-",
      hideCursor: true,
      clearOnComplete: true,
    });
    pbar.start(docs.length, 0, { inserted: 0, skipped: 0 });

    let inserted = 0,
      skipped = 0;

    for (let i = 0; i < docs.length; i += BATCH) {
      const batch = docs.slice(i, i + BATCH);
      try {
        const result = await collection.insertMany(batch, { ordered: false });
        inserted += result.insertedCount;
      } catch (err) {
        // Duplicate key errors (code 11000) are expected when docs already exist
        if (err.code === 11000 || err.writeErrors) {
          const dupCount = err.result?.result?.nInserted
            ? batch.length - err.result.result.nInserted
            : err.writeErrors?.filter((e) => e.code === 11000).length || 0;
          inserted += batch.length - dupCount;
          skipped += dupCount;
        } else {
          console.error(`  ❌  Unexpected error:`, err);
          process.exit(1);
        }
      }
      pbar.increment(batch.length, { inserted, skipped });
    }

    pbar.stop();
    console.log(
      `  ✅ Done – inserted ${inserted}, skipped ${skipped} (total ${docs.length})\n`
    );
  }

  await client.close();
  console.log("🎉 Import completed successfully!");
}

importDatabase().catch((err) => {
  console.error("❌  Error during import:", err);
  process.exit(1);
});
