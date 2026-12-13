// RF_F1 Solicitação de pedidos (Gestor) e RF_F3 Recebimento (Funcionário/Gestor)
// RF04, RF07, RF08, RF10, RF11, RF12, RF13, RF19 e RF_S1, RF_S2, RF_S3
const express = require('express');
const crypto = require('crypto');
const { query, transacao } = require('../db');
const { ErroHttp, rota, auditar } = require('../util');
const { autenticar, somenteGestor, pode } = require('../auth');
const P = require('../pedidoUtil');

const r = express.Router();
r.use('/pedidos', autenticar);

const CATEGORIAS = ['COPA', 'PAPELARIA'];
const TIPOS_PROBLEMA = ['FALTA', 'PRODUTO_TROCADO', 'INCORRETO', 'AVARIADO', 'OUTRO'];

function ehDaBiblioteca(usuario) {
  if (usuario.perfil === 'ESTOQUE_CENTRAL') throw new ErroHttp(403, 'O Estoque Central acessa os pedidos pelo canal.');
}
function podeVerPedidos(usuario) {
  return usuario.perfil === 'GESTOR_LOCAL' || pode(usuario, 'VER_LINHA_DO_TEMPO') || pode(usuario, 'DAR_BAIXA');
}

// Valida os itens informados diretamente pelo Gestor (RF04, RN05, RN18)
function validarItens(itens) {
  if (!Array.isArray(itens) || !itens.length) throw new ErroHttp(400, 'Informe pelo menos um item no pedido.');
  return itens.map((i, n) => {
    const d = String(i.descricao_produto || '').trim();
    const u = String(i.unidade_medida || '').trim();
    const q = Number(i.qtd_solicitada);
    if (!d) throw new ErroHttp(400, `Item ${n + 1}: informe o produto.`);
    if (!CATEGORIAS.includes(i.categoria)) throw new ErroHttp(400, `Item ${n + 1}: a categoria deve ser Copa ou Papelaria (RN18).`);
    if (!u) throw new ErroHttp(400, `Item ${n + 1}: informe a unidade de medida.`);
    if (d.length > 150 || u.length > 30) throw new ErroHttp(400, `Item ${n + 1}: descrição até 150 e unidade até 30 caracteres.`);
    if (!Number.isFinite(q) || q <= 0) throw new ErroHttp(400, `Item ${n + 1}: a quantidade deve ser maior que zero.`);
    return { descricao_produto: d, categoria: i.categoria, unidade_medida: u, qtd_solicitada: q };
  });
}

// Pedido da biblioteca do usuário, respeitando a visibilidade do funcionário (RN08)
async function pedidoPermitido(id, usuario) {
  ehDaBiblioteca(usuario);
  if (!podeVerPedidos(usuario)) throw new ErroHttp(403, 'Sem permissão para acompanhar pedidos.');
  const p = await P.carregarPedido(id);
  if (p.id_biblioteca !== usuario.id_biblioteca) throw new ErroHttp(404, 'Pedido não encontrado nesta biblioteca.');
  if (usuario.perfil === 'FUNCIONARIO' && !P.VISIVEL_FUNCIONARIO.includes(p.situacao)) throw new ErroHttp(404, 'Pedido ainda não fechado para entrega.');
  return p;
}

// Lista / histórico de pedidos (RF_S1, RF_S2, RF_S3)
r.get('/pedidos', rota(async (req, res) => {
  const u = req.usuario;
  ehDaBiblioteca(u);
  if (!podeVerPedidos(u)) throw new ErroHttp(403, 'Sem permissão para acompanhar pedidos.');
  await P.atualizarAtrasados();
  const { status, inicio, fim, busca } = req.query;
  const where = ['p.id_biblioteca = ?'];
  const params = [u.id_biblioteca];
  if (u.perfil === 'FUNCIONARIO') { where.push(`p.situacao IN (${P.VISIVEL_FUNCIONARIO.map(() => '?').join(',')})`); params.push(...P.VISIVEL_FUNCIONARIO); }
  if (status) { where.push('p.situacao = ?'); params.push(status); }
  if (inicio) { where.push('p.data_envio >= ?'); params.push(`${inicio} 00:00:00`); }
  if (fim) { where.push('p.data_envio <= ?'); params.push(`${fim} 23:59:59`); }
  if (busca) { where.push('(p.protocolo LIKE ? OR p.codigo_pedido LIKE ?)'); params.push(`%${busca}%`, `%${busca}%`); }
  const rows = await query(
    `SELECT p.id_pedido, p.protocolo, p.codigo_pedido, p.situacao, p.data_envio, p.data_limite_resposta, p.data_fechamento, p.data_entrega, p.trancado,
            (SELECT COUNT(*) FROM item_pedido i WHERE i.id_pedido = p.id_pedido) AS itens,
            (SELECT COALESCE(SUM(i.qtd_solicitada),0) FROM item_pedido i WHERE i.id_pedido = p.id_pedido) AS qtd_solicitada,
            (SELECT COALESCE(SUM(i.qtd_a_fornecer),0) FROM item_pedido i WHERE i.id_pedido = p.id_pedido) AS qtd_a_fornecer,
            (SELECT COALESCE(SUM(ir.qtd_recebida),0) FROM item_recebimento ir JOIN recebimento rc ON rc.id_recebimento = ir.id_recebimento WHERE rc.id_pedido = p.id_pedido) AS qtd_recebida
       FROM pedido p WHERE ${where.join(' AND ')} ORDER BY p.id_pedido DESC`, params);
  res.json(rows.map((x) => ({ ...x, trancado: !!Number(x.trancado), itens: Number(x.itens), qtd_solicitada: Number(x.qtd_solicitada), qtd_a_fornecer: Number(x.qtd_a_fornecer), qtd_recebida: Number(x.qtd_recebida) })));
}));

r.get('/pedidos/:id', rota(async (req, res) => {
  await P.atualizarAtrasados();
  res.json(await pedidoPermitido(req.params.id, req.usuario));
}));

// RF04 - Criar e enviar pedido (opcionalmente como reposição de uma ocorrência - RF16)
r.post('/pedidos', somenteGestor, rota(async (req, res) => {
  const u = req.usuario;
  const itens = validarItens((req.body || {}).itens);
  let ocorrencia = null;
  if (req.body.id_ocorrencia) {
    const oc = await query('SELECT numero, codigo_pedido FROM ocorrencia WHERE id_ocorrencia = ? AND id_biblioteca = ?', [req.body.id_ocorrencia, u.id_biblioteca]);
    if (!oc.length) throw new ErroHttp(404, 'Ocorrência de origem não encontrada.');
    ocorrencia = oc[0];
  }
  const limite = await P.dataLimiteResposta();
  const id = await transacao(async (q) => {
    await q('SET @id_usuario_sessao = ?', [u.id_usuario]);
    const r1 = await q(
      `INSERT INTO pedido (protocolo, id_biblioteca, id_gestor, situacao, data_envio, data_limite_resposta)
       VALUES (?, ?, ?, 'PEDIDO_ENVIADO', ?, ?)`,
      ['TMP-' + crypto.randomBytes(6).toString('hex'), u.id_biblioteca, u.id_usuario, new Date(), limite]);
    const protocolo = `PRT-${new Date().getFullYear()}-${P.pad(r1.insertId)}`;
    await q('UPDATE pedido SET protocolo = ? WHERE id_pedido = ?', [protocolo, r1.insertId]);
    for (const i of itens) {
      await q('INSERT INTO item_pedido (id_pedido, descricao_produto, categoria, unidade_medida, qtd_solicitada) VALUES (?, ?, ?, ?, ?)',
        [r1.insertId, i.descricao_produto, i.categoria, i.unidade_medida, i.qtd_solicitada]);
    }
    if (ocorrencia) await P.anotar(q, u, r1.insertId, 'PEDIDO_ENVIADO', `Pedido de reposição referente à ocorrência ${ocorrencia.numero} (pedido ${ocorrencia.codigo_pedido})`);
    await auditar(q, u, 'pedido', r1.insertId, 'ENVIO', `${protocolo} – ${itens.length} item(ns)`);
    return r1.insertId;
  });
  res.status(201).json(await P.carregarPedido(id));
}));

// RF07 - Alterar itens (até "Preparando pedido"); volta a "Pedido enviado" e exige nova resposta
r.put('/pedidos/:id/itens', somenteGestor, rota(async (req, res) => {
  const u = req.usuario;
  const p = await pedidoPermitido(req.params.id, u);
  if (!P.PODE_ALTERAR.includes(p.situacao)) throw new ErroHttp(409, 'O pedido já saiu para entrega e não pode mais ser alterado. Faça um novo pedido.');
  const itens = validarItens((req.body || {}).itens);
  const limite = await P.dataLimiteResposta();
  await transacao(async (q) => {
    await q('DELETE FROM item_pedido WHERE id_pedido = ?', [p.id_pedido]);
    for (const i of itens) {
      await q('INSERT INTO item_pedido (id_pedido, descricao_produto, categoria, unidade_medida, qtd_solicitada) VALUES (?, ?, ?, ?, ?)',
        [p.id_pedido, i.descricao_produto, i.categoria, i.unidade_medida, i.qtd_solicitada]);
    }
    await P.mudarStatus(q, u, p.id_pedido, 'PEDIDO_ENVIADO', 'data_envio = ?, data_limite_resposta = ?, data_resposta = NULL, data_fechamento = NULL', [new Date(), limite]);
    await P.anotar(q, u, p.id_pedido, 'PEDIDO_ENVIADO', 'Itens alterados pelo Gestor Local; aguardando nova resposta do Estoque Central');
    await auditar(q, u, 'pedido', p.id_pedido, 'ALTERACAO', `${itens.length} item(ns)`);
  });
  res.json(await P.carregarPedido(p.id_pedido));
}));

// RF07 - Cancelar (até "Preparando pedido")
r.post('/pedidos/:id/cancelar', somenteGestor, rota(async (req, res) => {
  const u = req.usuario;
  const p = await pedidoPermitido(req.params.id, u);
  if (!P.PODE_ALTERAR.includes(p.situacao)) throw new ErroHttp(409, 'O pedido não pode mais ser cancelado.');
  const motivo = String((req.body || {}).motivo || '').trim();
  await transacao(async (q) => {
    await P.mudarStatus(q, u, p.id_pedido, 'CANCELADO');
    if (motivo) await P.anotar(q, u, p.id_pedido, 'CANCELADO', `Motivo do cancelamento: ${motivo}`);
    await auditar(q, u, 'pedido', p.id_pedido, 'CANCELAMENTO', motivo || null);
  });
  res.json(await P.carregarPedido(p.id_pedido));
}));

// RF19 - Reenviar lembrete quando a resposta está atrasada
r.post('/pedidos/:id/lembrete', somenteGestor, rota(async (req, res) => {
  const u = req.usuario;
  const p = await pedidoPermitido(req.params.id, u);
  if (p.situacao !== 'RESPOSTA_ATRASADA') throw new ErroHttp(409, 'O lembrete só pode ser enviado com o pedido em "Resposta atrasada".');
  await transacao(async (q) => {
    await P.anotar(q, u, p.id_pedido, 'RESPOSTA_ATRASADA', 'Lembrete reenviado ao Estoque Central pelo canal');
    await auditar(q, u, 'pedido', p.id_pedido, 'LEMBRETE');
  });
  res.json(await P.carregarPedido(p.id_pedido));
}));

// RF08 - Fechar o pedido: associa itens a produtos locais e o Estoque Central gera o código do pedido
r.post('/pedidos/:id/fechar', somenteGestor, rota(async (req, res) => {
  const u = req.usuario;
  const p = await pedidoPermitido(req.params.id, u);
  if (!['ATENDIMENTO_TOTAL', 'ATENDIMENTO_PARCIAL'].includes(p.situacao)) throw new ErroHttp(409, 'Só é possível fechar pedidos com atendimento total ou parcial (RN08).');
  const assoc = Object.fromEntries(((req.body || {}).associacoes || []).map((a) => [Number(a.id_item), Number(a.id_produto_local)]));
  const aFornecer = p.itens.filter((i) => i.qtd_a_fornecer > 0);
  for (const i of aFornecer) {
    const idProd = assoc[i.id_item];
    if (!idProd) throw new ErroHttp(400, `Associe o item "${i.descricao_produto}" a um produto do estoque local.`);
    const prod = await query("SELECT categoria FROM produto_local WHERE id_produto_local = ? AND id_biblioteca = ? AND situacao = 'ATIVO'", [idProd, u.id_biblioteca]);
    if (!prod.length) throw new ErroHttp(400, `Produto local inválido para o item "${i.descricao_produto}".`);
    if (prod[0].categoria !== i.categoria) throw new ErroHttp(400, `O item "${i.descricao_produto}" é de ${i.categoria === 'COPA' ? 'Copa' : 'Papelaria'}; escolha um produto local da mesma categoria.`);
  }
  const codigo = p.codigo_pedido || `PED-EC-${P.pad(p.id_pedido)}`;
  await transacao(async (q) => {
    for (const i of aFornecer) await q('UPDATE item_pedido SET id_produto_local = ? WHERE id_item = ?', [assoc[i.id_item], i.id_item]);
    await P.mudarStatus(q, u, p.id_pedido, 'PEDIDO_FECHADO', 'codigo_pedido = ?, data_fechamento = ?', [codigo, new Date()]);
    await P.anotar(q, null, p.id_pedido, 'PEDIDO_FECHADO', `Código do pedido gerado pelo Estoque Central: ${codigo}`);
    await auditar(q, u, 'pedido', p.id_pedido, 'FECHAMENTO', codigo);
  });
  res.json(await P.carregarPedido(p.id_pedido));
}));

// RF11, RF12, RF13 - Baixa da entrega com o botão "Confirmar recebimento"
r.post('/pedidos/:id/baixa', rota(async (req, res) => {
  const u = req.usuario;
  if (!pode(u, 'DAR_BAIXA')) throw new ErroHttp(403, 'Sem permissão para dar baixa em entregas.');
  const p = await pedidoPermitido(req.params.id, u);
  if (!P.PODE_DAR_BAIXA.includes(p.situacao)) throw new ErroHttp(409, 'A baixa só é permitida com o pedido "a caminho" ou "entregue".');
  const b = req.body || {};
  const nomeRec = String(b.nome_recebedor || '').trim();
  const nomeEnt = String(b.nome_entregador || '').trim();
  if (!nomeRec || !nomeEnt) throw new ErroHttp(400, 'Informe o nome de quem recebeu e o nome do entregador.');
  if (nomeRec.length > 150 || nomeEnt.length > 150) throw new ErroHttp(400, 'Os nomes devem ter até 150 caracteres.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.data_entrega || '') || !/^\d{2}:\d{2}$/.test(b.hora_entrega || '')) throw new ErroHttp(400, 'Informe a data e o horário da entrega.');
  // A entrega não pode ser registrada no futuro nem antes de o pedido sair para entrega
  const informado = `${b.data_entrega} ${b.hora_entrega}`;
  const d = new Date(); const dd = (n) => String(n).padStart(2, '0');
  const agora = `${d.getFullYear()}-${dd(d.getMonth() + 1)}-${dd(d.getDate())} ${dd(d.getHours())}:${dd(d.getMinutes())}`;
  if (informado > agora) throw new ErroHttp(400, 'A data e o horário da entrega não podem ser posteriores ao momento do registro. Informe quando a entrega realmente aconteceu.');
  const saida = (p.linha_do_tempo || []).find((h) => h.status_novo === 'PEDIDO_A_CAMINHO');
  if (saida) {
    const s = String(saida.data_hora).replace('T', ' ').slice(0, 16);
    if (informado < s) throw new ErroHttp(400, `A entrega não pode ser anterior à saída do pedido para entrega (${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)} ${s.slice(11, 16)}).`);
  }
  if (String(b.codigo_pedido || '').trim().toUpperCase() !== String(p.codigo_pedido).toUpperCase()) throw new ErroHttp(400, 'O código do pedido informado não confere com este pedido.');
  const recebidas = Object.fromEntries((b.itens || []).map((i) => [Number(i.id_item), Number(i.qtd_recebida)]));
  const aFornecer = p.itens.filter((i) => i.qtd_a_fornecer > 0);
  for (const i of aFornecer) {
    const q = recebidas[i.id_item];
    if (!Number.isFinite(q) || q < 0) throw new ErroHttp(400, `Informe a quantidade recebida de "${i.descricao_produto}".`);
  }
  const problema = !!b.possui_problema;
  const relato = String(b.relato_problema || '').trim();
  if (problema && (!TIPOS_PROBLEMA.includes(b.tipo_problema) || !relato)) throw new ErroHttp(400, 'Para relatar um problema, informe o tipo e a descrição.');
  await transacao(async (q) => {
    const r1 = await q(
      `INSERT INTO recebimento (id_pedido, codigo_pedido_informado, id_usuario_baixa, nome_entregador, nome_recebedor, data_entrega, hora_entrega,
                                possui_problema, tipo_problema, relato_problema, data_hora_confirmacao)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [p.id_pedido, p.codigo_pedido, u.id_usuario, nomeEnt, nomeRec, b.data_entrega, `${b.hora_entrega}:00`,
        problema, problema ? b.tipo_problema : null, problema ? relato : null, new Date()]);
    for (const i of aFornecer) {
      const qtd = recebidas[i.id_item];
      const r2 = await q('INSERT INTO item_recebimento (id_recebimento, id_item_pedido, qtd_esperada, qtd_recebida) VALUES (?, ?, ?, ?)',
        [r1.insertId, i.id_item, i.qtd_a_fornecer, qtd]);
      if (qtd > 0) {
        await q(`INSERT INTO movimentacao_local (id_biblioteca, id_produto_local, tipo, quantidade, id_usuario, id_item_recebimento, justificativa)
                 VALUES (?, ?, 'ENTRADA', ?, ?, ?, ?)`, [p.id_biblioteca, i.id_produto_local, qtd, u.id_usuario, r2.insertId, `Entrada do pedido ${p.codigo_pedido}`]);
      }
    }
    await P.mudarStatus(q, u, p.id_pedido, 'RECEBIMENTO_CONFIRMADO', 'data_entrega = ?', [new Date()]);
    await auditar(q, u, 'recebimento', r1.insertId, 'CONFIRMAR_RECEBIMENTO', problema ? `Problema relatado: ${b.tipo_problema}` : null);
    await P.verificarTrancamento(q, u, p.id_pedido);
  });
  res.json(await P.carregarPedido(p.id_pedido));
}));

// UC04 - Gestor analisa o relato e decide que não é preciso abrir ocorrência
r.post('/pedidos/:id/analisar-relato', somenteGestor, rota(async (req, res) => {
  const u = req.usuario;
  const p = await pedidoPermitido(req.params.id, u);
  if (p.trancado) throw new ErroHttp(423, '🔒 Pedido encerrado e reservado para auditoria da Prefeitura.');
  if (!p.recebimento || !p.recebimento.possui_problema) throw new ErroHttp(409, 'Este pedido não tem problema relatado.');
  if (p.relato_analisado || p.ocorrencias.length) throw new ErroHttp(409, 'O relato deste pedido já foi tratado.');
  const obs = String((req.body || {}).observacao || '').trim();
  await transacao(async (q) => {
    await P.anotar(q, u, p.id_pedido, p.situacao, `Relato analisado: sem necessidade de ocorrência${obs ? ' – ' + obs : ''}`);
    await auditar(q, u, 'pedido', p.id_pedido, 'ANALISE_RELATO', obs || null);
    await P.verificarTrancamento(q, u, p.id_pedido);
  });
  res.json(await P.carregarPedido(p.id_pedido));
}));

module.exports = r;
