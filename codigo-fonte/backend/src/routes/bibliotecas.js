// RF_B3 - Utilizar cadastro de bibliotecas (mantido pelo sistema da Prefeitura; somente consulta no módulo)
const express = require('express');
const { query } = require('../db');
const { ErroHttp, rota } = require('../util');
const { autenticar } = require('../auth');

const r = express.Router();

r.get('/bibliotecas/minha', autenticar, rota(async (req, res) => {
  if (!req.usuario.id_biblioteca) throw new ErroHttp(404, 'Usuário do Estoque Central não possui biblioteca vinculada.');
  const rows = await query('SELECT id_biblioteca, nome, endereco, situacao FROM biblioteca WHERE id_biblioteca = ?', [req.usuario.id_biblioteca]);
  const contagem = await query(
    `SELECT (SELECT COUNT(*) FROM usuario WHERE id_biblioteca = ? AND situacao = 'ATIVO') AS usuarios_ativos,
            (SELECT COUNT(*) FROM produto_local WHERE id_biblioteca = ? AND situacao = 'ATIVO') AS produtos_ativos`,
    [req.usuario.id_biblioteca, req.usuario.id_biblioteca]);
  res.json({ ...rows[0], usuarios_ativos: Number(contagem[0].usuarios_ativos), produtos_ativos: Number(contagem[0].produtos_ativos) });
}));

module.exports = r;
