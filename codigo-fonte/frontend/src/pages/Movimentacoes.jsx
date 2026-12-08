import React, { useEffect, useState } from 'react';
import { api, pode, formatarData, NOME_CAT, fmtQtd } from '../api.js';
import { Modal, Erro } from '../components/Layout.jsx';

const TIPO = { ENTRADA: ['ok', 'Entrada'], SAIDA: ['no', 'Saída'], AJUSTE: ['pa', 'Ajuste'] };

// RF17 - Saídas e ajustes; RF_S4 - Histórico de movimentações
export default function Movimentacoes({ usuario, irPara, avisar }) {
  const gestor = usuario.perfil === 'GESTOR_LOCAL';
  const [produtos, setProdutos] = useState([]);
  const [lista, setLista] = useState([]);
  const [f, setF] = useState({ produto: '', tipo: '', inicio: '', fim: '' });
  const [form, setForm] = useState(null); // {tipo:'saida'|'ajuste', ...}
  const [erro, setErro] = useState('');
  const [erroModal, setErroModal] = useState('');

  const carregarProdutos = () => api('/produtos').then((l) => setProdutos(l.filter((p) => p.situacao === 'ATIVO'))).catch((e) => setErro(e.message));
  const carregar = () => {
    const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
    api(`/movimentacoes${qs ? '?' + qs : ''}`).then(setLista).catch((e) => setErro(e.message));
  };
  useEffect(() => { carregarProdutos(); }, []);
  useEffect(() => { carregar(); }, [f.produto, f.tipo, f.inicio, f.fim]);

  const prod = form && produtos.find((p) => String(p.id_produto_local) === String(form.id_produto_local));

  async function salvar(e) {
    e.preventDefault(); setErroModal('');
    try {
      if (form.tipo === 'saida') {
        await api('/movimentacoes/saida', { metodo: 'POST', corpo: { id_produto_local: Number(form.id_produto_local), quantidade: Number(form.quantidade), destino: form.destino, justificativa: form.justificativa } });
        avisar('Saída registrada.');
      } else {
        const q = Number(form.quantidade) * (form.sinal === '-' ? -1 : 1);
        await api('/movimentacoes/ajuste', { metodo: 'POST', corpo: { id_produto_local: Number(form.id_produto_local), quantidade: q, justificativa: form.justificativa } });
        avisar('Ajuste registrado na auditoria.');
      }
      setForm(null); carregar(); carregarProdutos();
    } catch (e2) { setErroModal(e2.message); }
  }

  return (
    <>
      <button className="voltar" onClick={() => irPara('home')}>← Voltar ao início</button>
      <h2>Saídas e movimentações do estoque</h2>
      <Erro msg={erro} />
      <div className="acoes-pedido">
        {pode(usuario, 'REGISTRAR_SAIDA') && <button className="btn p" onClick={() => { setErroModal(''); setForm({ tipo: 'saida', id_produto_local: '', quantidade: '', destino: '', justificativa: '' }); }}>↘ Registrar saída</button>}
        {gestor && <button className="btn" onClick={() => { setErroModal(''); setForm({ tipo: 'ajuste', id_produto_local: '', quantidade: '', sinal: '-', justificativa: '' }); }}>Ajustar saldo</button>}
      </div>

      <div className="ferramentas">
        <select className="in" value={f.produto} onChange={(e) => setF({ ...f, produto: e.target.value })}>
          <option value="">Todos os produtos</option>
          {produtos.map((p) => <option key={p.id_produto_local} value={p.id_produto_local}>{p.descricao}</option>)}
        </select>
        <select className="in" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })} style={{ minWidth: 150 }}>
          <option value="">Todos os tipos</option>
          {Object.entries(TIPO).map(([k, [, t]]) => <option key={k} value={k}>{t}</option>)}
        </select>
        <span>de</span><input className="in" type="date" style={{ minWidth: 0 }} value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} />
        <span>até</span><input className="in" type="date" style={{ minWidth: 0 }} value={f.fim} onChange={(e) => setF({ ...f, fim: e.target.value })} />
      </div>

      <div className="card">
        <table>
          <thead><tr><th>Data</th><th>Tipo</th><th>Produto</th><th>Quantidade</th><th>Destino / justificativa</th><th>Responsável</th></tr></thead>
          <tbody>
            {lista.length === 0 && <tr><td colSpan={6} style={{ color: '#6a7682' }}>Nenhuma movimentação encontrada.</td></tr>}
            {lista.map((m) => {
              const [cor, t] = m.tipo === 'AJUSTE' && m.justificativa === 'Saldo inicial da implantação' ? ['bl', 'Saldo inicial'] : (TIPO[m.tipo] || ['cz', m.tipo]);
              return (
                <tr key={m.id_movimentacao}>
                  <td>{formatarData(m.data_hora)}</td><td><span className={`chip ${cor}`}>{t}</span></td>
                  <td>{m.produto} <small style={{ color: '#6a7682' }}>({m.unidade_medida})</small></td>
                  <td>{m.tipo === 'SAIDA' ? '-' : m.quantidade > 0 ? '+' : ''}{fmtQtd(m.quantidade)}</td>
                  <td>{[m.destino, m.justificativa].filter(Boolean).join(' – ') || '—'}</td>
                  <td>{m.usuario_nome}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {form && (
        <Modal titulo={form.tipo === 'saida' ? 'Registrar saída' : 'Ajustar saldo'} onFechar={() => setForm(null)}>
          <form onSubmit={salvar}>
            <label>Produto</label>
            <select className="in" value={form.id_produto_local} onChange={(e) => setForm({ ...form, id_produto_local: e.target.value })}>
              <option value="">Selecione...</option>
              {produtos.map((p) => <option key={p.id_produto_local} value={p.id_produto_local}>{p.descricao} – {NOME_CAT[p.categoria]} (saldo {fmtQtd(p.saldo_atual)})</option>)}
            </select>
            {prod && <p className="nota">Saldo atual: <b>{fmtQtd(prod.saldo_atual)} {prod.unidade_medida}</b></p>}
            {form.tipo === 'ajuste' && (
              <>
                <label>Tipo do ajuste</label>
                <select className="in" value={form.sinal} onChange={(e) => setForm({ ...form, sinal: e.target.value })}>
                  <option value="-">Diminuir saldo (perda, avaria, contagem menor)</option>
                  <option value="+">Aumentar saldo (contagem maior)</option>
                </select>
              </>
            )}
            <label>Quantidade</label>
            <input className="in" type="number" min="1" step="1" value={form.quantidade} onChange={(e) => setForm({ ...form, quantidade: e.target.value })} />
            {form.tipo === 'saida' && <><label>Destino / setor</label><input className="in" maxLength={150} placeholder="Ex.: Copa, Recepção, Sala de leitura" value={form.destino} onChange={(e) => setForm({ ...form, destino: e.target.value })} /></>}
            <label>{form.tipo === 'saida' ? 'Observação (opcional)' : 'Justificativa (obrigatória)'}</label>
            <input className="in" maxLength={255} value={form.justificativa} onChange={(e) => setForm({ ...form, justificativa: e.target.value })} />
            <Erro msg={erroModal} />
            <div className="acoes"><button className="btn p">Salvar</button><button type="button" className="btn" onClick={() => setForm(null)}>Cancelar</button></div>
          </form>
        </Modal>
      )}
    </>
  );
}
