// RF01 - Acessar o módulo e autenticar (UC06)
const express = require('express');
const bcrypt = require('bcryptjs');
const { query } = require('../db');
const { ErroHttp, rota, validarSenha, auditar, parametro } = require('../util');
const { gerarToken, carregarUsuario, autenticar } = require('../auth');

const r = express.Router();

// Lista de bibliotecas ativas para a tela de acesso (cadastro vindo da Prefeitura - RF_B3)
r.get('/bibliotecas-ativas', rota(async (req, res) => {
  const rows = await query("SELECT id_biblioteca, nome FROM biblioteca WHERE situacao = 'ATIVA' ORDER BY nome");
  res.json(rows);
}));

r.post('/auth/login', rota(async (req, res) => {
  const { id_biblioteca, login, senha } = req.body || {};
  if (!login || !senha || id_biblioteca === undefined || id_biblioteca === '') {
    throw new ErroHttp(400, 'Selecione a biblioteca e informe login e senha.');
  }
  const rows = await query('SELECT * FROM usuario WHERE login = ?', [String(login).trim()]);
  const falha = new ErroHttp(401, 'Login ou senha inválidos.');
  if (!rows.length) throw falha;
  const u = rows[0];

  if (u.situacao !== 'ATIVO') throw new ErroHttp(403, 'Conta bloqueada ou inativa. Procure o Gestor Local.');
  if (u.bloqueado_ate && new Date(u.bloqueado_ate.replace(' ', 'T')) > new Date()) {
    throw new ErroHttp(423, 'Conta bloqueada temporariamente por tentativas inválidas. Tente mais tarde.');
  }

  const ok = await bcrypt.compare(String(senha), u.senha_hash);
  if (!ok) {
    const max = Number(await parametro('max_tentativas_login', 5));
    const minutos = Number(await parametro('bloqueio_login_minutos', 15));
    const tentativas = u.tentativas_falhas + 1;
    if (tentativas >= max) {
      const ate = new Date(Date.now() + minutos * 60000);
      await query('UPDATE usuario SET tentativas_falhas = 0, bloqueado_ate = ? WHERE id_usuario = ?', [ate, u.id_usuario]);
      throw new ErroHttp(423, `Conta bloqueada por ${minutos} minutos após ${max} tentativas inválidas.`);
    }
    await query('UPDATE usuario SET tentativas_falhas = ? WHERE id_usuario = ?', [tentativas, u.id_usuario]);
    throw falha;
  }

  // Vínculo com a unidade (RN01): Estoque Central não tem biblioteca
  const escolhaEC = id_biblioteca === 'EC';
  if (u.perfil === 'ESTOQUE_CENTRAL' ? !escolhaEC : Number(id_biblioteca) !== u.id_biblioteca) {
    throw new ErroHttp(403, 'Este usuário não está vinculado à unidade selecionada.');
  }

  await query('UPDATE usuario SET tentativas_falhas = 0, bloqueado_ate = NULL WHERE id_usuario = ?', [u.id_usuario]);
  await auditar(query, u, 'usuario', u.id_usuario, 'LOGIN');
  const usuario = await carregarUsuario(u.id_usuario);
  res.json({ token: gerarToken(u), usuario });
}));

r.get('/auth/me', autenticar, rota(async (req, res) => res.json(req.usuario)));

// Troca de senha (obrigatória no primeiro acesso)
r.post('/auth/trocar-senha', autenticar, rota(async (req, res) => {
  const { senha_atual, nova_senha } = req.body || {};
  const rows = await query('SELECT senha_hash FROM usuario WHERE id_usuario = ?', [req.usuario.id_usuario]);
  if (!(await bcrypt.compare(String(senha_atual || ''), rows[0].senha_hash))) throw new ErroHttp(400, 'Senha atual incorreta.');
  validarSenha(nova_senha);
  if (nova_senha === senha_atual) throw new ErroHttp(400, 'A nova senha deve ser diferente da atual.');
  const hash = await bcrypt.hash(nova_senha, 10);
  await query('UPDATE usuario SET senha_hash = ?, troca_senha = FALSE WHERE id_usuario = ?', [hash, req.usuario.id_usuario]);
  await auditar(query, req.usuario, 'usuario', req.usuario.id_usuario, 'TROCA_SENHA');
  res.json(await carregarUsuario(req.usuario.id_usuario));
}));

module.exports = r;
