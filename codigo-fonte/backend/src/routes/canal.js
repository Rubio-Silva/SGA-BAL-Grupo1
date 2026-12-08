// RF_F2 - Atendimento dos pedidos pelo Estoque Central, somente pelo canal (RF05, RF06, RF09, RN04)
const express = require('express');
const { query, transacao } = require('../db');
const { ErroHttp, rota, auditar } = require('../util');
const { autenticar } = require('../auth');
const P = require('../pedidoUtil');

const r = express.Router();

function somenteEstoqueCentral(req, res, next) {
  if (req.usuario.perfil !== 'ESTOQUE_CENTRAL') return next(new ErroHttp(403, 'Apenas o Estoque Central acessa o canal de pedidos.'));
  next();
}
r.use('/canal', autenticar, somenteEstoqueCentral);

// Pedidos recebidos de todas as bibliotecas (UC02 passo 1)
r.get('/canal/pedidos', rota(async (req, res) => {
  await P.atualizarAtrasados();
  const { status, busca } = req.query;
  const where = ['1 = 1'];
  const params = [];
  if (status === 'AGUARDANDO') { where.push("p.situacao IN ('PEDIDO_ENVIADO','RESPOSTA_ATRASADA')"); }
  else if (status === 'EM_ATENDIMENTO') { where.push("p.situacao IN ('PEDIDO_FECHADO','PREPARANDO_PEDIDO','PEDIDO_A_CAMINHO','PEDIDO_ENTREGUE')"); }
  else if (status) { where.push('p.situacao = ?'); params.push(status); }
  if (busca) { where.push('(p.protocolo LIKE ? OR p.codigo_pedido LIKE ? OR b.nome LIKE ?)'); params.push(`%${busca}%`, `%${busca}%`, `%${busca}%`); }
  const rows = await query(
    `SELECT p.id_pedido, p.protocolo, p.codigo_pedido, p.situacao, p.trancado, p.data_envio, p.data_limite_resposta, b.nome AS biblioteca_nome,
            (SELECT COUNT(*) FROM item_pedido i WHERE i.id_pedido = p.id_pedido) AS itens
       FROM pedido p JOIN biblioteca b ON b.id_biblioteca = p.id_biblioteca
      WHERE ${where.join(' AND ')} ORDER BY p.id_pedido DESC`, params);
  res.json(rows.map((x) => ({ ...x, trancado: !!Number(x.trancado), itens: Number(x.itens) })));
}));

r.get('/canal/pedidos/:id', rota(async (req, res) => {
  await P.atualizarAtrasados();
  res.json(await P.carregarPedido(req.params.id));
}));

// RF05 e RF06 - Resposta por item e cálculo da situação geral
r.post('/canal/pedidos/:id/responder', rota(async (req, res) => {
  const u = req.usuario;
  const p = await P.carregarPedido(req.params.id);
  if (!P.AGUARDANDO_RESPOSTA.includes(p.situacao)) throw new ErroHttp(409, 'Este pedido não está aguardando resposta.');
  const resp = Object.fromEntries(((req.body || {}).itens || []).map((i) => [Number(i.id_item), i]));
  const respostas = p.itens.map((i) => {
    const x = resp[i.id_item];
    if (!x || (x.possui_produto !== true && x.possui_produto !== false)) throw new ErroHttp(400, `Responda o item "${i.descricao_produto}".`);
    const qtd = x.possui_produto ? Number(x.qtd_a_fornecer) : 0;
    if (!Number.isFinite(qtd) || qtd < 0 || qtd > i.qtd_solicitada) throw new ErroHttp(400, `"${i.descricao_produto}": a quantidade a fornecer deve estar entre 0 e ${i.qtd_solicitada} (RN06).`);
    if (x.possui_produto && qtd === 0) throw new ErroHttp(400, `"${i.descricao_produto}": se possui o produto, informe a quantidade a fornecer.`);
    const situacao = qtd === 0 ? 'INDISPONIVEL' : qtd === i.qtd_solicitada ? 'ATENDIMENTO_TOTAL' : 'ATENDIMENTO_PARCIAL';
    return { id_item: i.id_item, possui: !!x.possui_produto, qtd, situacao };
  });
  // RF06: todos totais = total; nenhum a fornecer = não atendido; demais = parcial
  const geral = respostas.every((x) => x.situacao === 'ATENDIMENTO_TOTAL') ? 'ATENDIMENTO_TOTAL'
    : respostas.every((x) => x.qtd === 0) ? 'NAO_ATENDIDO' : 'ATENDIMENTO_PARCIAL';
  await transacao(async (q) => {
    for (const x of respostas) {
      await q('UPDATE item_pedido SET possui_produto = ?, qtd_a_fornecer = ?, situacao_item = ? WHERE id_item = ?', [x.possui, x.qtd, x.situacao, x.id_item]);
    }
    await P.mudarStatus(q, u, p.id_pedido, geral, 'data_resposta = ?', [new Date()]);
    await auditar(q, u, 'pedido', p.id_pedido, 'RESPOSTA_ESTOQUE_CENTRAL', P.NOME_STATUS[geral], p.id_biblioteca);
  });
  res.json(await P.carregarPedido(p.id_pedido));
}));

// RF09 - Atualizar a linha do tempo: Preparando pedido -> Pedido a caminho -> Pedido entregue
r.post('/canal/pedidos/:id/avancar', rota(async (req, res) => {
  const u = req.usuario;
  const p = await P.carregarPedido(req.params.id);
  const prox = P.PROXIMA_ETAPA_EC[p.situacao];
  if (!prox) throw new ErroHttp(409, 'Não há próxima etapa para este pedido.');
  await transacao(async (q) => {
    await P.mudarStatus(q, u, p.id_pedido, prox);
    await auditar(q, u, 'pedido', p.id_pedido, 'LINHA_DO_TEMPO', P.NOME_STATUS[prox], p.id_biblioteca);
  });
  res.json(await P.carregarPedido(p.id_pedido));
}));

module.exports = r;
