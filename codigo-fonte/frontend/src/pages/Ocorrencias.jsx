import React, { useEffect, useState } from 'react';
import { api, formatarData, NOME_PROBLEMA } from '../api.js';
import { Erro } from '../components/Layout.jsx';
import { ChipStatus } from '../components/LinhaDoTempo.jsx';

const SIT = { ABERTA: ['no', 'Aberta'], RESPONDIDA: ['pa', 'Respondida'], ENCERRADA: ['ok', 'Encerrada'] };
const EVENTO = { ABERTURA: 'Abertura', RESPOSTA: 'Resposta do Estoque Central', DECISAO: 'Decisão do Gestor Local', ENCERRAMENTO: 'Encerramento' };
const ChipSit = ({ s }) => <span className={`chip ${SIT[s][0]}`}>{SIT[s][1]}</span>;

// RF14, RF15, RF16 - Ocorrências pelo canal (UC06)
export default function Ocorrencias(props) {
  return props.param ? <DetalheOcorrencia {...props} id={props.param} /> : <ListaOcorrencias {...props} />;
}

function ListaOcorrencias({ usuario, irPara }) {
  const ec = usuario.perfil === 'ESTOQUE_CENTRAL';
  const [lista, setLista] = useState([]);
  const [situacao, setSituacao] = useState(ec ? 'ABERTA' : '');
  const [erro, setErro] = useState('');
  useEffect(() => { api(`/ocorrencias${situacao ? '?situacao=' + situacao : ''}`).then(setLista).catch((e) => setErro(e.message)); }, [situacao]);

  return (
    <>
      <button className="voltar" onClick={() => irPara('home')}>← Voltar ao início</button>
      <h2>Ocorrências</h2>
      {!ec && <p className="sub">Para abrir uma ocorrência, entre no pedido com recebimento confirmado e use "Abrir ocorrência".</p>}
      <Erro msg={erro} />
      <div className="ferramentas">
        {[['', 'Todas'], ['ABERTA', 'Abertas'], ['RESPONDIDA', 'Respondidas'], ['ENCERRADA', 'Encerradas']].map(([k, t]) =>
          <button key={k} className={`btn peq ${situacao === k ? 'p' : ''}`} onClick={() => setSituacao(k)}>{t}</button>)}
      </div>
      <div className="card">
        <table>
          <thead><tr><th>Número</th><th>Código do pedido</th>{ec && <th>Biblioteca</th>}<th>Aberta em</th><th>Situação</th></tr></thead>
          <tbody>
            {lista.length === 0 && <tr><td colSpan={5} style={{ color: '#6a7682' }}>Nenhuma ocorrência.</td></tr>}
            {lista.map((o) => (
              <tr key={o.id_ocorrencia} className="clicavel" onClick={() => irPara('ocorrencias', o.id_ocorrencia)}>
                <td><b>{o.numero}</b></td><td>{o.codigo_pedido}</td>{ec && <td>{o.biblioteca_nome}</td>}
                <td>{formatarData(o.data_abertura)}</td><td><ChipSit s={o.situacao} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function DetalheOcorrencia({ usuario, irPara, avisar, id }) {
  const ec = usuario.perfil === 'ESTOQUE_CENTRAL';
  const [o, setO] = useState(null);
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState('');

  useEffect(() => { api(`/ocorrencias/${id}`).then(setO).catch((e) => setErro(e.message)); }, [id]);

  async function enviar(caminho, campo, msg) {
    setErro('');
    if (!texto.trim()) { setErro('Preencha o texto.'); return; }
    try { setO(await api(`/ocorrencias/${id}/${caminho}`, { metodo: 'POST', corpo: { [campo]: texto } })); setTexto(''); avisar(msg); }
    catch (e) { setErro(e.message); }
  }

  if (!o) return <><button className="voltar" onClick={() => irPara('ocorrencias')}>← Voltar</button><Erro msg={erro} /></>;

  return (
    <>
      <button className="voltar" onClick={() => irPara('ocorrencias')}>← Voltar às ocorrências</button>
      <h2>Ocorrência {o.numero} <ChipSit s={o.situacao} /></h2>
      <Erro msg={erro} />
      <div className="info">
        <div><span>Código do pedido</span><b>{o.codigo_pedido}</b></div>
        <div><span>Biblioteca</span><b>{o.biblioteca_nome}</b></div>
        <div><span>Aberta por</span><b>{o.gestor_nome}</b></div>
        <div><span>Aberta em</span><b>{formatarData(o.data_abertura)}</b></div>
        {o.data_encerramento && <div><span>Encerrada em</span><b>{formatarData(o.data_encerramento)}</b></div>}
      </div>
      <div className="acoes-pedido">
        <button className="btn" onClick={() => irPara(ec ? 'canal' : 'pedidos', o.id_pedido)}>Ver pedido {o.codigo_pedido}</button>
        {o.trancado && <span className="chip cadeado">🔒 Reservado para auditoria</span>}
        {!ec && o.situacao !== 'ABERTA' && <button className="btn p" onClick={() => irPara('pedidos', { novo: true, ocorrencia: o })}>Fazer pedido de reposição</button>}
      </div>

      {o.relato && o.relato.tipo_problema && (
        <div className="alerta"><b>Relato na baixa: {NOME_PROBLEMA[o.relato.tipo_problema]}</b> – {o.relato.relato_problema}</div>
      )}

      <div className="card">
        <h3>Histórico da ocorrência</h3>
        <ul className="historico">
          {o.historico.map((h, n) => (
            <li key={n} className={h.perfil === 'ESTOQUE_CENTRAL' ? 'EC' : ''}>
              <small>{EVENTO[h.tipo_evento] || h.tipo_evento} · {h.usuario_nome} · {formatarData(h.data_hora)}</small>
              {h.conteudo}
            </li>
          ))}
        </ul>

        {ec && o.situacao !== 'ENCERRADA' && (
          <>
            <label>{o.situacao === 'RESPONDIDA' ? 'Complementar a resposta' : 'Resposta / providência do Estoque Central'}</label>
            <textarea className="in" rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} />
            <div className="acoes"><button className="btn p" onClick={() => enviar('responder', 'resposta', 'Resposta enviada pelo canal.')}>Enviar resposta</button></div>
          </>
        )}
        {!ec && o.situacao === 'ABERTA' && <p className="nota">Aguardando a resposta do Estoque Central.</p>}
        {!ec && o.situacao === 'RESPONDIDA' && (
          <>
            <label>Decisão final do Gestor Local</label>
            <textarea className="in" rows={3} placeholder="Ex.: reposição aceita; novo pedido de reposição enviado." value={texto} onChange={(e) => setTexto(e.target.value)} />
            <div className="acoes"><button className="btn g" onClick={() => enviar('encerrar', 'decisao', 'Ocorrência encerrada.')}>Registrar decisão e encerrar</button></div>
          </>
        )}
      </div>

      {o.reposicoes && o.reposicoes.length > 0 && (
        <div className="card">
          <h3>Pedidos de reposição</h3>
          {o.reposicoes.map((r) => (
            <div key={r.id_pedido} style={{ marginBottom: 6 }}>
              {ec ? <b>{r.protocolo}</b> : <button className="btn peq" onClick={() => irPara('pedidos', r.id_pedido)}>{r.protocolo}</button>} <ChipStatus s={r.situacao} />
            </div>
          ))}
        </div>
      )}
    </>
  );
}
