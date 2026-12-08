const { query } = require('./db');

// Erro com código HTTP, tratado pelo servidor
class ErroHttp extends Error {
  constructor(status, mensagem) { super(mensagem); this.status = status; }
}

// Envolve rotas assíncronas para encaminhar erros ao tratador central
const rota = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Regras mínimas de senha (RNF02): 8 caracteres, com letra e número
function validarSenha(senha) {
  if (typeof senha !== 'string' || senha.length < 8 || !/[A-Za-z]/.test(senha) || !/[0-9]/.test(senha)) {
    throw new ErroHttp(400, 'A senha deve ter pelo menos 8 caracteres, com letras e números.');
  }
}

// Registro de auditoria (RN15) - nunca alterado nem excluído
async function auditar(q, usuario, entidade, registro, acao, justificativa = null, idBiblioteca) {
  await q(
    'INSERT INTO auditoria (id_usuario, id_biblioteca, entidade, registro, acao, justificativa) VALUES (?, ?, ?, ?, ?, ?)',
    [usuario ? usuario.id_usuario : null, idBiblioteca !== undefined ? idBiblioteca : (usuario ? usuario.id_biblioteca : null), entidade, String(registro), acao,
      justificativa === null || justificativa === undefined ? null : String(justificativa).slice(0, 255)]
  );
}

// Lê um parâmetro da tabela parametro
async function parametro(chave, padrao) {
  const rows = await query('SELECT valor FROM parametro WHERE chave = ?', [chave]);
  return rows.length ? rows[0].valor : padrao;
}

// Máscaras e validações de campos (dados guardados só com dígitos)
const soDigitos = (v) => String(v || '').replace(/\D/g, '');
function validarCPF(v) {
  const c = soDigitos(v);
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  const dv = (n) => { let s = 0; for (let i = 0; i < n; i++) s += Number(c[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === Number(c[9]) && dv(10) === Number(c[10]);
}
// Campo opcional com máscara: devolve só os dígitos ou null; lança erro se o tamanho não confere
function digitosOpcional(v, tamanhos, rotulo) {
  const d = soDigitos(v);
  if (!d) return null;
  if (!tamanhos.includes(d.length)) throw new ErroHttp(400, `${rotulo} inválido.`);
  return d;
}
function emailOpcional(v) {
  const e = String(v || '').trim().toLowerCase();
  if (!e) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 120) throw new ErroHttp(400, 'E-mail inválido.');
  return e;
}

module.exports = { soDigitos, validarCPF, digitosOpcional, emailOpcional, ErroHttp, rota, validarSenha, auditar, parametro };
