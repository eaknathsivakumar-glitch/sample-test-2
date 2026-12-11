const fs = require("node:fs");
const { Client } = require("pg");
(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query(fs.readFileSync(__dirname + "/schema.sql", "utf8"));
  await db.end();
  console.log("schema ready");
})().catch((error) => { console.error(error.message); process.exit(1); });
