import React, { useEffect, useState } from 'react';
import { api, formatarData, NOME_PERFIL } from '../api.js';
import { Erro } from '../components/Layout.jsx';

const ENTIDADES = { pedido: 'Pedidos', recebimento: 'Recebimentos', ocorrencia: 'Ocorrências', movimentacao_local: 'Movimentações', produto_local: 'Produtos', usuario: 'Usuários' };

// RF18 - Histórico e auditoria das ações da biblioteca
export default function Auditoria({ irPara }) {
  const [f, setF] = useState({ entidade: '', inicio: '', fim: '' });
  const [lista, setLista] = useState([]);
  const [erro, setErro] = useState('');
  useEffect(() => {
    const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
    api(`/auditoria${qs ? '?' + qs : ''}`).then(setLista).catch((e) => setErro(e.message));
  }, [f.entidade, f.inicio, f.fim]);

  return (
    <>
      <button className="voltar" onClick={() => irPara('home')}>← Voltar ao início</button>
      <h2>Histórico e auditoria</h2>
      <p className="sub">Registro de quem fez o quê e quando. Os registros não podem ser alterados.</p>
      <Erro msg={erro} />
      <div className="ferramentas">
        <select className="in" value={f.entidade} onChange={(e) => setF({ ...f, entidade: e.target.value })}>
          <option value="">Todas as áreas</option>
          {Object.entries(ENTIDADES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <span>de</span><input className="in" type="date" style={{ minWidth: 0 }} value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} />
        <span>até</span><input className="in" type="date" style={{ minWidth: 0 }} value={f.fim} onChange={(e) => setF({ ...f, fim: e.target.value })} />
      </div>
      <div className="card">
        <table>
          <thead><tr><th>Data</th><th>Usuário</th><th>Área</th><th>Ação</th><th>Detalhe</th></tr></thead>
          <tbody>
            {lista.length === 0 && <tr><td colSpan={5} style={{ color: '#6a7682' }}>Nenhum registro.</td></tr>}
            {lista.map((a) => (
              <tr key={a.id_auditoria}>
                <td>{formatarData(a.data_hora)}</td>
                <td>{a.usuario_nome ? `${a.usuario_nome} (${NOME_PERFIL[a.perfil] || a.perfil})` : 'Sistema'}</td>
                <td>{ENTIDADES[a.entidade] || a.entidade}</td>
                <td>{String(a.acao).replace(/_/g, ' ').toLowerCase()}</td>
                <td>{a.justificativa || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
