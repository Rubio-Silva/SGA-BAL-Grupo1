// Conexão com o MySQL (banco criado pelo script database/sga_bal_mysql.sql)
const mysql = require('mysql2/promise');

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'sga_bal',
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true,
});

// Executa uma consulta e devolve as linhas (SELECT) ou o resultado (INSERT/UPDATE)
async function query(sql, params = []) {
  const [result] = await pool.execute(sql, params);
  return result;
}

// Executa várias operações numa única transação
async function transacao(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const q = async (sql, params = []) => (await conn.execute(sql, params))[0];
    const r = await fn(q);
    await conn.commit();
    return r;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

module.exports = { pool, query, transacao };
