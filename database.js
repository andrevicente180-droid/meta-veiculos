const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcryptjs');

const db = new sqlite3.Database(path.join(__dirname, 'autoprime.db'), (err) => {
  if (err) console.error('Erro banco:', err);
  else console.log('Banco conectado.');
});

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function(err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

async function init() {
  await run(`CREATE TABLE IF NOT EXISTS veiculos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    marca TEXT, modelo TEXT, ano INTEGER, preco REAL,
    km INTEGER DEFAULT 0, combustivel TEXT DEFAULT 'Flex',
    cor TEXT, cambio TEXT DEFAULT 'Manual', portas INTEGER DEFAULT 4,
    descricao TEXT, fotos TEXT DEFAULT '[]',
    destaque INTEGER DEFAULT 0, vendido INTEGER DEFAULT 0,
    criado_em DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  await run(`CREATE TABLE IF NOT EXISTS admin (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario TEXT UNIQUE, senha TEXT
  )`);

  const existing = await get('SELECT id FROM admin WHERE usuario = ?', ['admin']);
  if (!existing) {
    const hash = await bcrypt.hash('autoprime123', 10);
    await run('INSERT INTO admin (usuario, senha) VALUES (?, ?)', ['admin', hash]);
    console.log('Admin criado: admin / autoprime123');
  }

  const count = await get('SELECT COUNT(*) as c FROM veiculos');
  if (count.c === 0) {
    const carros = [
      ['Toyota','Corolla',2022,119900,28000,'Flex','Prata','Automatico',4,'Excelente estado, unico dono.',1],
      ['Honda','Civic',2021,109900,41000,'Flex','Preto','Automatico',4,'Revisoes em dia.',1],
      ['Volkswagen','T-Cross',2023,139900,15000,'Flex','Branco','Automatico',4,'Seminovo, garantia ativa.',1],
    ];
    for (const c of carros) {
      await run('INSERT INTO veiculos (marca,modelo,ano,preco,km,combustivel,cor,cambio,portas,descricao,destaque) VALUES (?,?,?,?,?,?,?,?,?,?,?)', c);
    }
    console.log('Carros de exemplo inseridos.');
  }
}

init().catch(console.error);
module.exports = { run, get, all };