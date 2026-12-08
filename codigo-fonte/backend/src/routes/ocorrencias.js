// Ocorrências pelo canal (RF14, RF15, RF16, RN13, RF_S5)
const express = require('express');
const { query, transacao } = require('../db');
const { ErroHttp, rota, auditar } = require('../util');
const { autenticar, somenteGestor } = require('../auth');
const P = require('../pedidoUtil');

const r = express.Router();
r.use('/ocorrencias', autenticar, (req, res, next) => {
  if (!['GESTOR_LOCAL', 'ESTOQUE_CENTRAL'].includes(req.usuario.perfil)) return next(new ErroHttp(403, 'Apenas o Gestor Local e o Estoque Central tratam ocorrências.'));
  next();
});

async function ocorrenciaPermitida(id, usuario) {
  const rows = await query(
    `SELECT o.*, b.nome AS biblioteca_nome, u.nome AS gestor_nome
       FROM ocorrencia o JOIN biblioteca b ON b.id_biblioteca = o.id_biblioteca JOIN usuario u ON u.id_usuario = o.id_gestor
      WHERE o.id_ocorrencia = ?`, [id]);
  if (!rows.length) throw new ErroHttp(404, 'Ocorrência não encontrada.');
  const o = rows[0];
  if (usuario.perfil === 'GESTOR_LOCAL' && o.id_biblioteca !== usuario.id_biblioteca) throw new ErroHttp(404, 'Ocorrência não encontrada.');
  o.historico = await query(
    `SELECT h.tipo_evento, h.conteudo, h.data_hora, h.perfil, u.nome AS usuario_nome
       FROM historico_ocorrencia h JOIN usuario u ON u.id_usuario = h.id_usuario
      WHERE h.id_ocorrencia = ? ORDER BY h.data_hora, h.id_historico_ocorrencia`, [id]);
  const rec = await query('SELECT tipo_problema, relato_problema FROM recebimento WHERE id_pedido = ?', [o.id_pedido]);
  o.relato = rec.length ? rec[0] : null;
  o.trancado = !!Number((await query('SELECT trancado FROM pedido WHERE id_pedido = ?', [o.id_pedido]))[0].trancado);
  o.reposicoes = await query("SELECT p.id_pedido, p.protocolo, p.situacao FROM historico_pedido h JOIN pedido p ON p.id_pedido = h.id_pedido WHERE h.observacao LIKE ?", [`Pedido de reposição referente à ocorrência ${o.numero} %`]);
  return o;
}

r.get('/ocorrencias', rota(async (req, res) => {
  const u = req.usuario;
  const where = [];
  const params = [];
  if (u.perfil === 'GESTOR_LOCAL') { where.push('o.id_biblioteca = ?'); params.push(u.id_biblioteca); }
  if (req.query.situacao) { where.push('o.situacao = ?'); params.push(req.query.situacao); }
  const rows = await query(
    `SELECT o.id_ocorrencia, o.numero, o.codigo_pedido, o.id_pedido, o.situacao, o.data_abertura, o.data_encerramento, b.nome AS biblioteca_nome
       FROM ocorrencia o JOIN biblioteca b ON b.id_biblioteca = o.id_biblioteca
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY o.id_ocorrencia DESC`, params);
  res.json(rows);
}));

r.get('/ocorrencias/:id', rota(async (req, res) => res.json(await ocorrenciaPermitida(req.params.id, req.usuario))));

// RF14 - Abrir ocorrência informando o código do pedido
r.post('/ocorrencias', somenteGestor, rota(async (req, res) => {
  const u = req.usuario;
  const { id_pedido, descricao } = req.body || {};
  const texto = String(descricao || '').trim();
  if (!texto) throw new ErroHttp(400, 'Descreva o problema da ocorrência.');
  const p = await P.carregarPedido(id_pedido);
  if (p.id_biblioteca !== u.id_biblioteca) throw new ErroHttp(404, 'Pedido não encontrado nesta biblioteca.');
  if (p.trancado) throw new ErroHttp(423, '🔒 Pedido encerrado e reservado para auditoria da Prefeitura.');
  if (p.situacao !== 'RECEBIMENTO_CONFIRMADO' || !p.codigo_pedido) throw new ErroHttp(409, 'A ocorrência só pode ser aberta para um pedido com recebimento confirmado (RN13).');
  const id = await transacao(async (q) => {
    const r1 = await q(
      `INSERT INTO ocorrencia (numero, id_pedido, codigo_pedido, id_biblioteca, situacao, id_gestor, data_abertura)
       VALUES (?, ?, ?, ?, 'ABERTA', ?, ?)`,
      [`TMP-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`, p.id_pedido, p.codigo_pedido, u.id_biblioteca, u.id_usuario, new Date()]);
    const numero = `OC-${new Date().getFullYear()}-${P.pad(r1.insertId, 5)}`;
    await q('UPDATE ocorrencia SET numero = ? WHERE id_ocorrencia = ?', [numero, r1.insertId]);
    await q("INSERT INTO historico_ocorrencia (id_ocorrencia, id_usuario, perfil, tipo_evento, conteudo) VALUES (?, ?, 'GESTOR_LOCAL', 'ABERTURA', ?)", [r1.insertId, u.id_usuario, texto]);
    await P.anotar(q, u, p.id_pedido, p.situacao, `Ocorrência ${numero} aberta e encaminhada ao Estoque Central`);
    await auditar(q, u, 'ocorrencia', r1.insertId, 'ABERTURA', `${numero} – pedido ${p.codigo_pedido}`);
    return r1.insertId;
  });
  res.status(201).json(await ocorrenciaPermitida(id, u));
}));

// RF15 - Estoque Central responde
r.post('/ocorrencias/:id/responder', rota(async (req, res) => {
  const u = req.usuario;
  if (u.perfil !== 'ESTOQUE_CENTRAL') throw new ErroHttp(403, 'Apenas o Estoque Central responde ocorrências.');
  const o = await ocorrenciaPermitida(req.params.id, u);
  if (o.situacao === 'ENCERRADA') throw new ErroHttp(409, 'Ocorrência já encerrada.');
  const texto = String((req.body || {}).resposta || '').trim();
  if (!texto) throw new ErroHttp(400, 'Escreva a resposta ou providência.');
  await transacao(async (q) => {
    await q("INSERT INTO historico_ocorrencia (id_ocorrencia, id_usuario, perfil, tipo_evento, conteudo) VALUES (?, ?, 'ESTOQUE_CENTRAL', 'RESPOSTA', ?)", [o.id_ocorrencia, u.id_usuario, texto]);
    await q("UPDATE ocorrencia SET situacao = 'RESPONDIDA' WHERE id_ocorrencia = ?", [o.id_ocorrencia]);
    await auditar(q, u, 'ocorrencia', o.id_ocorrencia, 'RESPOSTA', o.numero, o.id_biblioteca);
  });
  res.json(await ocorrenciaPermitida(o.id_ocorrencia, u));
}));

// RF16 - Gestor registra a decisão e encerra
r.post('/ocorrencias/:id/encerrar', somenteGestor, rota(async (req, res) => {
  const u = req.usuario;
  const o = await ocorrenciaPermitida(req.params.id, u);
  if (o.situacao !== 'RESPONDIDA') throw new ErroHttp(409, 'A ocorrência só pode ser encerrada depois da resposta do Estoque Central.');
  const decisao = String((req.body || {}).decisao || '').trim();
  if (!decisao) throw new ErroHttp(400, 'Registre a decisão final.');
  await transacao(async (q) => {
    await q("INSERT INTO historico_ocorrencia (id_ocorrencia, id_usuario, perfil, tipo_evento, conteudo) VALUES (?, ?, 'GESTOR_LOCAL', 'DECISAO', ?)", [o.id_ocorrencia, u.id_usuario, decisao]);
    await q("INSERT INTO historico_ocorrencia (id_ocorrencia, id_usuario, perfil, tipo_evento, conteudo) VALUES (?, ?, 'GESTOR_LOCAL', 'ENCERRAMENTO', 'Ocorrência encerrada pelo Gestor Local')", [o.id_ocorrencia, u.id_usuario]);
    await q("UPDATE ocorrencia SET situacao = 'ENCERRADA', data_encerramento = ? WHERE id_ocorrencia = ?", [new Date(), o.id_ocorrencia]);
    await auditar(q, u, 'ocorrencia', o.id_ocorrencia, 'ENCERRAMENTO', o.numero);
    await P.verificarTrancamento(q, u, o.id_pedido);
  });
  res.json(await ocorrenciaPermitida(o.id_ocorrencia, u));
}));

module.exports = r;
