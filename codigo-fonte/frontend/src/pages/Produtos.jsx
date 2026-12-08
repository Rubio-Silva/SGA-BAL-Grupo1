import React, { useEffect, useState } from 'react';
import { api, formatarData, mascara, semAcento } from '../api.js';
import { Modal, Erro } from '../components/Layout.jsx';
import SelectUnidade from '../components/Unidade.jsx';

const NOME_CAT = { COPA: 'Copa', PAPELARIA: 'Papelaria' };
const VAZIO = { descricao: '', categoria: 'PAPELARIA', unidade_medida: '' };

// RF_B2 - Gerenciar produtos locais (UC08) + carga do saldo inicial (2.3.2)
export default function Produtos({ usuario, irPara, avisar }) {
  const gestor = usuario.perfil === 'GESTOR_LOCAL';
  const [lista, setLista] = useState([]);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');
  const [cat, setCat] = useState('');
  const [mostrarInativos, setMostrarInativos] = useState(false);
  const [faixa, setFaixa] = useState('');       // filtro por saldo
  const [form, setForm] = useState(null);       // {id?, descricao, categoria, unidade_medida}
  const [saldo, setSaldo] = useState(null);     // {produto, quantidade}
  const [erroModal, setErroModal] = useState('');

  const carregar = () => api('/produtos').then(setLista).catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, []);

  const filtrados = lista.filter((p) =>
    (mostrarInativos || p.situacao === 'ATIVO') &&
    (!cat || p.categoria === cat) &&
    (!faixa || (faixa === 'zero' ? p.saldo_atual === 0 : faixa === 'baixo' ? p.saldo_atual <= 5 : p.saldo_atual > 5)) &&
    semAcento(p.descricao).includes(semAcento(busca)));

  async function salvarProduto(e) {
    e.preventDefault(); setErroModal('');
    try {
      const corpo = { descricao: form.descricao, categoria: form.categoria, unidade_medida: form.unidade_medida };
      if (form.id) await api(`/produtos/${form.id}`, { metodo: 'PUT', corpo });
      else await api('/produtos', { metodo: 'POST', corpo });
      setForm(null); avisar(form.id ? 'Produto atualizado.' : 'Produto cadastrado.'); carregar();
    } catch (e2) { setErroModal(e2.message); }
  }

  async function alternar(p) {
    const acao = p.situacao === 'ATIVO' ? 'inativar' : 'reativar';
    if (acao === 'inativar' && !window.confirm(`Inativar "${p.descricao}"? O histórico é mantido.`)) return;
    try { await api(`/produtos/${p.id_produto_local}/situacao`, { metodo: 'PATCH', corpo: { acao } }); avisar(acao === 'inativar' ? 'Produto inativado.' : 'Produto reativado.'); carregar(); }
    catch (e) { setErro(e.message); }
  }

  async function excluir(p) {
    if (!window.confirm(`Excluir definitivamente "${p.descricao}"?`)) return;
    setErro('');
    try { await api(`/produtos/${p.id_produto_local}`, { metodo: 'DELETE' }); avisar('Produto excluído.'); carregar(); }
    catch (e) { setErro(e.message); }
  }

  async function salvarSaldo(e) {
    e.preventDefault(); setErroModal('');
    try {
      await api(`/produtos/${saldo.produto.id_produto_local}/saldo-inicial`, { metodo: 'POST', corpo: { quantidade: Number(saldo.quantidade) } });
      setSaldo(null); avisar('Saldo inicial lançado e registrado na auditoria.'); carregar();
    } catch (e2) { setErroModal(e2.message); }
  }

  return (
    <>
      <button className="voltar" onClick={() => irPara('home')}>← Voltar ao início</button>
      <h2>Posição do estoque – copa e papelaria</h2>
      <Erro msg={erro} />

      <div className="ferramentas">
        <input className="in" placeholder="Pesquisar produto..." value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select className="in" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">Todas as categorias</option>
          <option value="COPA">Copa</option>
          <option value="PAPELARIA">Papelaria</option>
        </select>
        <select className="in" value={faixa} onChange={(e) => setFaixa(e.target.value)}>
          <option value="">Qualquer saldo</option>
          <option value="baixo">Saldo baixo (até 5)</option>
          <option value="zero">Sem saldo</option>
          <option value="normal">Saldo acima de 5</option>
        </select>
        <label className="check" style={{ margin: 0 }}>
          <input type="checkbox" checked={mostrarInativos} onChange={(e) => setMostrarInativos(e.target.checked)} /> Mostrar inativos
        </label>
        {gestor && <button className="btn p" style={{ marginLeft: 'auto' }} onClick={() => { setErroModal(''); setForm({ ...VAZIO }); }}>+ Novo produto</button>}
      </div>

      <div className="card">
        <table>
          <thead>
            <tr><th>Produto</th><th>Categoria</th><th>Medida</th><th>Saldo</th><th>Situação</th><th>Última movimentação</th>{gestor && <th>Ações</th>}</tr>
          </thead>
          <tbody>
            {filtrados.length === 0 && <tr><td colSpan={7} style={{ color: '#6a7682' }}>Nenhum produto encontrado.</td></tr>}
            {filtrados.map((p) => (
              <tr key={p.id_produto_local} className={p.situacao === 'INATIVO' ? 'inativo' : ''}>
                <td>{p.descricao}</td>
                <td>{NOME_CAT[p.categoria]}</td>
                <td>{p.unidade_medida}</td>
                <td><b>{p.saldo_atual}</b></td>
                <td><span className={`chip ${p.situacao === 'ATIVO' ? 'ok' : 'cz'}`}>{p.situacao === 'ATIVO' ? 'Ativo' : 'Inativo'}</span></td>
                <td>{p.ultima_movimentacao ? formatarData(p.ultima_movimentacao) : '—'}</td>
                {gestor && (
                  <td>
                    <button className="btn peq" onClick={() => { setErroModal(''); setForm({ id: p.id_produto_local, descricao: p.descricao, categoria: p.categoria, unidade_medida: p.unidade_medida }); }}>Alterar</button>
                    {p.movimentacoes === 0 && p.situacao === 'ATIVO' && (
                      <button className="btn peq" onClick={() => { setErroModal(''); setSaldo({ produto: p, quantidade: '' }); }}>Saldo inicial</button>
                    )}
                    <button className={`btn peq ${p.situacao === 'ATIVO' ? 'r' : ''}`} onClick={() => alternar(p)}>{p.situacao === 'ATIVO' ? 'Inativar' : 'Reativar'}</button>
                    {p.pode_excluir && <button className="btn peq r" onClick={() => excluir(p)}>Excluir</button>}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nota">Somente produtos de copa e papelaria (RN18). O botão Excluir só aparece para produtos sem movimentação e sem pedido, e a exclusão é definitiva. Produto com histórico é inativado, e pode ser reativado depois.</p>

      {form && (
        <Modal titulo={form.id ? 'Alterar produto' : 'Novo produto'} onFechar={() => setForm(null)}>
          <form onSubmit={salvarProduto}>
            <label>Descrição</label>
            <input className="in" maxLength={150} value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} autoFocus />
            <div className="linha">
              <div>
                <label>Categoria</label>
                <select className="in" value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value })}>
                  <option value="PAPELARIA">Papelaria</option>
                  <option value="COPA">Copa</option>
                </select>
              </div>
              <div>
                <label>Medida (como o produto vem)</label>
                <SelectUnidade value={form.unidade_medida} onChange={(v) => setForm({ ...form, unidade_medida: v })} />
              </div>
            </div>
            {!form.id && <p className="nota">O produto é criado com saldo zero. Use "Saldo inicial" para lançar a contagem da implantação.</p>}
            <Erro msg={erroModal} />
            <div className="acoes"><button className="btn p">Salvar</button><button type="button" className="btn" onClick={() => setForm(null)}>Cancelar</button></div>
          </form>
        </Modal>
      )}

      {saldo && (
        <Modal titulo="Carga do saldo inicial" onFechar={() => setSaldo(null)}>
          <form onSubmit={salvarSaldo}>
            <p>Produto: <b>{saldo.produto.descricao}</b> ({saldo.produto.unidade_medida})</p>
            <label>Quantidade encontrada na contagem física</label>
            <input className="in" inputMode="numeric" placeholder="Somente números" value={saldo.quantidade} onChange={(e) => setSaldo({ ...saldo, quantidade: mascara.inteiro(e.target.value) })} autoFocus />
            <p className="nota">Será lançado como ajuste com a justificativa “Saldo inicial da implantação” e registrado na auditoria. Só é possível antes de qualquer movimentação do produto.</p>
            <Erro msg={erroModal} />
            <div className="acoes"><button className="btn p">Lançar saldo inicial</button><button type="button" className="btn" onClick={() => setSaldo(null)}>Cancelar</button></div>
          </form>
        </Modal>
      )}
    </>
  );
}
