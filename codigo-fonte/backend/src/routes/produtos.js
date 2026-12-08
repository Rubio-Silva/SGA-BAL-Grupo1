// RF_B2 / RF03 - Gerenciar produtos locais de copa e papelaria (UC08) e saldo inicial (2.3.2 / RN14)
const express = require('express');
const { query, transacao } = require('../db');
const { ErroHttp, rota, auditar } = require('../util');
const { autenticar, somenteGestor, pode } = require('../auth');

const CATEGORIAS = ['COPA', 'PAPELARIA'];
const r = express.Router();
r.use('/produtos', autenticar);

function validar(body) {
  const { descricao, categoria, unidade_medida } = body || {};
  if (!descricao || !String(descricao).trim()) throw new ErroHttp(400, 'Informe a descrição do produto.');
  if (!CATEGORIAS.includes(categoria)) throw new ErroHttp(400, 'A categoria deve ser Copa ou Papelaria (RN18).');
  if (!unidade_medida || !String(unidade_medida).trim()) throw new ErroHttp(400, 'Informe a unidade de medida.');
  return { descricao: String(descricao).trim(), categoria, unidade_medida: String(unidade_medida).trim() };
}

async function produtoDaBiblioteca(id, usuario) {
  const rows = await query('SELECT * FROM produto_local WHERE id_produto_local = ? AND id_biblioteca = ?', [id, usuario.id_biblioteca]);
  if (!rows.length) throw new ErroHttp(404, 'Produto não encontrado nesta biblioteca.');
  return rows[0];
}

// Listar produtos da biblioteca (Gestor ou funcionário com CONSULTAR_ESTOQUE; REGISTRAR_SAIDA precisa escolher o produto)
r.get('/produtos', rota(async (req, res) => {
  if (!pode(req.usuario, 'CONSULTAR_ESTOQUE') && !pode(req.usuario, 'REGISTRAR_SAIDA')) throw new ErroHttp(403, 'Sem permissão para consultar o estoque.');
  const rows = await query(
    `SELECT p.id_produto_local, p.descricao, p.categoria, p.unidade_medida, p.saldo_atual, p.situacao,
            (SELECT COUNT(*) FROM movimentacao_local m WHERE m.id_produto_local = p.id_produto_local) AS movimentacoes,
            (SELECT MAX(m.data_hora) FROM movimentacao_local m WHERE m.id_produto_local = p.id_produto_local) AS ultima_movimentacao,
            (SELECT COUNT(*) FROM item_pedido i WHERE i.id_produto_local = p.id_produto_local) AS em_pedidos
       FROM produto_local p WHERE p.id_biblioteca = ? ORDER BY p.situacao, p.categoria, p.descricao`,
    [req.usuario.id_biblioteca]);
  for (const p of rows) {
    p.saldo_atual = Number(p.saldo_atual); p.movimentacoes = Number(p.movimentacoes);
    // Só pode ser excluído o produto sem movimentação e sem pedido
    p.pode_excluir = p.movimentacoes === 0 && Number(p.em_pedidos) === 0;
    delete p.em_pedidos;
  }
  res.json(rows);
}));

// Cadastrar produto (saldo começa em zero)
r.post('/produtos', somenteGestor, rota(async (req, res) => {
  const d = validar(req.body);
  const dup = await query('SELECT situacao FROM produto_local WHERE id_biblioteca = ? AND descricao = ?', [req.usuario.id_biblioteca, d.descricao]);
  if (dup.length) {
    throw new ErroHttp(409, dup[0].situacao === 'INATIVO'
      ? 'Este produto já está cadastrado, mas está inativo. Marque "Mostrar inativos" e clique em Reativar.'
      : 'Já existe um produto com esta descrição.');
  }
  const r1 = await query(
    'INSERT INTO produto_local (id_biblioteca, descricao, categoria, unidade_medida) VALUES (?, ?, ?, ?)',
    [req.usuario.id_biblioteca, d.descricao, d.categoria, d.unidade_medida]);
  await auditar(query, req.usuario, 'produto_local', r1.insertId, 'CADASTRO');
  res.status(201).json({ id_produto_local: r1.insertId });
}));

// Editar produto
r.put('/produtos/:id', somenteGestor, rota(async (req, res) => {
  const p = await produtoDaBiblioteca(req.params.id, req.usuario);
  const d = validar(req.body);
  const dup = await query('SELECT 1 FROM produto_local WHERE id_biblioteca = ? AND descricao = ? AND id_produto_local <> ?',
    [req.usuario.id_biblioteca, d.descricao, p.id_produto_local]);
  if (dup.length) throw new ErroHttp(409, 'Já existe um produto com esta descrição.');
  await query('UPDATE produto_local SET descricao = ?, categoria = ?, unidade_medida = ? WHERE id_produto_local = ?',
    [d.descricao, d.categoria, d.unidade_medida, p.id_produto_local]);
  await auditar(query, req.usuario, 'produto_local', p.id_produto_local, 'EDICAO');
  res.json({ ok: true });
}));

// Inativar / reativar (produto nunca é excluído)
r.patch('/produtos/:id/situacao', somenteGestor, rota(async (req, res) => {
  const p = await produtoDaBiblioteca(req.params.id, req.usuario);
  const nova = (req.body || {}).acao === 'inativar' ? 'INATIVO' : (req.body || {}).acao === 'reativar' ? 'ATIVO' : null;
  if (!nova) throw new ErroHttp(400, 'Ação inválida.');
  await query('UPDATE produto_local SET situacao = ? WHERE id_produto_local = ?', [nova, p.id_produto_local]);
  await auditar(query, req.usuario, 'produto_local', p.id_produto_local, nova === 'INATIVO' ? 'INATIVACAO' : 'REATIVACAO');
  res.json({ ok: true, situacao: nova });
}));

// Excluir produto: só se nunca foi movimentado nem usado em pedido;
// com histórico, o produto é apenas inativado (RF03)
r.delete('/produtos/:id', somenteGestor, rota(async (req, res) => {
  const p = await produtoDaBiblioteca(req.params.id, req.usuario);
  const uso = await query(
    `SELECT (SELECT COUNT(*) FROM movimentacao_local WHERE id_produto_local = ?) +
            (SELECT COUNT(*) FROM item_pedido WHERE id_produto_local = ?) AS n`, [p.id_produto_local, p.id_produto_local]);
  if (Number(uso[0].n) > 0) throw new ErroHttp(409, 'Este produto já tem saldo, movimentação ou pedido e não pode ser excluído. Use "Inativar" para preservar o histórico.');
  await query('DELETE FROM produto_local WHERE id_produto_local = ?', [p.id_produto_local]);
  await auditar(query, req.usuario, 'produto_local', p.id_produto_local, 'EXCLUSAO', p.descricao);
  res.json({ ok: true });
}));

// Carga do saldo inicial da implantação (ajuste auditado, uma única vez por produto)
r.post('/produtos/:id/saldo-inicial', somenteGestor, rota(async (req, res) => {
  const p = await produtoDaBiblioteca(req.params.id, req.usuario);
  const qtd = Number((req.body || {}).quantidade);
  if (!Number.isFinite(qtd) || qtd <= 0) throw new ErroHttp(400, 'Informe uma quantidade maior que zero.');
  const mov = await query('SELECT COUNT(*) AS n FROM movimentacao_local WHERE id_produto_local = ?', [p.id_produto_local]);
  if (Number(mov[0].n) > 0) throw new ErroHttp(409, 'O saldo inicial só pode ser lançado antes de qualquer movimentação.');
  await transacao(async (q) => {
    await q(
      `INSERT INTO movimentacao_local (id_biblioteca, id_produto_local, tipo, quantidade, id_usuario, justificativa)
       VALUES (?, ?, 'AJUSTE', ?, ?, 'Saldo inicial da implantação')`,
      [req.usuario.id_biblioteca, p.id_produto_local, qtd, req.usuario.id_usuario]);
    await auditar(q, req.usuario, 'produto_local', p.id_produto_local, 'SALDO_INICIAL', `Quantidade: ${qtd}`);
  });
  res.json({ ok: true });
}));

module.exports = r;
