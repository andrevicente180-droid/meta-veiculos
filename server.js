const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { run, get, all } = require('./database');

const app = express();
const PORT = 3000;
const WHATSAPP = '5527999538087';

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'static')));
app.use(session({
  secret: 'autoprime-secret-2026',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 24 * 60 * 60 * 1000 }
}));

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(__dirname, 'static', 'uploads');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    cb(null, Date.now() + '-' + file.originalname.replace(/\s/g, '_'));
  }
});
const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024 } });

function authRequired(req, res, next) {
  if (req.session && req.session.adminId) return next();
  res.redirect('/admin/login');
}

// PUBLIC
app.get('/', async (req, res) => {
  const { busca, marca, combustivel, ordem } = req.query;
  let sql = 'SELECT * FROM veiculos WHERE vendido = 0';
  const params = [];
  if (busca) { sql += ' AND (marca LIKE ? OR modelo LIKE ?)'; params.push(`%${busca}%`, `%${busca}%`); }
  if (marca) { sql += ' AND marca = ?'; params.push(marca); }
  if (combustivel) { sql += ' AND combustivel = ?'; params.push(combustivel); }
  if (ordem === 'menor') sql += ' ORDER BY preco ASC';
  else if (ordem === 'maior') sql += ' ORDER BY preco DESC';
  else if (ordem === 'km') sql += ' ORDER BY km ASC';
  else sql += ' ORDER BY destaque DESC, criado_em DESC';
  const veiculos = await all(sql, params);
  const marcas = await all('SELECT DISTINCT marca FROM veiculos WHERE vendido = 0 ORDER BY marca');
  res.render('index', { veiculos, marcas, query: req.query, whatsapp: WHATSAPP });
});

app.get('/veiculo/:id', async (req, res) => {
  const veiculo = await get('SELECT * FROM veiculos WHERE id = ?', [req.params.id]);
  if (!veiculo) return res.redirect('/');
  veiculo.fotos = JSON.parse(veiculo.fotos || '[]');
  const relacionados = await all('SELECT * FROM veiculos WHERE marca = ? AND id != ? AND vendido = 0 LIMIT 3', [veiculo.marca, veiculo.id]);
  res.render('veiculo', { veiculo, relacionados, whatsapp: WHATSAPP });
});

// ADMIN
app.get('/admin/login', (req, res) => res.render('admin/login', { erro: null }));

app.post('/admin/login', async (req, res) => {
  const { usuario, senha } = req.body;
  const admin = await get('SELECT * FROM admin WHERE usuario = ?', [usuario]);
  if (admin && await bcrypt.compare(senha, admin.senha)) {
    req.session.adminId = admin.id;
    return res.redirect('/admin');
  }
  res.render('admin/login', { erro: 'Usuário ou senha incorretos.' });
});

app.get('/admin/logout', (req, res) => { req.session.destroy(); res.redirect('/admin/login'); });

app.get('/admin', authRequired, async (req, res) => {
  const total = await get('SELECT COUNT(*) as c FROM veiculos WHERE vendido = 0');
  const vendidos = await get('SELECT COUNT(*) as c FROM veiculos WHERE vendido = 1');
  const destaques = await get('SELECT COUNT(*) as c FROM veiculos WHERE destaque = 1 AND vendido = 0');
  const veiculos = await all('SELECT * FROM veiculos ORDER BY criado_em DESC');
  res.render('admin/dashboard', { veiculos, stats: { total: total.c, vendidos: vendidos.c, destaques: destaques.c }, msg: req.query.msg || null });
});

app.get('/admin/novo', authRequired, (req, res) => res.render('admin/form', { veiculo: null, erro: null }));

app.post('/admin/novo', authRequired, upload.array('fotos', 10), async (req, res) => {
  const { marca, modelo, ano, preco, km, combustivel, cor, cambio, portas, descricao, destaque } = req.body;
  const fotos = req.files ? req.files.map(f => '/uploads/' + f.filename) : [];
  await run('INSERT INTO veiculos (marca,modelo,ano,preco,km,combustivel,cor,cambio,portas,descricao,fotos,destaque) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
    [marca, modelo, parseInt(ano), parseFloat(String(preco).replace(',','.')), parseInt(km), combustivel, cor, cambio, parseInt(portas), descricao, JSON.stringify(fotos), destaque ? 1 : 0]);
  res.redirect('/admin?msg=Veículo cadastrado com sucesso!');
});

app.get('/admin/editar/:id', authRequired, async (req, res) => {
  const veiculo = await get('SELECT * FROM veiculos WHERE id = ?', [req.params.id]);
  if (!veiculo) return res.redirect('/admin');
  veiculo.fotos = JSON.parse(veiculo.fotos || '[]');
  res.render('admin/form', { veiculo, erro: null });
});

app.post('/admin/editar/:id', authRequired, upload.array('fotos', 10), async (req, res) => {
  const { marca, modelo, ano, preco, km, combustivel, cor, cambio, portas, descricao, destaque, vendido, fotos_existentes } = req.body;
  const novasFotos = req.files ? req.files.map(f => '/uploads/' + f.filename) : [];
  const fotosAnteriores = fotos_existentes ? (Array.isArray(fotos_existentes) ? fotos_existentes : [fotos_existentes]) : [];
  const todasFotos = [...fotosAnteriores, ...novasFotos];
  await run('UPDATE veiculos SET marca=?,modelo=?,ano=?,preco=?,km=?,combustivel=?,cor=?,cambio=?,portas=?,descricao=?,fotos=?,destaque=?,vendido=? WHERE id=?',
    [marca, modelo, parseInt(ano), parseFloat(String(preco).replace(',','.')), parseInt(km), combustivel, cor, cambio, parseInt(portas), descricao, JSON.stringify(todasFotos), destaque ? 1 : 0, vendido ? 1 : 0, req.params.id]);
  res.redirect('/admin?msg=Veículo atualizado com sucesso!');
});

app.post('/admin/excluir/:id', authRequired, async (req, res) => {
  await run('DELETE FROM veiculos WHERE id = ?', [req.params.id]);
  res.redirect('/admin?msg=Veículo excluído.');
});

app.get('/admin/senha', authRequired, (req, res) => res.render('admin/senha', { msg: null, erro: null }));

app.post('/admin/senha', authRequired, async (req, res) => {
  const { senha_atual, nova_senha, confirmar } = req.body;
  const admin = await get('SELECT * FROM admin WHERE id = ?', [req.session.adminId]);
  if (!await bcrypt.compare(senha_atual, admin.senha)) return res.render('admin/senha', { erro: 'Senha atual incorreta.', msg: null });
  if (nova_senha !== confirmar) return res.render('admin/senha', { erro: 'As senhas não coincidem.', msg: null });
  const hash = await bcrypt.hash(nova_senha, 10);
  await run('UPDATE admin SET senha = ? WHERE id = ?', [hash, req.session.adminId]);
  res.render('admin/senha', { msg: 'Senha alterada com sucesso!', erro: null });
});

app.listen(PORT, () => {
  console.log(`\n🚗 AutoPrime rodando em http://localhost:${PORT}`);
  console.log(`   Admin: http://localhost:${PORT}/admin`);
  console.log(`   Login: admin / autoprime123\n`);
});