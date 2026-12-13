import React, { useEffect, useState } from 'react';
import { api, pode, mascara, semAcento, formatarData, NOME_STATUS, NOME_SITUACAO_ITEM, NOME_PROBLEMA, NOME_CAT, PODE_ALTERAR, hoje, agoraHora, fmtQtd } from '../api.js';
import { Modal, Erro } from '../components/Layout.jsx';
import SelectUnidade from '../components/Unidade.jsx';
import LinhaDoTempo, { ChipStatus, Cadeado } from '../components/LinhaDoTempo.jsx';

const FILTRO_GESTOR = ['PEDIDO_ENVIADO', 'RESPOSTA_ATRASADA', 'ATENDIMENTO_TOTAL', 'ATENDIMENTO_PARCIAL', 'NAO_ATENDIDO', 'PEDIDO_FECHADO',
  'PREPARANDO_PEDIDO', 'PEDIDO_A_CAMINHO', 'PEDIDO_ENTREGUE', 'RECEBIMENTO_CONFIRMADO', 'CANCELADO'];
const RESPONDIDOS = ['ATENDIMENTO_TOTAL', 'ATENDIMENTO_PARCIAL', 'NAO_ATENDIDO', 'PEDIDO_FECHADO', 'PREPARANDO_PEDIDO', 'PEDIDO_A_CAMINHO', 'PEDIDO_ENTREGUE', 'RECEBIMENTO_CONFIRMADO'];
const FILTRO_FUNC = ['PEDIDO_FECHADO', 'PREPARANDO_PEDIDO', 'PEDIDO_A_CAMINHO', 'PEDIDO_ENTREGUE', 'RECEBIMENTO_CONFIRMADO'];

// Módulo de pedidos: lista/histórico, novo pedido e detalhe
// param: undefined = lista | 'novo' | {novo: true, ocorrencia} | número do pedido
export default function Pedidos(props) {
  const { param } = props;
  if (param === 'novo' || (param && param.novo)) return <FormPedido {...props} ocorrencia={param.ocorrencia} />;
  if (param) return <DetalhePedido {...props} id={param} />;
  return <ListaPedidos {...props} />;
}

// RF_S1, RF_S2, RF_S3 - Consultar pedidos e histórico com filtros
function ListaPedidos({ usuario, irPara }) {
  const gestor = usuario.perfil === 'GESTOR_LOCAL';
  const [lista, setLista] = useState([]);
  const [erro, setErro] = useState('');
  const [f, setF] = useState({ status: '', inicio: '', fim: '', busca: '' });

  const carregar = () => {
    const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
    api(`/pedidos${qs ? '?' + qs : ''}`).then(setLista).catch((e) => setErro(e.message));
  };
  useEffect(() => { carregar(); }, [f.status, f.inicio, f.fim]);

  return (
    <>
      <button className="voltar" onClick={() => irPara('home')}>← Voltar ao início</button>
      <h2>{gestor ? 'Pedidos ao Estoque Central' : 'Entregas da biblioteca'}
        {gestor && <button className="btn p" style={{ marginLeft: 'auto', fontSize: 14 }} onClick={() => irPara('pedidos', 'novo')}>+ Novo pedido</button>}</h2>
      {!gestor && <p className="sub">Pedidos já fechados com o Estoque Central: acompanhe a linha do tempo e confirme o recebimento.</p>}
      <Erro msg={erro} />
      <div className="ferramentas">
        <input className="in" placeholder="Protocolo ou código..." value={f.busca} onChange={(e) => setF({ ...f, busca: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && carregar()} />
        <select className="in" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
          <option value="">Todos os status</option>
          {(gestor ? FILTRO_GESTOR : FILTRO_FUNC).map((s) => <option key={s} value={s}>{NOME_STATUS[s]}</option>)}
        </select>
        <span>de</span><input className="in" type="date" style={{ minWidth: 0 }} value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} />
        <span>até</span><input className="in" type="date" style={{ minWidth: 0 }} value={f.fim} onChange={(e) => setF({ ...f, fim: e.target.value })} />
        <button className="btn" onClick={carregar}>Buscar</button>
      </div>
      <div className="card">
        <table>
          <thead><tr><th>Protocolo</th><th>Código do pedido</th><th>Enviado em</th><th>Itens</th>{gestor && <><th>Solic.</th><th>A forn.</th><th>Não at.</th></>}<th>Receb.</th><th>Situação</th>{gestor && <th>Prazo de resposta</th>}</tr></thead>
          <tbody>
            {lista.length === 0 && <tr><td colSpan={11} style={{ color: '#6a7682' }}>Nenhum pedido encontrado.</td></tr>}
            {lista.map((p) => (
              <tr key={p.id_pedido} className="clicavel" onClick={() => irPara('pedidos', p.id_pedido)}>
                <td><b>{p.protocolo}</b></td>
                <td>{p.codigo_pedido || '—'}</td>
                <td>{formatarData(p.data_envio)}</td>
                <td>{p.itens}</td>
                {gestor && <><td>{fmtQtd(p.qtd_solicitada)}</td><td>{RESPONDIDOS.includes(p.situacao) ? fmtQtd(p.qtd_a_fornecer) : '—'}</td><td>{RESPONDIDOS.includes(p.situacao) ? fmtQtd(p.qtd_solicitada - p.qtd_a_fornecer) : '—'}</td></>}
                <td>{p.situacao === 'RECEBIMENTO_CONFIRMADO' ? fmtQtd(p.qtd_recebida) : '—'}</td>
                <td><ChipStatus s={p.situacao} />{p.trancado && <span title="Reservado para auditoria"> 🔒</span>}</td>
                {gestor && <td>{['PEDIDO_ENVIADO', 'RESPOSTA_ATRASADA'].includes(p.situacao) ? formatarData(p.data_limite_resposta).slice(0, 10) : '—'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

const ITEM_VAZIO = { descricao_produto: '', categoria: 'PAPELARIA', unidade_medida: '', qtd_solicitada: '' };

// RF04 - Novo pedido (item a item) e RF07 - alterar itens
function FormPedido({ irPara, avisar, ocorrencia, pedido, onSalvo, onCancelar }) {
  const [itens, setItens] = useState(pedido ? pedido.itens.map((i) => ({ descricao_produto: i.descricao_produto, categoria: i.categoria, unidade_medida: i.unidade_medida, qtd_solicitada: i.qtd_solicitada })) : [{ ...ITEM_VAZIO }]);
  const [produtos, setProdutos] = useState([]);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => { api('/produtos').then((l) => setProdutos(l.filter((p) => p.situacao === 'ATIVO'))).catch(() => {}); }, []);

  const mudar = (n, campo, valor) => {
    const novo = itens.map((i, k) => (k === n ? { ...i, [campo]: valor } : i));
    // Ao escolher um produto já cadastrado no estoque, preenche categoria e unidade
    if (campo === 'descricao_produto') {
      const p = produtos.find((x) => semAcento(x.descricao) === semAcento(valor));
      if (p) novo[n] = { ...novo[n], categoria: p.categoria, unidade_medida: p.unidade_medida };
    }
    setItens(novo);
  };
  const saldoBaixo = () => {
    const ja = itens.map((i) => i.descricao_produto.toLowerCase());
    const novos = produtos.filter((p) => p.saldo_atual <= 5 && !ja.includes(p.descricao.toLowerCase()))
      .map((p) => ({ descricao_produto: p.descricao, categoria: p.categoria, unidade_medida: p.unidade_medida, qtd_solicitada: '' }));
    setItens([...itens.filter((i) => i.descricao_produto.trim()), ...novos].length ? [...itens.filter((i) => i.descricao_produto.trim()), ...novos] : [{ ...ITEM_VAZIO }]);
  };

  async function enviar(e) {
    e.preventDefault(); setErro(''); setEnviando(true);
    const corpo = { itens: itens.map((i) => ({ ...i, qtd_solicitada: Number(i.qtd_solicitada) })) };
    try {
      if (pedido) {
        const p = await api(`/pedidos/${pedido.id_pedido}/itens`, { metodo: 'PUT', corpo });
        avisar('Pedido alterado e reenviado ao Estoque Central.'); onSalvo(p);
      } else {
        if (ocorrencia) corpo.id_ocorrencia = ocorrencia.id_ocorrencia;
        const p = await api('/pedidos', { metodo: 'POST', corpo });
        avisar(`Pedido enviado. Protocolo ${p.protocolo}.`); irPara('pedidos', p.id_pedido);
      }
    } catch (e2) { setErro(e2.message); }
    setEnviando(false);
  }

  return (
    <>
      {!pedido && <button className="voltar" onClick={() => (ocorrencia ? irPara('ocorrencias', ocorrencia.id_ocorrencia) : irPara('pedidos'))}>← Voltar</button>}
      <h2>{pedido ? `Alterar itens do pedido ${pedido.protocolo}` : 'Novo pedido ao Estoque Central'}</h2>
      {ocorrencia && <div className="alerta">Pedido de reposição referente à ocorrência <b>{ocorrencia.numero}</b> (pedido {ocorrencia.codigo_pedido}).</div>}
      {pedido && <div className="alerta">Ao salvar, o pedido volta para "Pedido enviado" e o Estoque Central precisa responder de novo. O protocolo é mantido.</div>}
      <form className="card" onSubmit={enviar}>
        <p className="nota" style={{ marginTop: 0 }}>Somente produtos de copa e papelaria. Digite o produto e a quantidade; o Estoque Central responde item por item.</p>
        <datalist id="produtos-locais">{produtos.map((p) => <option key={p.id_produto_local} value={p.descricao} />)}</datalist>
        <table>
          <thead><tr><th>Produto</th><th style={{ width: 140 }}>Categoria</th><th style={{ width: 140 }}>Medida</th><th style={{ width: 110 }}>Quantidade</th><th style={{ width: 40 }}></th></tr></thead>
          <tbody>
            {itens.map((i, n) => (
              <tr key={n}>
                <td><input className="in" list="produtos-locais" placeholder="Ex.: Papel sulfite A4" value={i.descricao_produto} onChange={(e) => mudar(n, 'descricao_produto', e.target.value)} /></td>
                <td><select className="in" value={i.categoria} onChange={(e) => mudar(n, 'categoria', e.target.value)}><option value="PAPELARIA">Papelaria</option><option value="COPA">Copa</option></select></td>
                <td><SelectUnidade value={i.unidade_medida} onChange={(v) => mudar(n, 'unidade_medida', v)} /></td>
                <td><input className="in" type="number" min="1" step="1" value={i.qtd_solicitada} onChange={(e) => mudar(n, 'qtd_solicitada', e.target.value)} /></td>
                <td>{itens.length > 1 && <button type="button" className="btn r peq" title="Remover item" onClick={() => setItens(itens.filter((_, k) => k !== n))}>×</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ marginTop: 10 }}>
          <button type="button" className="btn peq" onClick={() => setItens([...itens, { ...ITEM_VAZIO }])}>+ Adicionar item</button>
          {!pedido && <button type="button" className="btn peq" onClick={saldoBaixo}>+ Incluir produtos com saldo baixo</button>}
        </div>
        <Erro msg={erro} />
        <div className="acoes" style={{ marginTop: 16 }}>
          <button className="btn p" disabled={enviando}>{pedido ? 'Salvar e reenviar' : 'Enviar pedido'}</button>
          <button type="button" className="btn" onClick={() => (pedido ? onCancelar() : irPara('pedidos'))}>Cancelar</button>
        </div>
      </form>
    </>
  );
}

// Detalhe do pedido: Gestor (RF07, RF08, RF19, UC04) e Funcionário (RF10, RF11, RF12, RF13)
function DetalhePedido({ usuario, irPara, avisar, id }) {
  const gestor = usuario.perfil === 'GESTOR_LOCAL';
  const [p, setP] = useState(null);
  const [erro, setErro] = useState('');
  const [modal, setModal] = useState(null); // 'cancelar' | 'fechar' | 'ocorrencia' | 'analise'
  const [alterando, setAlterando] = useState(false);

  const carregar = () => api(`/pedidos/${id}`).then(setP).catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, [id]);

  async function acao(caminho, corpo, msg) {
    setErro('');
    try { setP(await api(`/pedidos/${id}/${caminho}`, { metodo: 'POST', corpo })); setModal(null); avisar(msg); return true; }
    catch (e) { setErro(e.message); return false; }
  }

  if (!p) return <><button className="voltar" onClick={() => irPara('pedidos')}>← Voltar aos pedidos</button><Erro msg={erro} /></>;
  if (alterando) return <FormPedido usuario={usuario} irPara={irPara} avisar={avisar} pedido={p} onSalvo={(n) => { setP(n); setAlterando(false); }} onCancelar={() => setAlterando(false)} />;

  const s = p.situacao;
  const podeBaixa = pode(usuario, 'DAR_BAIXA') && ['PEDIDO_A_CAMINHO', 'PEDIDO_ENTREGUE'].includes(s);
  const mostraTimeline = gestor || pode(usuario, 'VER_LINHA_DO_TEMPO');
  const respondido = p.itens.some((i) => i.situacao_item !== 'PENDENTE');
  const relatoPendente = !p.trancado && p.recebimento && p.recebimento.possui_problema && !p.relato_analisado && p.ocorrencias.length === 0;

  return (
    <>
      <button className="voltar" onClick={() => irPara('pedidos')}>← Voltar aos pedidos</button>
      <h2>Pedido {p.codigo_pedido || p.protocolo} <ChipStatus s={s} /> <Cadeado pedido={p} /></h2>
      {!podeBaixa && <Erro msg={erro} />}
      {p.trancado && <div className="alerta trancado">🔒 Processo encerrado em {formatarData(p.data_trancamento)}. Registro reservado para auditoria.</div>}

      <div className="info">
        <div><span>Protocolo</span><b>{p.protocolo}</b></div>
        <div><span>Código do pedido</span><b>{p.codigo_pedido || 'Gerado no fechamento'}</b></div>
        <div><span>Enviado em</span><b>{formatarData(p.data_envio)}</b></div>
        {['PEDIDO_ENVIADO', 'RESPOSTA_ATRASADA'].includes(s) && <div><span>Prazo de resposta</span><b>{formatarData(p.data_limite_resposta).slice(0, 10)}</b></div>}
        {p.data_fechamento && <div><span>Fechado em</span><b>{formatarData(p.data_fechamento)}</b></div>}
        <div><span>Solicitado por</span><b>{p.gestor_nome}</b></div>
      </div>

      {gestor && !p.trancado && (
        <div className="acoes-pedido">
          {s === 'RESPOSTA_ATRASADA' && <button className="btn p" onClick={() => acao('lembrete', {}, 'Lembrete reenviado ao Estoque Central.')}>Reenviar lembrete</button>}
          {['ATENDIMENTO_TOTAL', 'ATENDIMENTO_PARCIAL'].includes(s) && <button className="btn g" onClick={() => setModal('fechar')}>Fechar pedido</button>}
          {PODE_ALTERAR.includes(s) && <button className="btn" onClick={() => setAlterando(true)}>Alterar itens</button>}
          {PODE_ALTERAR.includes(s) && <button className="btn r" onClick={() => setModal('cancelar')}>Cancelar pedido</button>}
          {s === 'RECEBIMENTO_CONFIRMADO' && p.ocorrencias.length === 0 && <button className="btn r" onClick={() => setModal('ocorrencia')}>Abrir ocorrência</button>}
          {relatoPendente && <button className="btn" onClick={() => setModal('analise')}>Analisado – sem ocorrência</button>}
        </div>
      )}
      {gestor && s === 'RESPOSTA_ATRASADA' && <div className="alerta">O prazo de resposta venceu. Reenvie o lembrete pelo canal ou cancele o pedido.</div>}
      {gestor && s === 'NAO_ATENDIDO' && <div className="alerta">O Estoque Central não tem nenhum dos itens. Este pedido está encerrado; se precisar, faça um novo pedido mais tarde.</div>}
      {gestor && s === 'ATENDIMENTO_PARCIAL' && <div className="alerta">Atendimento parcial: feche o pedido com o que será fornecido ou altere os itens. O que não for atendido pode entrar em um novo pedido.</div>}
      {relatoPendente && gestor && <div className="alerta">⚠ O funcionário relatou um problema nesta entrega. Abra uma ocorrência ou registre que foi analisado.</div>}

      <div className="colunas">
        <div className="principal">
          {podeBaixa && <Baixa pedido={p} erroServidor={erro} onConfirmar={(corpo) => acao('baixa', corpo, 'Recebimento confirmado. Entradas lançadas no estoque.')} />}

          <div className="card">
            <h3>Itens do pedido</h3>
            <table>
              <thead><tr><th>Produto</th><th>Categoria</th><th>Medida</th><th>Solicitado</th><th>A fornecer</th><th>Não atendida</th><th>Resposta</th>{p.codigo_pedido && <th>Produto do estoque</th>}</tr></thead>
              <tbody>
                {p.itens.map((i) => {
                  const [cor, nome] = NOME_SITUACAO_ITEM[i.situacao_item] || ['cz', i.situacao_item];
                  return (
                    <tr key={i.id_item}>
                      <td>{i.descricao_produto}</td><td>{NOME_CAT[i.categoria]}</td><td>{i.unidade_medida}</td>
                      <td>{fmtQtd(i.qtd_solicitada)}</td><td>{respondido ? fmtQtd(i.qtd_a_fornecer) : '—'}</td><td>{respondido ? fmtQtd(i.qtd_solicitada - i.qtd_a_fornecer) : '—'}</td>
                      <td><span className={`chip ${cor}`}>{nome}</span></td>
                      {p.codigo_pedido && <td>{i.produto_local_descricao || '—'}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {p.recebimento && (
            <div className="card">
              <h3>Recebimento</h3>
              <div className="info">
                <div><span>Recebido por</span><b>{p.recebimento.nome_recebedor}</b></div>
                <div><span>Entregador</span><b>{p.recebimento.nome_entregador}</b></div>
                <div><span>Data e hora da entrega</span><b>{formatarData(p.recebimento.data_entrega).slice(0, 10)} {String(p.recebimento.hora_entrega).slice(0, 5)}</b></div>
                <div><span>Baixa feita por</span><b>{p.recebimento.usuario_baixa_nome}</b></div>
              </div>
              <table>
                <thead><tr><th>Produto</th><th>Esperado</th><th>Recebido</th><th>Divergência</th></tr></thead>
                <tbody>
                  {p.recebimento.itens.map((x) => (
                    <tr key={x.id_item_recebimento}><td>{x.descricao_produto}</td><td>{fmtQtd(x.qtd_esperada)}</td><td>{fmtQtd(x.qtd_recebida)}</td>
                      <td>{x.divergencia ? <span className="chip no">{fmtQtd(x.divergencia)}</span> : <span className="chip ok">OK</span>}</td></tr>
                  ))}
                </tbody>
              </table>
              {p.recebimento.possui_problema && (
                <div className="alerta" style={{ marginTop: 12, marginBottom: 0 }}>
                  <b>Problema relatado: {NOME_PROBLEMA[p.recebimento.tipo_problema]}</b><br />{p.recebimento.relato_problema}
                </div>
              )}
            </div>
          )}

          {gestor && p.ocorrencias.length > 0 && (
            <div className="card">
              <h3>Ocorrências</h3>
              {p.ocorrencias.map((o) => (
                <div key={o.id_ocorrencia} style={{ marginBottom: 6 }}>
                  <button className="btn peq" onClick={() => irPara('ocorrencias', o.id_ocorrencia)}>{o.numero}</button>
                  <span className={`chip ${o.situacao === 'ENCERRADA' ? 'ok' : o.situacao === 'RESPONDIDA' ? 'pa' : 'no'}`}>{o.situacao === 'ABERTA' ? 'Aberta' : o.situacao === 'RESPONDIDA' ? 'Respondida' : 'Encerrada'}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {mostraTimeline && (
          <div className="lado card">
            <h3>Linha do tempo</h3>
            <LinhaDoTempo pedido={p} />
          </div>
        )}
      </div>

      {modal === 'cancelar' && <ModalTexto titulo="Cancelar pedido" rotulo="Motivo do cancelamento (opcional)" botao="Confirmar cancelamento" perigo
        onFechar={() => setModal(null)} onOk={(t) => acao('cancelar', { motivo: t }, 'Pedido cancelado.')} />}
      {modal === 'analise' && <ModalTexto titulo="Relato analisado" rotulo="Observação (opcional)" botao="Registrar análise"
        onFechar={() => setModal(null)} onOk={(t) => acao('analisar-relato', { observacao: t }, 'Análise registrada na linha do tempo.')} />}
      {modal === 'ocorrencia' && <ModalTexto titulo={`Abrir ocorrência – pedido ${p.codigo_pedido}`} obrigatorio
        rotulo="Descreva o problema para o Estoque Central" inicial={p.recebimento && p.recebimento.possui_problema ? `${NOME_PROBLEMA[p.recebimento.tipo_problema]}: ${p.recebimento.relato_problema}` : ''}
        botao="Abrir ocorrência" onFechar={() => setModal(null)}
        onOk={async (t) => {
          setErro('');
          try { const o = await api('/ocorrencias', { metodo: 'POST', corpo: { id_pedido: p.id_pedido, descricao: t } }); avisar(`Ocorrência ${o.numero} aberta.`); irPara('ocorrencias', o.id_ocorrencia); }
          catch (e) { setErro(e.message); setModal(null); }
        }} />}
      {modal === 'fechar' && <FecharPedido pedido={p} usuario={usuario} onFechar={() => setModal(null)} onOk={(corpo) => acao('fechar', corpo, 'Pedido fechado. Código do pedido gerado.')} />}
    </>
  );
}

// Modal simples com um campo de texto
export function ModalTexto({ titulo, rotulo, botao, inicial = '', obrigatorio, perigo, onFechar, onOk }) {
  const [t, setT] = useState(inicial);
  const [erro, setErro] = useState('');
  return (
    <Modal titulo={titulo} onFechar={onFechar}>
      <label>{rotulo}</label>
      <textarea className="in" rows={4} maxLength={220} value={t} onChange={(e) => setT(e.target.value)} />
      <Erro msg={erro} />
      <div className="acoes">
        <button className={`btn ${perigo ? 'r' : 'p'}`} onClick={() => (obrigatorio && !t.trim() ? setErro('Preencha o campo.') : onOk(t.trim()))}>{botao}</button>
        <button className="btn" onClick={onFechar}>Voltar</button>
      </div>
    </Modal>
  );
}

// RF08 - Fechar o pedido: associar cada item a fornecer a um produto do estoque local
function FecharPedido({ pedido, onFechar, onOk }) {
  const aFornecer = pedido.itens.filter((i) => i.qtd_a_fornecer > 0);
  const [produtos, setProdutos] = useState([]);
  const [assoc, setAssoc] = useState({});
  const [novo, setNovo] = useState(null); // item para o qual se cadastra um produto
  const [erro, setErro] = useState('');

  const carregar = async (sugerir) => {
    const l = (await api('/produtos')).filter((p) => p.situacao === 'ATIVO');
    setProdutos(l);
    if (sugerir) {
      const a = {};
      for (const i of aFornecer) {
        const p = l.find((x) => x.categoria === i.categoria && x.descricao.toLowerCase() === i.descricao_produto.toLowerCase());
        if (p) a[i.id_item] = String(p.id_produto_local);
      }
      setAssoc(a);
    }
    return l;
  };
  useEffect(() => { carregar(true).catch((e) => setErro(e.message)); }, []);

  async function cadastrar() {
    setErro('');
    try {
      const p = await api('/produtos', { metodo: 'POST', corpo: { descricao: novo.descricao_produto, categoria: novo.categoria, unidade_medida: novo.unidade_medida } });
      await carregar(false);
      setAssoc((a) => ({ ...a, [novo.id_item]: String(p.id_produto_local) }));
      setNovo(null);
    } catch (e) { setErro(e.message); }
  }

  return (
    <Modal titulo={`Fechar pedido ${pedido.protocolo}`} onFechar={onFechar}>
      <p className="nota">Associe cada item que será fornecido a um produto do estoque local. Na baixa, as quantidades recebidas entram nesses produtos.</p>
      {aFornecer.map((i) => (
        <div key={i.id_item}>
          <label>{i.descricao_produto} – {fmtQtd(i.qtd_a_fornecer)} {i.unidade_medida} ({NOME_CAT[i.categoria]})</label>
          <div style={{ display: 'flex', gap: 6 }}>
            <select className="in" value={assoc[i.id_item] || ''} onChange={(e) => setAssoc({ ...assoc, [i.id_item]: e.target.value })}>
              <option value="">Selecione o produto do estoque...</option>
              {produtos.filter((p) => p.categoria === i.categoria).map((p) => <option key={p.id_produto_local} value={p.id_produto_local}>{p.descricao} ({p.unidade_medida})</option>)}
            </select>
            <button type="button" className="btn peq" title="Cadastrar como novo produto" onClick={() => setNovo({ ...i })}>+ Novo</button>
          </div>
        </div>
      ))}
      {novo && (
        <div className="card" style={{ marginTop: 12, background: '#f8fafc' }}>
          <b>Cadastrar produto no estoque local</b>
          <label>Descrição</label><input className="in" value={novo.descricao_produto} onChange={(e) => setNovo({ ...novo, descricao_produto: e.target.value })} />
          <label>Medida (como o produto vem)</label><SelectUnidade value={novo.unidade_medida} onChange={(v) => setNovo({ ...novo, unidade_medida: v })} />
          <p className="nota">Categoria: {NOME_CAT[novo.categoria]} (mesma do item).</p>
          <div className="acoes"><button className="btn p peq" onClick={cadastrar}>Cadastrar e associar</button><button className="btn peq" onClick={() => setNovo(null)}>Voltar</button></div>
        </div>
      )}
      {pedido.itens.some((i) => !i.qtd_a_fornecer) && <p className="nota">Itens indisponíveis não entram no fechamento.</p>}
      <Erro msg={erro} />
      <div className="acoes">
        <button className="btn g" onClick={() => onOk({ associacoes: aFornecer.map((i) => ({ id_item: i.id_item, id_produto_local: Number(assoc[i.id_item] || 0) })) })}>Fechar pedido</button>
        <button className="btn" onClick={onFechar}>Voltar</button>
      </div>
    </Modal>
  );
}

// RF11, RF12, RF13 - Baixa da entrega com conferência única (protótipo P4)
function Baixa({ pedido, onConfirmar, erroServidor }) {
  const aFornecer = pedido.itens.filter((i) => i.qtd_a_fornecer > 0);
  const [b, setB] = useState({ codigo_pedido: '', nome_recebedor: '', nome_entregador: '', data_entrega: hoje(), hora_entrega: agoraHora(), possui_problema: false, tipo_problema: 'FALTA', relato_problema: '' });
  const [qtd, setQtd] = useState(Object.fromEntries(aFornecer.map((i) => [i.id_item, String(i.qtd_a_fornecer)])));
  const [enviando, setEnviando] = useState(false);
  const [falta, setFalta] = useState('');
  // Momento em que o pedido saiu para entrega ("Pedido a caminho"): a entrega não pode ser anterior
  const hSaida = (pedido.linha_do_tempo || []).find((h) => h.status_novo === 'PEDIDO_A_CAMINHO');
  const saidaEntrega = hSaida ? String(hSaida.data_hora).replace('T', ' ').slice(0, 16) : '';
  const set = (k) => (e) => setB({ ...b, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  async function confirmar(e) {
    e.preventDefault();
    // Confere os campos obrigatórios antes de enviar (a mensagem aparece logo acima do botão)
    const faltam = [];
    // Aceita o número digitado sem os zeros à esquerda (ex.: 3 vira PED-EC-000003)
    const dig = b.codigo_pedido.replace(/\D/g, '');
    const codigo = dig ? 'PED-EC-' + dig.padStart(6, '0') : '';
    if (!codigo) faltam.push('código do pedido (PED-EC-000000)');
    if (!b.nome_recebedor.trim()) faltam.push('nome de quem recebeu');
    if (!b.nome_entregador.trim()) faltam.push('nome do entregador');
    if (!b.data_entrega || !b.hora_entrega) faltam.push('data e horário da entrega');
    if (aFornecer.some((i) => qtd[i.id_item] === '')) faltam.push('quantidade recebida de todos os itens');
    if (b.data_entrega && b.hora_entrega) {
      const informado = `${b.data_entrega} ${b.hora_entrega}`;
      if (informado > `${hoje()} ${agoraHora()}`) { setFalta('A data e o horário da entrega não podem ser posteriores a agora. Informe quando a entrega realmente aconteceu.'); return; }
      if (saidaEntrega && informado < saidaEntrega) { setFalta(`A entrega não pode ser anterior à saída do pedido para entrega (${saidaEntrega.slice(8, 10)}/${saidaEntrega.slice(5, 7)}/${saidaEntrega.slice(0, 4)} ${saidaEntrega.slice(11, 16)}).`); return; }
    }
    if (b.possui_problema && !b.relato_problema.trim()) faltam.push('descrição do problema');
    if (faltam.length) { setFalta(`Preencha: ${faltam.join(', ')}.`); return; }
    setFalta('');
    if (!window.confirm('Confirmar o recebimento? A conferência é única e as entradas serão lançadas no estoque.')) return;
    setEnviando(true);
    await onConfirmar({ ...b, codigo_pedido: codigo, itens: aFornecer.map((i) => ({ id_item: i.id_item, qtd_recebida: Number(qtd[i.id_item]) })) });
    setEnviando(false);
  }

  return (
    <form className="card" onSubmit={confirmar} style={{ borderColor: 'var(--verde)' }}>
      <h3>Baixa da entrega</h3>
      <div className="linha">
        <div><label>Código do pedido (do comprovante)</label><input className="in" placeholder="PED-EC-000000" value={b.codigo_pedido} onChange={(e) => setB({ ...b, codigo_pedido: mascara.codigoPedido(e.target.value) })} /></div>
        <div><label>Nome de quem recebeu</label><input className="in" value={b.nome_recebedor} onChange={set('nome_recebedor')} /></div>
        <div><label>Nome do entregador</label><input className="in" value={b.nome_entregador} onChange={set('nome_entregador')} /></div>
      </div>
      <div className="linha">
        <div><label>Data da entrega</label><input className="in" type="date" value={b.data_entrega} min={saidaEntrega ? saidaEntrega.slice(0, 10) : undefined} max={hoje()} onChange={set('data_entrega')} /></div>
        <div><label>Horário</label><input className="in" type="time" value={b.hora_entrega} onChange={set('hora_entrega')} /></div>
      </div>
      <label>Conferência dos itens</label>
      <table>
        <thead><tr><th>Produto</th><th>Esperado</th><th>Recebido</th></tr></thead>
        <tbody>
          {aFornecer.map((i) => (
            <tr key={i.id_item}>
              <td>{i.descricao_produto} <small style={{ color: '#6a7682' }}>({i.unidade_medida})</small></td>
              <td>{fmtQtd(i.qtd_a_fornecer)}</td>
              <td><input className="in peq" type="number" min="0" step="1" value={qtd[i.id_item]} onChange={(e) => setQtd({ ...qtd, [i.id_item]: e.target.value })} />
                {Number(qtd[i.id_item]) !== i.qtd_a_fornecer && qtd[i.id_item] !== '' && <span className="chip no" style={{ marginLeft: 6 }}>Divergência</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <label className="check" style={{ marginTop: 12 }}><input type="checkbox" checked={b.possui_problema} onChange={set('possui_problema')} /> Relatar problema no pedido</label>
      {b.possui_problema && (
        <div className="linha">
          <div style={{ flex: '0 0 200px' }}><label>Tipo do problema</label>
            <select className="in" value={b.tipo_problema} onChange={set('tipo_problema')}>{Object.entries(NOME_PROBLEMA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label>Descrição do problema</label><input className="in" placeholder="O que aconteceu?" value={b.relato_problema} onChange={set('relato_problema')} /></div>
        </div>
      )}
      <Erro msg={falta || erroServidor} />
      <div className="acoes" style={{ marginTop: 14 }}>
        <button className="btn g" disabled={enviando}>✔ Confirmar recebimento</button>
      </div>
      <p className="nota">Ao confirmar, o status muda para "Recebimento confirmado" e as quantidades recebidas entram no estoque local. Problemas relatados vão para o Gestor Local.</p>
    </form>
  );
}
