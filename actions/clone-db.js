#!/usr/bin/env node

const { MongoClient } = require("mongodb");
const cliProgress = require("cli-progress");

// Parse CLI flags like --from=source_db --to=target_db --drop=true
const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const cleaned = arg.replace(/^--/, "");
    const eq = cleaned.indexOf("=");
    if (eq === -1) return [cleaned, true];
    return [cleaned.slice(0, eq), cleaned.slice(eq + 1)];
  })
);

const MONGO_URI = args.mongodb ?? "mongodb://127.0.0.1:27017";
const SOURCE_DB = args.source;
const TARGET_DB = args.target;
const DROP_SOURCE = args.drop === "true";

async function cloneDatabase() {
  const client = new MongoClient(MONGO_URI);
  await client.connect();

  const sourceDb = client.db(SOURCE_DB);
  const targetDb = client.db(TARGET_DB);

  const collections = await sourceDb.listCollections().toArray();

  console.log(
    `Found ${collections.length} collections in source database: ${SOURCE_DB}`
  );
  console.log(`Cloning to target database: ${TARGET_DB}`);

  for (const { name } of collections) {
    console.log(`\n📁 Copying collection: ${name}`);

    const sourceCollection = sourceDb.collection(name);
    const targetCollection = targetDb.collection(name);

    const docs = await sourceCollection.find().toArray();

    // Progress bar setup
    const progressBar = new cliProgress.SingleBar({
      format: `Cloning [{bar}] | {percentage}% | {value}/{total} documents`,
      barCompleteChar: "#",
      barIncompleteChar: "-",
      hideCursor: true,
    });

    if (docs.length > 0) {
      progressBar.start(docs.length, 0);

      for (let i = 0; i < docs.length; i += 200) {
        const batch = docs.slice(i, i + 200); // Process in batches of 200
        await targetCollection.insertMany(batch);
        progressBar.increment(batch.length);
      }

      progressBar.stop();
      console.log(`✅ Collection ${name} cloned successfully!`);
    } else {
      console.log(`⚠️ Collection ${name} is empty, skipping.`);
    }

    // Copy indexes
    const indexes = await sourceCollection.indexes();
    for (const index of indexes) {
      if (index.name === "_id_") continue; // Skip default _id index
      await targetCollection.createIndex(index.key, {
        name: index.name,
        unique: index.unique,
        sparse: index.sparse,
        expireAfterSeconds: index.expireAfterSeconds,
      });
      console.log(`🔍 Index ${index.name} created in target collection.`);
    }

    // Optionally drop the source collection
    if (DROP_SOURCE) {
      console.log(`🗑️ Dropping source collection: ${name}`);
      await sourceCollection.drop();
    }

    console.log(`\n✅ Finished cloning collection: ${name}`);
  }

  console.log(`\n🎉 Database cloning completed successfully!`);
  await client.close();
}

cloneDatabase().catch((error) => {
  console.error("❌ Error during cloning:", error);
  process.exit(1);
});
