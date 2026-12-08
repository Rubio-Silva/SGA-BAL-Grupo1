// Regras comuns do pedido: status, prazos, linha do tempo (RN07, RN09, RN17, RF06)
const { query, transacao } = require('./db');
const { ErroHttp, parametro } = require('./util');

const NOME_STATUS = {
  PEDIDO_ENVIADO: 'Pedido enviado',
  RESPOSTA_ATRASADA: 'Resposta atrasada',
  ATENDIMENTO_TOTAL: 'Pedido respondido – atendimento total',
  ATENDIMENTO_PARCIAL: 'Pedido respondido – atendimento parcial',
  NAO_ATENDIDO: 'Pedido respondido – não atendido',
  PEDIDO_FECHADO: 'Pedido fechado',
  PREPARANDO_PEDIDO: 'Preparando pedido',
  PEDIDO_A_CAMINHO: 'Pedido a caminho',
  PEDIDO_ENTREGUE: 'Pedido entregue',
  RECEBIMENTO_CONFIRMADO: 'Recebimento confirmado',
  CANCELADO: 'Cancelado',
};

// RN07: alteração e cancelamento só até "Preparando pedido"
const PODE_ALTERAR = ['PEDIDO_ENVIADO', 'RESPOSTA_ATRASADA', 'ATENDIMENTO_TOTAL', 'ATENDIMENTO_PARCIAL', 'PEDIDO_FECHADO', 'PREPARANDO_PEDIDO'];
// RN08: só pedidos fechados em diante ficam visíveis aos funcionários
const VISIVEL_FUNCIONARIO = ['PEDIDO_FECHADO', 'PREPARANDO_PEDIDO', 'PEDIDO_A_CAMINHO', 'PEDIDO_ENTREGUE', 'RECEBIMENTO_CONFIRMADO'];
// O Estoque Central responde enquanto não houver resposta
const AGUARDANDO_RESPOSTA = ['PEDIDO_ENVIADO', 'RESPOSTA_ATRASADA'];
// Linha do tempo atualizada pelo Estoque Central (RF09): próxima etapa permitida
const PROXIMA_ETAPA_EC = { PEDIDO_FECHADO: 'PREPARANDO_PEDIDO', PREPARANDO_PEDIDO: 'PEDIDO_A_CAMINHO', PEDIDO_A_CAMINHO: 'PEDIDO_ENTREGUE' };
// RN12: baixa só com o pedido a caminho ou entregue
const PODE_DAR_BAIXA = ['PEDIDO_A_CAMINHO', 'PEDIDO_ENTREGUE'];

const pad = (n, t = 6) => String(n).padStart(t, '0');

// Prazo de resposta em dias úteis (RN17), contado a partir do envio
function somarDiasUteis(data, dias) {
  const d = new Date(data);
  let restantes = dias;
  while (restantes > 0) {
    d.setDate(d.getDate() + 1);
    const dia = d.getDay();
    if (dia !== 0 && dia !== 6) restantes--;
  }
  return d;
}

async function dataLimiteResposta(base = new Date()) {
  const dias = Number(await parametro('prazo_resposta_dias', 5));
  return somarDiasUteis(base, dias);
}

// Muda o status registrando quem fez (o gatilho do MySQL grava a linha do tempo)
async function mudarStatus(q, usuario, idPedido, novo, setExtra = '', paramsExtra = []) {
  await q('SET @id_usuario_sessao = ?', [usuario ? usuario.id_usuario : null]);
  await q(`UPDATE pedido SET situacao = ?${setExtra ? ', ' + setExtra : ''} WHERE id_pedido = ?`, [novo, ...paramsExtra, idPedido]);
}

// Anotação na linha do tempo sem mudar o status (lembrete, análise de relato, reposição)
async function anotar(q, usuario, idPedido, status, texto) {
  await q('INSERT INTO historico_pedido (id_pedido, status_anterior, status_novo, id_usuario, observacao) VALUES (?, ?, ?, ?, ?)',
    [idPedido, status, status, usuario ? usuario.id_usuario : null, String(texto).slice(0, 255)]);
}

// RF19: pedidos sem resposta após o prazo passam a "Resposta atrasada"
async function atualizarAtrasados() {
  const vencidos = await query("SELECT id_pedido FROM pedido WHERE situacao = 'PEDIDO_ENVIADO' AND data_limite_resposta < ?", [new Date()]);
  for (const p of vencidos) {
    await transacao(async (q) => {
      await mudarStatus(q, null, p.id_pedido, 'RESPOSTA_ATRASADA');
      await q("INSERT INTO auditoria (id_usuario, id_biblioteca, entidade, registro, acao, justificativa) SELECT NULL, id_biblioteca, 'pedido', ?, 'RESPOSTA_ATRASADA', 'Prazo de resposta vencido' FROM pedido WHERE id_pedido = ?",
        [String(p.id_pedido), p.id_pedido]);
    });
  }
}

const num = (v) => (v === null || v === undefined ? v : Number(v));

// Carrega o pedido completo: itens, linha do tempo, recebimento e ocorrências
async function carregarPedido(idPedido) {
  const rows = await query(
    `SELECT p.*, b.nome AS biblioteca_nome, u.nome AS gestor_nome
       FROM pedido p JOIN biblioteca b ON b.id_biblioteca = p.id_biblioteca
       JOIN usuario u ON u.id_usuario = p.id_gestor WHERE p.id_pedido = ?`, [idPedido]);
  if (!rows.length) throw new ErroHttp(404, 'Pedido não encontrado.');
  const p = rows[0];
  p.itens = (await query(
    `SELECT i.*, pl.descricao AS produto_local_descricao
       FROM item_pedido i LEFT JOIN produto_local pl ON pl.id_produto_local = i.id_produto_local
      WHERE i.id_pedido = ? ORDER BY i.id_item`, [idPedido])).map((i) => ({
    ...i, qtd_solicitada: num(i.qtd_solicitada), qtd_a_fornecer: num(i.qtd_a_fornecer),
    qtd_nao_atendida: num(i.qtd_nao_atendida), possui_produto: i.possui_produto === null ? null : !!i.possui_produto,
  }));
  p.linha_do_tempo = await query(
    `SELECT h.id_historico, h.status_anterior, h.status_novo, h.data_hora, h.observacao, u.nome AS usuario_nome, u.perfil AS usuario_perfil
       FROM historico_pedido h LEFT JOIN usuario u ON u.id_usuario = h.id_usuario
      WHERE h.id_pedido = ? ORDER BY h.data_hora, h.id_historico`, [idPedido]);
  const rec = await query(
    `SELECT r.*, u.nome AS usuario_baixa_nome FROM recebimento r JOIN usuario u ON u.id_usuario = r.id_usuario_baixa WHERE r.id_pedido = ?`, [idPedido]);
  p.recebimento = rec.length ? { ...rec[0], possui_problema: !!rec[0].possui_problema } : null;
  if (p.recebimento) {
    p.recebimento.itens = (await query(
      `SELECT ir.*, i.descricao_produto FROM item_recebimento ir JOIN item_pedido i ON i.id_item = ir.id_item_pedido
        WHERE ir.id_recebimento = ?`, [p.recebimento.id_recebimento])).map((x) => ({
      ...x, qtd_esperada: num(x.qtd_esperada), qtd_recebida: num(x.qtd_recebida), divergencia: num(x.divergencia),
    }));
  }
  p.ocorrencias = await query('SELECT id_ocorrencia, numero, situacao, data_abertura, data_encerramento FROM ocorrencia WHERE id_pedido = ? ORDER BY id_ocorrencia', [idPedido]);
  p.relato_analisado = p.linha_do_tempo.some((h) => (h.observacao || '').startsWith('Relato analisado'));
  p.trancado = !!Number(p.trancado);
  return p;
}

// RN19 - Encerramento do processo: com o recebimento confirmado, sem ocorrência pendente
// e com eventual relato de problema tratado, o sistema tranca o PED-EC (cadeado).
// O registro fica reservado para a auditoria interna da Prefeitura, feita no sistema da Prefeitura.
async function verificarTrancamento(q, usuario, idPedido) {
  const rows = await q(
    `SELECT p.id_pedido, p.id_biblioteca, p.codigo_pedido, p.situacao, p.trancado, r.possui_problema,
            (SELECT COUNT(*) FROM ocorrencia o WHERE o.id_pedido = p.id_pedido) AS ocorrencias,
            (SELECT COUNT(*) FROM ocorrencia o WHERE o.id_pedido = p.id_pedido AND o.situacao <> 'ENCERRADA') AS pendentes,
            (SELECT COUNT(*) FROM historico_pedido h WHERE h.id_pedido = p.id_pedido AND h.observacao LIKE 'Relato analisado%') AS analisado
       FROM pedido p LEFT JOIN recebimento r ON r.id_pedido = p.id_pedido WHERE p.id_pedido = ?`, [idPedido]);
  if (!rows.length) return false;
  const p = rows[0];
  if (Number(p.trancado) || p.situacao !== 'RECEBIMENTO_CONFIRMADO' || !p.codigo_pedido) return false;
  if (Number(p.pendentes) > 0) return false;
  if (Number(p.possui_problema) && !Number(p.ocorrencias) && !Number(p.analisado)) return false;
  await anotar(q, null, p.id_pedido, p.situacao, `Processo encerrado: ${p.codigo_pedido} reservado para auditoria da Prefeitura`);
  await q('UPDATE pedido SET trancado = TRUE, data_trancamento = ? WHERE id_pedido = ?', [new Date(), p.id_pedido]);
  await q("INSERT INTO auditoria (id_usuario, id_biblioteca, entidade, registro, acao, justificativa) VALUES (NULL, ?, 'pedido', ?, 'TRANCAMENTO', ?)",
    [p.id_biblioteca, String(p.id_pedido), `${p.codigo_pedido} encerrado e reservado para auditoria`]);
  return true;
}

module.exports = {
  NOME_STATUS, PODE_ALTERAR, VISIVEL_FUNCIONARIO, AGUARDANDO_RESPOSTA, PROXIMA_ETAPA_EC, PODE_DAR_BAIXA,
  pad, dataLimiteResposta, mudarStatus, anotar, atualizarAtrasados, carregarPedido, num, verificarTrancamento,
};
