// Tela inicial (painel) - resumo conforme o perfil
const express = require('express');
const { query } = require('../db');
const { rota } = require('../util');
const { autenticar, pode } = require('../auth');
const { atualizarAtrasados } = require('../pedidoUtil');

const r = express.Router();
const SALDO_BAIXO = 5;

// Problemas relatados ainda não tratados (sem ocorrência e sem análise registrada)
const PROBLEMAS_PENDENTES = `
  SELECT COUNT(*) AS n FROM recebimento r JOIN pedido p ON p.id_pedido = r.id_pedido
   WHERE p.id_biblioteca = ? AND r.possui_problema = TRUE
     AND NOT EXISTS (SELECT 1 FROM ocorrencia o WHERE o.id_pedido = p.id_pedido)
     AND NOT EXISTS (SELECT 1 FROM historico_pedido h WHERE h.id_pedido = p.id_pedido AND h.observacao LIKE 'Relato analisado%')`;

r.get('/home', autenticar, rota(async (req, res) => {
  const u = req.usuario;
  await atualizarAtrasados();

  if (u.perfil === 'ESTOQUE_CENTRAL') {
    const c = await query(
      `SELECT SUM(CASE WHEN situacao = 'PEDIDO_ENVIADO' THEN 1 ELSE 0 END) AS aguardando,
              SUM(CASE WHEN situacao = 'RESPOSTA_ATRASADA' THEN 1 ELSE 0 END) AS atrasados,
              SUM(CASE WHEN situacao IN ('PEDIDO_FECHADO','PREPARANDO_PEDIDO','PEDIDO_A_CAMINHO','PEDIDO_ENTREGUE') THEN 1 ELSE 0 END) AS em_atendimento
         FROM pedido`);
    const o = await query("SELECT COUNT(*) AS n FROM ocorrencia WHERE situacao = 'ABERTA'");
    return res.json({
      perfil: u.perfil,
      canal: { aguardando: Number(c[0].aguardando || 0), atrasados: Number(c[0].atrasados || 0), em_atendimento: Number(c[0].em_atendimento || 0), ocorrencias_abertas: Number(o[0].n || 0) },
    });
  }

  const b = u.id_biblioteca;
  const resumo = { perfil: u.perfil, saldo_baixo_limite: SALDO_BAIXO };

  if (pode(u, 'CONSULTAR_ESTOQUE')) {
    const p = await query(
      `SELECT COUNT(*) AS ativos,
              SUM(CASE WHEN categoria = 'COPA' THEN 1 ELSE 0 END) AS copa,
              SUM(CASE WHEN categoria = 'PAPELARIA' THEN 1 ELSE 0 END) AS papelaria
         FROM produto_local WHERE id_biblioteca = ? AND situacao = 'ATIVO'`, [b]);
    resumo.produtos = { ativos: Number(p[0].ativos || 0), copa: Number(p[0].copa || 0), papelaria: Number(p[0].papelaria || 0) };
    resumo.saldo_baixo = (await query(
      `SELECT id_produto_local, descricao, categoria, unidade_medida, saldo_atual FROM produto_local
        WHERE id_biblioteca = ? AND situacao = 'ATIVO' AND saldo_atual <= ? ORDER BY saldo_atual, descricao`,
      [b, SALDO_BAIXO])).map((x) => ({ ...x, saldo_atual: Number(x.saldo_atual) }));
  }

  if (pode(u, 'DAR_BAIXA') || pode(u, 'VER_LINHA_DO_TEMPO')) {
    const e = await query(
      `SELECT SUM(CASE WHEN situacao IN ('PEDIDO_A_CAMINHO','PEDIDO_ENTREGUE') THEN 1 ELSE 0 END) AS a_receber,
              SUM(CASE WHEN situacao IN ('PEDIDO_FECHADO','PREPARANDO_PEDIDO') THEN 1 ELSE 0 END) AS em_preparo
         FROM pedido WHERE id_biblioteca = ?`, [b]);
    resumo.entregas = { a_receber: Number(e[0].a_receber || 0), em_preparo: Number(e[0].em_preparo || 0) };
  }

  if (u.perfil === 'GESTOR_LOCAL') {
    const f = await query(
      `SELECT SUM(CASE WHEN situacao = 'ATIVO' THEN 1 ELSE 0 END) AS ativos,
              SUM(CASE WHEN situacao <> 'ATIVO' THEN 1 ELSE 0 END) AS outros
         FROM usuario WHERE id_biblioteca = ? AND perfil = 'FUNCIONARIO'`, [b]);
    resumo.funcionarios = { ativos: Number(f[0].ativos || 0), bloqueados_inativos: Number(f[0].outros || 0) };
    const ped = await query('SELECT situacao, COUNT(*) AS n FROM pedido WHERE id_biblioteca = ? GROUP BY situacao', [b]);
    resumo.pedidos = Object.fromEntries(ped.map((x) => [x.situacao, Number(x.n)]));
    resumo.problemas_relatados = Number((await query(PROBLEMAS_PENDENTES, [b]))[0].n || 0);
    resumo.ocorrencias_respondidas = Number((await query("SELECT COUNT(*) AS n FROM ocorrencia WHERE id_biblioteca = ? AND situacao = 'RESPONDIDA'", [b]))[0].n || 0);
  }
  res.json(resumo);
}));

module.exports = r;
