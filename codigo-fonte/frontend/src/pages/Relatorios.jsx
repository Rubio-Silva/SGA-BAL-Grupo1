import React, { useEffect, useState } from 'react';
import { api, NOME_CAT, fmtQtd } from '../api.js';
import { Erro } from '../components/Layout.jsx';

// RF_S6 - Relatório de consumo e movimentação por período, produto e categoria
export default function Relatorios({ irPara }) {
  const d = new Date();
  const ini = new Date(d.getFullYear(), d.getMonth(), 1);
  const iso = (x) => new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const [f, setF] = useState({ inicio: iso(ini), fim: iso(d), categoria: '' });
  const [r, setR] = useState(null);
  const [erro, setErro] = useState('');

  const carregar = () => {
    const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
    api(`/relatorios/movimentacao?${qs}`).then(setR).catch((e) => setErro(e.message));
  };
  useEffect(() => { carregar(); }, [f.inicio, f.fim, f.categoria]);

  return (
    <>
      <button className="voltar" onClick={() => irPara('home')}>← Voltar ao início</button>
      <h2>Relatório de consumo e movimentação</h2>
      <Erro msg={erro} />
      <div className="ferramentas">
        <span>de</span><input className="in" type="date" style={{ minWidth: 0 }} value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} />
        <span>até</span><input className="in" type="date" style={{ minWidth: 0 }} value={f.fim} onChange={(e) => setF({ ...f, fim: e.target.value })} />
        <select className="in" value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })}>
          <option value="">Copa e papelaria</option><option value="COPA">Copa</option><option value="PAPELARIA">Papelaria</option>
        </select>
        <button className="btn" style={{ marginLeft: 'auto' }} onClick={() => window.print()}>Imprimir</button>
      </div>
      {r && (
        <>
          <div className="kpis">
            <div className="kpi"><div className="v">{fmtQtd(r.totais.entradas)}</div><div className="t">Entradas no período</div></div>
            <div className="kpi"><div className="v">{fmtQtd(r.totais.saidas)}</div><div className="t">Saídas (consumo) no período</div></div>
            <div className="kpi"><div className="v">{r.totais.ajustes > 0 ? '+' : ''}{fmtQtd(r.totais.ajustes)}</div><div className="t">Ajustes no período</div></div>
          </div>
          <div className="card">
            <table>
              <thead><tr><th>Produto</th><th>Categoria</th><th>Medida</th><th>Saldo inicial</th><th>Entradas</th><th>Saídas</th><th>Ajustes</th><th>Saldo atual</th></tr></thead>
              <tbody>
                {r.itens.length === 0 && <tr><td colSpan={8} style={{ color: '#6a7682' }}>Nenhum produto.</td></tr>}
                {r.itens.map((x) => (
                  <tr key={x.id_produto_local} className={x.situacao === 'INATIVO' ? 'inativo' : ''}>
                    <td>{x.descricao}</td><td>{NOME_CAT[x.categoria]}</td><td>{x.unidade_medida}</td><td>{fmtQtd(x.saldo_inicial)}</td>
                    <td>{fmtQtd(x.entradas)}</td><td>{fmtQtd(x.saidas)}</td><td>{x.ajustes > 0 ? '+' : ''}{fmtQtd(x.ajustes)}</td><td><b>{fmtQtd(x.saldo_atual)}</b></td>
                  </tr>
                ))}
                <tr className="total"><td colSpan={3}>Total</td><td>{fmtQtd(r.totais.saldo_inicial)}</td><td>{fmtQtd(r.totais.entradas)}</td><td>{fmtQtd(r.totais.saidas)}</td><td>{fmtQtd(r.totais.ajustes)}</td><td></td></tr>
              </tbody>
            </table>
            <p className="nota">Saldo inicial = quantidade lançada na implantação do sistema (dentro do período escolhido). A biblioteca não compra nem recebe valores: o relatório mostra apenas quantidades.</p>
          </div>
        </>
      )}
    </>
  );
}
