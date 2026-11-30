const { neon } = require('@neondatabase/serverless');
require('dotenv').config({ path: '.env.local' });
const sql = neon(process.env.DATABASE_URL);

async function run() {
  const settings = await sql.query("SELECT value FROM settings WHERE key='studio_config'");
  console.log('studio_config:', JSON.stringify(settings[0]?.value, null, 2));
}

run().catch(console.error);

