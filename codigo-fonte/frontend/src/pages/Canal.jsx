import React, { useEffect, useState } from 'react';
import { api, formatarData, NOME_STATUS, NOME_SITUACAO_ITEM, NOME_CAT, fmtQtd } from '../api.js';
import { Erro } from '../components/Layout.jsx';
import LinhaDoTempo, { ChipStatus, Cadeado } from '../components/LinhaDoTempo.jsx';

const PROXIMA = { PEDIDO_FECHADO: 'PREPARANDO_PEDIDO', PREPARANDO_PEDIDO: 'PEDIDO_A_CAMINHO', PEDIDO_A_CAMINHO: 'PEDIDO_ENTREGUE' };

// RF_F2 - Canal de pedidos do Estoque Central (UC02 e UC05)
export default function Canal(props) {
  return props.param && typeof props.param !== 'object' ? <DetalheCanal {...props} id={props.param} /> : <ListaCanal {...props} inicial={props.param && props.param.status} />;
}

function ListaCanal({ irPara, inicial }) {
  const [lista, setLista] = useState([]);
  const [erro, setErro] = useState('');
  const [status, setStatus] = useState(inicial !== undefined && inicial !== null ? inicial : 'AGUARDANDO');
  const [busca, setBusca] = useState('');

  const carregar = () => {
    const qs = new URLSearchParams();
    if (status) qs.set('status', status);
    if (busca) qs.set('busca', busca);
    api(`/canal/pedidos?${qs}`).then(setLista).catch((e) => setErro(e.message));
  };
  useEffect(() => { carregar(); }, [status]);

  const abas = [['AGUARDANDO', 'Aguardando resposta'], ['ATENDIMENTO_TOTAL', 'Respondidos – total'], ['ATENDIMENTO_PARCIAL', 'Respondidos – parcial'], ['EM_ATENDIMENTO', 'Em atendimento'], ['', 'Todos']];
  return (
    <>
      <button className="voltar" onClick={() => irPara('home')}>← Voltar ao início</button>
      <h2>Canal de Pedidos – pedidos das bibliotecas</h2>
      <Erro msg={erro} />
      <div className="ferramentas">
        {abas.map(([k, t]) => <button key={k} className={`btn peq ${status === k ? 'p' : ''}`} onClick={() => setStatus(k)}>{t}</button>)}
        <input className="in" placeholder="Protocolo, código ou biblioteca..." value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && carregar()} style={{ marginLeft: 'auto' }} />
        <button className="btn" onClick={carregar}>Buscar</button>
      </div>
      <div className="card">
        <table>
          <thead><tr><th>Protocolo</th><th>Biblioteca</th><th>Enviado em</th><th>Prazo</th><th>Itens</th><th>Situação</th></tr></thead>
          <tbody>
            {lista.length === 0 && <tr><td colSpan={6} style={{ color: '#6a7682' }}>Nenhum pedido nesta situação.</td></tr>}
            {lista.map((p) => (
              <tr key={p.id_pedido} className="clicavel" onClick={() => irPara('canal', p.id_pedido)}>
                <td><b>{p.protocolo}</b>{p.codigo_pedido && <><br /><small>{p.codigo_pedido}</small></>}</td>
                <td>{p.biblioteca_nome}</td>
                <td>{formatarData(p.data_envio)}</td>
                <td>{['PEDIDO_ENVIADO', 'RESPOSTA_ATRASADA'].includes(p.situacao) ? formatarData(p.data_limite_resposta).slice(0, 10) : '—'}</td>
                <td>{p.itens}</td>
                <td><ChipStatus s={p.situacao} />{p.trancado && <span title="Reservado para auditoria"> 🔒</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function DetalheCanal({ irPara, avisar, id }) {
  const [p, setP] = useState(null);
  const [erro, setErro] = useState('');
  const [resp, setResp] = useState({});

  const carregar = () => api(`/canal/pedidos/${id}`).then((x) => {
    setP(x);
    setResp(Object.fromEntries(x.itens.map((i) => [i.id_item, { possui: true, qtd: String(i.qtd_solicitada) }])));
  }).catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, [id]);

  async function post(caminho, corpo, msg) {
    setErro('');
    try { setP(await api(`/canal/pedidos/${id}/${caminho}`, { metodo: 'POST', corpo })); avisar(msg); }
    catch (e) { setErro(e.message); }
  }

  if (!p) return <><button className="voltar" onClick={() => irPara('canal')}>← Voltar ao canal</button><Erro msg={erro} /></>;
  const aguardando = ['PEDIDO_ENVIADO', 'RESPOSTA_ATRASADA'].includes(p.situacao);
  const prox = PROXIMA[p.situacao];
  const respondido = p.itens.some((i) => i.situacao_item !== 'PENDENTE');

  function responder(e) {
    e.preventDefault();
    post('responder', { itens: p.itens.map((i) => ({ id_item: i.id_item, possui_produto: resp[i.id_item].possui, qtd_a_fornecer: resp[i.id_item].possui ? Number(resp[i.id_item].qtd) : 0 })) },
      'Resposta enviada à biblioteca pelo canal.');
  }

  return (
    <>
      <button className="voltar" onClick={() => irPara('canal')}>← Voltar ao canal</button>
      <h2>Pedido {p.codigo_pedido || p.protocolo} <ChipStatus s={p.situacao} /> <Cadeado pedido={p} /></h2>
      <Erro msg={erro} />
      <div className="info">
        <div><span>Biblioteca</span><b>{p.biblioteca_nome}</b></div>
        <div><span>Gestor Local</span><b>{p.gestor_nome}</b></div>
        <div><span>Protocolo</span><b>{p.protocolo}</b></div>
        <div><span>Enviado em</span><b>{formatarData(p.data_envio)}</b></div>
        {aguardando && <div><span>Responder até</span><b>{formatarData(p.data_limite_resposta).slice(0, 10)}</b></div>}
      </div>
      {p.situacao === 'RESPOSTA_ATRASADA' && <div className="alerta">⚠ O prazo de resposta deste pedido venceu. Responda o quanto antes.</div>}
      {['ATENDIMENTO_TOTAL', 'ATENDIMENTO_PARCIAL'].includes(p.situacao) && <div className="alerta">Resposta enviada. Aguardando o Gestor Local fechar o pedido para gerar o código.</div>}

      <div className="colunas">
        <div className="principal">
          {aguardando ? (
            <form className="card" onSubmit={responder}>
              <h3>Responder item por item</h3>
              <table>
                <thead><tr><th>Produto</th><th>Categoria</th><th>Solicitado</th><th>Possui o produto?</th><th>Quantidade a fornecer</th></tr></thead>
                <tbody>
                  {p.itens.map((i) => {
                    const r = resp[i.id_item] || { possui: true, qtd: '' };
                    const mudar = (v) => setResp({ ...resp, [i.id_item]: { ...r, ...v } });
                    return (
                      <tr key={i.id_item}>
                        <td>{i.descricao_produto} <small style={{ color: '#6a7682' }}>({i.unidade_medida})</small></td>
                        <td>{NOME_CAT[i.categoria]}</td>
                        <td>{fmtQtd(i.qtd_solicitada)}</td>
                        <td>
                          <label className="check" style={{ display: 'inline-flex', marginRight: 12 }}><input type="radio" checked={r.possui} onChange={() => mudar({ possui: true, qtd: String(i.qtd_solicitada) })} /> Sim</label>
                          <label className="check" style={{ display: 'inline-flex' }}><input type="radio" checked={!r.possui} onChange={() => mudar({ possui: false, qtd: '0' })} /> Não</label>
                        </td>
                        <td><input className="in peq" type="number" min="0" max={i.qtd_solicitada} disabled={!r.possui} value={r.qtd} onChange={(e) => mudar({ qtd: e.target.value })} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="nota">A situação de cada item (total, parcial ou indisponível) e a situação geral do pedido são calculadas automaticamente.</p>
              <div className="acoes"><button className="btn p">Enviar resposta</button></div>
            </form>
          ) : (
            <div className="card">
              <h3>Itens e resposta</h3>
              <table>
                <thead><tr><th>Produto</th><th>Categoria</th><th>Solicitado</th><th>A fornecer</th><th>Não atendida</th><th>Situação</th></tr></thead>
                <tbody>
                  {p.itens.map((i) => {
                    const [cor, nome] = NOME_SITUACAO_ITEM[i.situacao_item] || ['cz', i.situacao_item];
                    return <tr key={i.id_item}><td>{i.descricao_produto} <small style={{ color: '#6a7682' }}>({i.unidade_medida})</small></td><td>{NOME_CAT[i.categoria]}</td><td>{fmtQtd(i.qtd_solicitada)}</td><td>{respondido ? fmtQtd(i.qtd_a_fornecer) : '—'}</td><td>{respondido ? fmtQtd(i.qtd_solicitada - i.qtd_a_fornecer) : '—'}</td><td><span className={`chip ${cor}`}>{nome}</span></td></tr>;
                  })}
                </tbody>
              </table>
            </div>
          )}

          {prox && (
            <div className="card">
              <h3>Atualizar linha do tempo</h3>
              <p>Situação atual: <ChipStatus s={p.situacao} /></p>
              <button className="btn p" onClick={() => post('avancar', {}, `Linha do tempo atualizada: ${NOME_STATUS[prox]}.`)}>Avançar para "{NOME_STATUS[prox]}"</button>
            </div>
          )}
          {p.recebimento && <div className="card"><h3>Recebimento</h3><p>Confirmado pela biblioteca em {formatarData(p.recebimento.data_hora_confirmacao)}.</p></div>}
        </div>
        <div className="lado card">
          <h3>Linha do tempo</h3>
          <LinhaDoTempo pedido={p} />
        </div>
      </div>
    </>
  );
}
