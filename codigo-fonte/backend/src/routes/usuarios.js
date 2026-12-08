// RF_B1 / RF02 - Gerenciar contas e permissões da biblioteca (UC07)
const express = require('express');
const bcrypt = require('bcryptjs');
const { query, transacao } = require('../db');
const { ErroHttp, rota, validarSenha, auditar, soDigitos, validarCPF, digitosOpcional } = require('../util');
const { autenticar, somenteGestor } = require('../auth');

const PERMISSOES = ['VER_LINHA_DO_TEMPO', 'DAR_BAIXA', 'REGISTRAR_SAIDA', 'CONSULTAR_ESTOQUE'];
const r = express.Router();
r.use('/usuarios', autenticar, somenteGestor);

function limparPermissoes(lista) {
  if (!Array.isArray(lista)) return [];
  return [...new Set(lista)].filter((p) => PERMISSOES.includes(p));
}

// Dados pessoais com máscara: CPF (obrigatório e válido), matrícula e telefone (opcionais)
async function dadosPessoais(body, idIgnorar = 0) {
  const cpf = soDigitos(body.cpf);
  if (!validarCPF(cpf)) throw new ErroHttp(400, 'CPF inválido.');
  const dup = await query('SELECT 1 FROM usuario WHERE cpf = ? AND id_usuario <> ?', [cpf, idIgnorar]);
  if (dup.length) throw new ErroHttp(409, 'Já existe um usuário com este CPF.');
  const matricula = soDigitos(body.matricula) || null;
  if (matricula && matricula.length > 8) throw new ErroHttp(400, 'Matrícula inválida (até 8 dígitos).');
  const telefone = digitosOpcional(body.telefone, [10, 11], 'Telefone');
  return { cpf, matricula, telefone };
}

// Busca um funcionário da própria biblioteca (nunca de outra - RN01)
async function funcionarioDaBiblioteca(id, gestor) {
  const rows = await query(
    "SELECT * FROM usuario WHERE id_usuario = ? AND id_biblioteca = ? AND perfil = 'FUNCIONARIO'",
    [id, gestor.id_biblioteca]);
  if (!rows.length) throw new ErroHttp(404, 'Funcionário não encontrado nesta biblioteca.');
  return rows[0];
}

// Listar funcionários da biblioteca com suas permissões
r.get('/usuarios', rota(async (req, res) => {
  const users = await query(
    `SELECT id_usuario, nome, login, cpf, matricula, telefone, situacao, troca_senha, criado_em,
            (SELECT COUNT(*) FROM auditoria a WHERE a.id_usuario = usuario.id_usuario) +
            (SELECT COUNT(*) FROM movimentacao_local m WHERE m.id_usuario = usuario.id_usuario) +
            (SELECT COUNT(*) FROM recebimento r WHERE r.id_usuario_baixa = usuario.id_usuario) +
            (SELECT COUNT(*) FROM historico_pedido h WHERE h.id_usuario = usuario.id_usuario) +
            (SELECT COUNT(*) FROM historico_ocorrencia ho WHERE ho.id_usuario = usuario.id_usuario) AS usos
       FROM usuario WHERE id_biblioteca = ? AND perfil = 'FUNCIONARIO' ORDER BY nome`,
    [req.usuario.id_biblioteca]);
  const perms = await query(
    `SELECT p.id_usuario, p.codigo_permissao FROM permissao_usuario p
       JOIN usuario u ON u.id_usuario = p.id_usuario
      WHERE u.id_biblioteca = ?`, [req.usuario.id_biblioteca]);
  for (const u of users) {
    u.troca_senha = !!u.troca_senha;
    // Só pode ser excluída a conta que nunca foi usada (sem acessos nem registros)
    u.pode_excluir = Number(u.usos) === 0;
    delete u.usos;
    u.permissoes = perms.filter((p) => p.id_usuario === u.id_usuario).map((p) => p.codigo_permissao);
  }
  res.json(users);
}));

// Cadastrar funcionário (login, senha inicial e permissões)
r.post('/usuarios', rota(async (req, res) => {
  const { nome, senha_inicial, permissoes } = req.body || {};
  const login = String((req.body || {}).login || '').trim().toLowerCase();
  if (!nome || !String(nome).trim() || !login) throw new ErroHttp(400, 'Informe nome e login.');
  if (!/^[a-z0-9._]{3,60}$/.test(login)) throw new ErroHttp(400, 'O login deve ter de 3 a 60 caracteres: letras minúsculas, números, ponto ou sublinhado.');
  const pessoais = await dadosPessoais(req.body || {});
  validarSenha(senha_inicial);
  const existe = await query('SELECT id_usuario FROM usuario WHERE login = ?', [login]);
  if (existe.length) throw new ErroHttp(409, 'Já existe um usuário com este login.');
  const hash = await bcrypt.hash(senha_inicial, 10);
  const perms = limparPermissoes(permissoes);
  const id = await transacao(async (q) => {
    const r1 = await q(
      `INSERT INTO usuario (id_biblioteca, nome, login, cpf, matricula, telefone, senha_hash, perfil, situacao, troca_senha, criado_por)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'FUNCIONARIO', 'ATIVO', TRUE, ?)`,
      [req.usuario.id_biblioteca, String(nome).trim(), login, pessoais.cpf, pessoais.matricula, pessoais.telefone, hash, req.usuario.id_usuario]);
    for (const p of perms) {
      await q('INSERT INTO permissao_usuario (id_usuario, codigo_permissao, concedida_por) VALUES (?, ?, ?)',
        [r1.insertId, p, req.usuario.id_usuario]);
    }
    await auditar(q, req.usuario, 'usuario', r1.insertId, 'CADASTRO', `Permissões: ${perms.join(', ') || 'nenhuma'}`);
    return r1.insertId;
  });
  res.status(201).json({ id_usuario: id });
}));

// Editar nome e permissões
r.put('/usuarios/:id', rota(async (req, res) => {
  const f = await funcionarioDaBiblioteca(req.params.id, req.usuario);
  const { nome, permissoes } = req.body || {};
  if (!nome || !String(nome).trim()) throw new ErroHttp(400, 'Informe o nome.');
  const pessoais = await dadosPessoais(req.body || {}, f.id_usuario);
  const perms = limparPermissoes(permissoes);
  await transacao(async (q) => {
    await q('UPDATE usuario SET nome = ?, cpf = ?, matricula = ?, telefone = ? WHERE id_usuario = ?',
      [String(nome).trim(), pessoais.cpf, pessoais.matricula, pessoais.telefone, f.id_usuario]);
    await q('DELETE FROM permissao_usuario WHERE id_usuario = ?', [f.id_usuario]);
    for (const p of perms) {
      await q('INSERT INTO permissao_usuario (id_usuario, codigo_permissao, concedida_por) VALUES (?, ?, ?)',
        [f.id_usuario, p, req.usuario.id_usuario]);
    }
    await auditar(q, req.usuario, 'usuario', f.id_usuario, 'EDICAO', `Permissões: ${perms.join(', ') || 'nenhuma'}`);
  });
  res.json({ ok: true });
}));

// Bloquear, desbloquear, desativar ou reativar (conta com histórico não é excluída)
r.patch('/usuarios/:id/situacao', rota(async (req, res) => {
  const f = await funcionarioDaBiblioteca(req.params.id, req.usuario);
  const mapa = { bloquear: 'BLOQUEADO', desbloquear: 'ATIVO', desativar: 'INATIVO', reativar: 'ATIVO' };
  const nova = mapa[(req.body || {}).acao];
  if (!nova) throw new ErroHttp(400, 'Ação inválida.');
  await query('UPDATE usuario SET situacao = ?, tentativas_falhas = 0, bloqueado_ate = NULL WHERE id_usuario = ?', [nova, f.id_usuario]);
  await auditar(query, req.usuario, 'usuario', f.id_usuario, String(req.body.acao).toUpperCase());
  res.json({ ok: true, situacao: nova });
}));

// Excluir funcionário: só se a conta nunca foi usada (sem acessos nem registros);
// conta com histórico é apenas desativada, para preservar a auditoria (RN15)
r.delete('/usuarios/:id', rota(async (req, res) => {
  const f = await funcionarioDaBiblioteca(req.params.id, req.usuario);
  const uso = await query(
    `SELECT (SELECT COUNT(*) FROM auditoria WHERE id_usuario = ?) +
            (SELECT COUNT(*) FROM movimentacao_local WHERE id_usuario = ?) +
            (SELECT COUNT(*) FROM recebimento WHERE id_usuario_baixa = ?) +
            (SELECT COUNT(*) FROM historico_pedido WHERE id_usuario = ?) +
            (SELECT COUNT(*) FROM historico_ocorrencia WHERE id_usuario = ?) AS n`,
    [f.id_usuario, f.id_usuario, f.id_usuario, f.id_usuario, f.id_usuario]);
  if (Number(uso[0].n) > 0) throw new ErroHttp(409, 'Este funcionário já usou o sistema (acessos ou registros) e não pode ser excluído. Use "Desativar" para preservar o histórico.');
  await transacao(async (q) => {
    await q('DELETE FROM permissao_usuario WHERE id_usuario = ?', [f.id_usuario]);
    await q('DELETE FROM usuario WHERE id_usuario = ?', [f.id_usuario]);
    await auditar(q, req.usuario, 'usuario', f.id_usuario, 'EXCLUSAO', `${f.nome} (${f.login})`);
  });
  res.json({ ok: true });
}));

// Redefinir senha (o funcionário troca no próximo acesso)
r.post('/usuarios/:id/redefinir-senha', rota(async (req, res) => {
  const f = await funcionarioDaBiblioteca(req.params.id, req.usuario);
  const { nova_senha } = req.body || {};
  validarSenha(nova_senha);
  const hash = await bcrypt.hash(nova_senha, 10);
  await query('UPDATE usuario SET senha_hash = ?, troca_senha = TRUE, tentativas_falhas = 0, bloqueado_ate = NULL WHERE id_usuario = ?', [hash, f.id_usuario]);
  await auditar(query, req.usuario, 'usuario', f.id_usuario, 'REDEFINIR_SENHA');
  res.json({ ok: true });
}));

module.exports = r;
