// SGA-BAL - servidor da API (Node.js + Express)
require('dotenv').config();
const path = require('path');
const fs = require('fs');
const express = require('express');
const { pool } = require('./db');

const app = express();
app.use(express.json());

app.use('/api', require('./routes/auth'));
app.use('/api', require('./routes/usuarios'));
app.use('/api', require('./routes/produtos'));
app.use('/api', require('./routes/bibliotecas'));
app.use('/api', require('./routes/home'));
app.use('/api', require('./routes/pedidos'));
app.use('/api', require('./routes/canal'));
app.use('/api', require('./routes/ocorrencias'));
app.use('/api', require('./routes/estoque'));

app.use('/api', (req, res) => res.status(404).json({ erro: 'Rota não encontrada.' }));

// Se o frontend já foi compilado (npm run build), o próprio servidor entrega as telas
const dist = path.join(__dirname, '..', '..', 'frontend', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

// Tratador central de erros
app.use((err, req, res, next) => {
  if (err.status) return res.status(err.status).json({ erro: err.message });
  if (err.sqlMessage) {
    console.error('Erro MySQL:', err.sqlMessage);
    return res.status(400).json({ erro: err.sqlMessage });
  }
  console.error(err);
  res.status(500).json({ erro: 'Erro interno do servidor.' });
});

const PORT = Number(process.env.PORT || 3001);
const { atualizarAtrasados } = require('./pedidoUtil');
pool.getConnection()
  .then((c) => { c.release(); app.listen(PORT, () => console.log(`SGA-BAL API rodando em http://localhost:${PORT}`));
    // RF19: confere a cada minuto os pedidos com prazo de resposta vencido
    setInterval(() => atualizarAtrasados().catch((e) => console.error('Prazo de resposta:', e.message)), 60000);
  })
  .catch((e) => {
    console.error('Não foi possível conectar ao MySQL. Confira o arquivo .env e se o MySQL está ligado.');
    console.error(e.message);
    process.exit(1);
  });
