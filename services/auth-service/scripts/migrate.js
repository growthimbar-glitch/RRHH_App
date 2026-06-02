require('dotenv').config();
const fs   = require('fs');
const path = require('path');
const pool = require('../src/db');

async function migrate() {
  const sql = fs.readFileSync(
    path.join(__dirname, '../migrations/001_init.sql'),
    'utf8'
  );
  await pool.query(sql);
  console.log('✅ Migración completada — schema imb_auth listo');
  await pool.end();
}

migrate().catch((err) => {
  console.error('❌ Error en migración:', err.message);
  process.exit(1);
});
