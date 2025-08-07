# MongoDB Tools

This is a collection of scripts/actions to automate MongoDB database clone, export, and import.

## Export a MongoDB database

Exporting a MongoDB database can be done by running the following command:

```bash
npx import-db \
  --mongodb="mongodb://localhost:27017" \
  --db="mydatabase" \
  --out="mydatabase_export" \
  --pretty="true"
```

Parameters:

- `--mongodb`: **(Optional)** The MongoDB connection string. Defaults to `mongodb://localhost:27017`.
- `--db`: **(Required)** The name of the database to export.
- `--out`: **(Optional)** The output directory for the exported data. Defaults to `./backups/{db}-{timestamp}`. Note: prefix `./backups/` will be added automatically.
- `--pretty`: **(Optional)** Format the output JSON files for readability.

## Import a MongoDB database

Importing a MongoDB database can be done by running the following command:

```bash
npx import-db \
  --mongodb="mongodb://localhost:27017" \
  --db="mydatabase" \
  --in="mydatabase_export" \
  --drop="true" \
  --batch="500"
```

Parameters:

- `--mongodb`: **(Optional)** The MongoDB connection string. Defaults to `mongodb://localhost:27017`.
- `--db`: **(Required)** The name of the target database to be imported into.
- `--in`: **(Required)** The directory containing the JSON files to import relative to `./backups` directory.
- `--drop`: **(Optional)** Drop the target database before importing. Defaults to `false`.
- `--batch`: **(Optional)** The number of documents to insert in each batch. Defaults to `500`.

## Clone a MongoDB database

> **Note:** The source and target databases must be in the same MongoDB instance.

Cloning a MongoDB database can be done by running the following command:

```bash
npx clone-db \
  --mongodb="mongodb://localhost:27017" \
  --source="source_database" \
  --target="target_database" \
  --drop="true"
```

Parameters:

- `--mongodb`: **(Optional)** The MongoDB connection string. Defaults to `mongodb://localhost:27017`.
- `--source`: **(Required)** The name of the source database to clone.
- `--target`: **(Required)** The name of the target database to clone into.
- `--drop`: **(Optional)** Drop the source database after cloning. Defaults to `false`.
