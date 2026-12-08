// Autenticação por token (JWT) e controle de acesso por perfil e permissão (RNF03)
const jwt = require('jsonwebtoken');
const { query } = require('./db');
const { ErroHttp } = require('./util');

const SEGREDO = () => process.env.JWT_SECRET || 'segredo-de-desenvolvimento';

function gerarToken(usuario) {
  return jwt.sign({ id: usuario.id_usuario }, SEGREDO(), { expiresIn: '2h' });
}

// Carrega o usuário com as permissões e o nome da biblioteca
async function carregarUsuario(id) {
  const rows = await query(
    `SELECT u.id_usuario, u.id_biblioteca, u.nome, u.login, u.perfil, u.situacao, u.troca_senha,
            b.nome AS biblioteca_nome
       FROM usuario u LEFT JOIN biblioteca b ON b.id_biblioteca = u.id_biblioteca
      WHERE u.id_usuario = ?`, [id]);
  if (!rows.length) return null;
  const u = rows[0];
  const perms = await query('SELECT codigo_permissao FROM permissao_usuario WHERE id_usuario = ?', [id]);
  u.permissoes = perms.map((p) => p.codigo_permissao);
  u.troca_senha = !!u.troca_senha;
  return u;
}

// Middleware: exige token válido e conta ativa
async function autenticar(req, res, next) {
  try {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) throw new ErroHttp(401, 'Sessão não encontrada. Faça login.');
    let dados;
    try { dados = jwt.verify(token, SEGREDO()); } catch { throw new ErroHttp(401, 'Sessão expirada. Faça login novamente.'); }
    const u = await carregarUsuario(dados.id);
    if (!u || u.situacao !== 'ATIVO') throw new ErroHttp(401, 'Conta inativa ou bloqueada.');
    req.usuario = u;
    next();
  } catch (e) { next(e); }
}

// Middleware: só o Gestor Local
function somenteGestor(req, res, next) {
  if (req.usuario.perfil !== 'GESTOR_LOCAL') return next(new ErroHttp(403, 'Apenas o Gestor Local pode realizar esta operação.'));
  next();
}

// Verifica se o usuário pode executar uma ação (Gestor pode tudo na sua biblioteca)
function pode(usuario, permissao) {
  if (usuario.perfil === 'GESTOR_LOCAL') return true;
  return usuario.perfil === 'FUNCIONARIO' && usuario.permissoes.includes(permissao);
}

module.exports = { gerarToken, carregarUsuario, autenticar, somenteGestor, pode };
