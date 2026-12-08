// RF_F4 Gestão do estoque local: saídas e ajustes (RF17), movimentações (RF_S4),
// relatórios de consumo e movimentação (RF_S6) e histórico/auditoria (RF18)
const express = require('express');
const { query, transacao } = require('../db');
const { ErroHttp, rota, auditar } = require('../util');
const { autenticar, somenteGestor, pode } = require('../auth');

const r = express.Router();
const SALDO_INICIAL = 'Saldo inicial da implantação';
r.use('/movimentacoes', autenticar);
r.use('/relatorios', autenticar);
r.use('/auditoria', autenticar);

async function produtoAtivo(id, usuario) {
  const rows = await query("SELECT * FROM produto_local WHERE id_produto_local = ? AND id_biblioteca = ?", [id, usuario.id_biblioteca]);
  if (!rows.length) throw new ErroHttp(404, 'Produto não encontrado nesta biblioteca.');
  if (rows[0].situacao !== 'ATIVO') throw new ErroHttp(409, 'Produto inativo não pode ser movimentado.');
  return { ...rows[0], saldo_atual: Number(rows[0].saldo_atual) };
}

function periodo(req, where, params, campo) {
  if (req.query.inicio) { where.push(`${campo} >= ?`); params.push(`${req.query.inicio} 00:00:00`); }
  if (req.query.fim) { where.push(`${campo} <= ?`); params.push(`${req.query.fim} 23:59:59`); }
}

// Histórico de movimentações (RF_S4)
r.get('/movimentacoes', rota(async (req, res) => {
  const u = req.usuario;
  if (!pode(u, 'CONSULTAR_ESTOQUE') && !pode(u, 'REGISTRAR_SAIDA')) throw new ErroHttp(403, 'Sem permissão para consultar o estoque.');
  const where = ['m.id_biblioteca = ?'];
  const params = [u.id_biblioteca];
  if (req.query.produto) { where.push('m.id_produto_local = ?'); params.push(req.query.produto); }
  if (req.query.tipo) { where.push('m.tipo = ?'); params.push(req.query.tipo); }
  periodo(req, where, params, 'm.data_hora');
  const rows = await query(
    `SELECT m.id_movimentacao, m.tipo, m.quantidade, m.data_hora, m.destino, m.justificativa,
            p.descricao AS produto, p.categoria, p.unidade_medida, us.nome AS usuario_nome
       FROM movimentacao_local m JOIN produto_local p ON p.id_produto_local = m.id_produto_local
       JOIN usuario us ON us.id_usuario = m.id_usuario
      WHERE ${where.join(' AND ')} ORDER BY m.data_hora DESC, m.id_movimentacao DESC LIMIT 300`, params);
  res.json(rows.map((x) => ({ ...x, quantidade: Number(x.quantidade) })));
}));

// RF17 - Registrar saída (funcionário com permissão ou Gestor)
r.post('/movimentacoes/saida', rota(async (req, res) => {
  const u = req.usuario;
  if (!pode(u, 'REGISTRAR_SAIDA')) throw new ErroHttp(403, 'Sem permissão para registrar saídas.');
  const { id_produto_local, quantidade, destino, justificativa } = req.body || {};
  const p = await produtoAtivo(id_produto_local, u);
  const q1 = Number(quantidade);
  if (!Number.isFinite(q1) || q1 <= 0) throw new ErroHttp(400, 'Informe uma quantidade maior que zero.');
  if (q1 > p.saldo_atual) throw new ErroHttp(409, `Saída maior que o saldo disponível (${p.saldo_atual}) (RN14).`);
  const dest = String(destino || '').trim();
  if (!dest) throw new ErroHttp(400, 'Informe o destino ou setor da retirada.');
  if (dest.length > 150 || String(justificativa || '').trim().length > 255) throw new ErroHttp(400, 'Destino até 150 e observação até 255 caracteres.');
  await transacao(async (q) => {
    const r1 = await q(
      `INSERT INTO movimentacao_local (id_biblioteca, id_produto_local, tipo, quantidade, id_usuario, destino, justificativa)
       VALUES (?, ?, 'SAIDA', ?, ?, ?, ?)`, [u.id_biblioteca, p.id_produto_local, q1, u.id_usuario, dest, String(justificativa || '').trim() || null]);
    await auditar(q, u, 'movimentacao_local', r1.insertId, 'SAIDA', `${p.descricao}: ${q1} – ${dest}`);
  });
  res.status(201).json({ ok: true });
}));

// RF17 - Ajuste de saldo: somente o Gestor, com justificativa
r.post('/movimentacoes/ajuste', somenteGestor, rota(async (req, res) => {
  const u = req.usuario;
  const { id_produto_local, quantidade, justificativa } = req.body || {};
  const p = await produtoAtivo(id_produto_local, u);
  const q1 = Number(quantidade);
  if (!Number.isFinite(q1) || q1 === 0) throw new ErroHttp(400, 'Informe a quantidade do ajuste (positiva para somar, negativa para subtrair).');
  if (p.saldo_atual + q1 < 0) throw new ErroHttp(409, 'O ajuste deixaria o saldo negativo.');
  const just = String(justificativa || '').trim();
  if (!just) throw new ErroHttp(400, 'A justificativa do ajuste é obrigatória.');
  if (just.length > 255) throw new ErroHttp(400, 'A justificativa deve ter até 255 caracteres.');
  await transacao(async (q) => {
    const r1 = await q(
      `INSERT INTO movimentacao_local (id_biblioteca, id_produto_local, tipo, quantidade, id_usuario, justificativa)
       VALUES (?, ?, 'AJUSTE', ?, ?, ?)`, [u.id_biblioteca, p.id_produto_local, q1, u.id_usuario, just]);
    await auditar(q, u, 'movimentacao_local', r1.insertId, 'AJUSTE', `${p.descricao}: ${q1 > 0 ? '+' : ''}${q1} – ${just}`);
  });
  res.status(201).json({ ok: true });
}));

// RF_S6 - Relatório de consumo e movimentação por período, produto e categoria
r.get('/relatorios/movimentacao', somenteGestor, rota(async (req, res) => {
  const u = req.usuario;
  const cond = ['m.id_produto_local = p.id_produto_local'];
  const pMov = [];
  periodo(req, cond, pMov, 'm.data_hora');
  // O saldo inicial da implantação é lançado como AJUSTE com justificativa própria; no relatório aparece separado
  const SI = `m.justificativa = '${SALDO_INICIAL}'`;
  const soma = (tipo, extra = '') => `(SELECT COALESCE(SUM(m.quantidade),0) FROM movimentacao_local m WHERE ${cond.join(' AND ')} AND m.tipo = '${tipo}'${extra})`;
  const where = ['p.id_biblioteca = ?'];
  const params = [...pMov, ...pMov, ...pMov, ...pMov, u.id_biblioteca];
  if (req.query.categoria) { where.push('p.categoria = ?'); params.push(req.query.categoria); }
  const rows = await query(
    `SELECT p.id_produto_local, p.descricao, p.categoria, p.unidade_medida, p.saldo_atual, p.situacao,
            ${soma('AJUSTE', ` AND ${SI}`)} AS saldo_inicial, ${soma('ENTRADA')} AS entradas, ${soma('SAIDA')} AS saidas,
            ${soma('AJUSTE', ` AND (m.justificativa IS NULL OR NOT ${SI})`)} AS ajustes
       FROM produto_local p WHERE ${where.join(' AND ')} ORDER BY p.categoria, p.descricao`, params);
  const itens = rows.map((x) => ({ ...x, saldo_atual: Number(x.saldo_atual), saldo_inicial: Number(x.saldo_inicial), entradas: Number(x.entradas), saidas: Number(x.saidas), ajustes: Number(x.ajustes) }));
  const total = (k) => itens.reduce((s, x) => s + x[k], 0);
  res.json({ itens, totais: { saldo_inicial: total('saldo_inicial'), entradas: total('entradas'), saidas: total('saidas'), ajustes: total('ajustes') } });
}));

// RF18 - Histórico e auditoria da biblioteca
r.get('/auditoria', somenteGestor, rota(async (req, res) => {
  const where = ['a.id_biblioteca = ?'];
  const params = [req.usuario.id_biblioteca];
  if (req.query.entidade) { where.push('a.entidade = ?'); params.push(req.query.entidade); }
  periodo(req, where, params, 'a.data_hora');
  const rows = await query(
    `SELECT a.id_auditoria, a.entidade, a.registro, a.acao, a.justificativa, a.data_hora, u.nome AS usuario_nome, u.perfil
       FROM auditoria a LEFT JOIN usuario u ON u.id_usuario = a.id_usuario
      WHERE ${where.join(' AND ')} ORDER BY a.id_auditoria DESC LIMIT 300`, params);
  res.json(rows);
}));

module.exports = r;
