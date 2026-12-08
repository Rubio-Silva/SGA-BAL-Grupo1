import React, { useEffect, useState } from 'react';
import { api, pode } from '../api.js';
import { Erro } from '../components/Layout.jsx';

const EM_ANDAMENTO = ['PEDIDO_ENVIADO', 'RESPOSTA_ATRASADA', 'ATENDIMENTO_TOTAL', 'ATENDIMENTO_PARCIAL',
  'PEDIDO_FECHADO', 'PREPARANDO_PEDIDO', 'PEDIDO_A_CAMINHO', 'PEDIDO_ENTREGUE'];

function Modulo({ ic, titulo, texto, onClick, n }) {
  return (
    <button className="mod" onClick={onClick}>
      <div className="ic">{ic}</div>
      <b>{titulo} {n > 0 && <span className="chip no" style={{ fontSize: 11 }}>{n}</span>}</b>
      <span>{texto}</span>
    </button>
  );
}

// Tela inicial (Home) conforme o perfil
export default function Home({ usuario, irPara }) {
  const [r, setR] = useState(null);
  const [erro, setErro] = useState('');

  useEffect(() => { api('/home').then(setR).catch((e) => setErro(e.message)); }, []);

  if (usuario.perfil === 'ESTOQUE_CENTRAL') {
    const c = r && r.canal;
    return (
      <>
        <h2>Olá, {usuario.nome}</h2>
        <p className="sub">Canal de Pedidos · o Estoque Central atua somente pelo canal (RN02)</p>
        <Erro msg={erro} />
        {c && c.atrasados > 0 && <div className="alerta">⚠ {c.atrasados} pedido(s) com resposta atrasada. Responda o quanto antes.</div>}
        {c && (
          <div className="kpis">
            <div className="kpi"><div className="v">{c.aguardando}</div><div className="t">Pedidos aguardando resposta</div></div>
            <div className="kpi"><div className="v">{c.atrasados}</div><div className="t">Com resposta atrasada</div></div>
            <div className="kpi"><div className="v">{c.em_atendimento}</div><div className="t">Em atendimento (até a baixa da biblioteca)</div></div>
            <div className="kpi"><div className="v">{c.ocorrencias_abertas}</div><div className="t">Ocorrências abertas</div></div>
          </div>
        )}
        <h3>Módulos</h3>
        <div className="modulos">
          <Modulo ic="📥" titulo="Pedidos aguardando resposta" texto="Responder item por item: total, parcial ou indisponível" onClick={() => irPara('canal')} />
          <Modulo ic="🚚" titulo="Pedidos em atendimento" texto="Atualizar a linha do tempo: preparando, a caminho, entregue" onClick={() => irPara('canal', { status: 'EM_ATENDIMENTO' })} />
          <Modulo ic="⚠" titulo="Ocorrências" texto="Responder as ocorrências abertas pelas bibliotecas" onClick={() => irPara('ocorrencias')} />
        </div>
      </>
    );
  }

  const gestor = usuario.perfil === 'GESTOR_LOCAL';
  const andamento = r && r.pedidos ? EM_ANDAMENTO.reduce((s, k) => s + (r.pedidos[k] || 0), 0) : 0;

  return (
    <>
      <h2>Olá, {usuario.nome.split(' ')[0]}</h2>
      <p className="sub">Painel do {gestor ? 'Gestor Local' : 'Funcionário'} · {usuario.biblioteca_nome}</p>
      <Erro msg={erro} />

      {gestor && r && r.pedidos && r.pedidos.RESPOSTA_ATRASADA > 0 && (
        <div className="alerta">⚠ {r.pedidos.RESPOSTA_ATRASADA} pedido(s) com resposta atrasada do Estoque Central. <button className="btn peq" onClick={() => irPara('pedidos')}>Ver pedidos</button></div>
      )}
      {gestor && r && r.ocorrencias_respondidas > 0 && (
        <div className="alerta">⚠ {r.ocorrencias_respondidas} ocorrência(s) respondida(s) pelo Estoque Central aguardando sua decisão. <button className="btn peq" onClick={() => irPara('ocorrencias')}>Ver ocorrências</button></div>
      )}
      {r && r.problemas_relatados > 0 && (
        <div className="alerta">⚠ Há {r.problemas_relatados} entrega(s) com problema relatado pelos funcionários. Analise e, se for o caso, abra ocorrência. <button className="btn peq" onClick={() => irPara('pedidos')}>Ver pedidos</button></div>
      )}
      {r && r.saldo_baixo && r.saldo_baixo.length > 0 && (
        <div className="alerta">⚠ {r.saldo_baixo.length} produto(s) com saldo baixo (até {r.saldo_baixo_limite} unidades). {gestor ? <>Avalie fazer um novo pedido ao Estoque Central. <button className="btn peq" onClick={() => irPara('pedidos', 'novo')}>Novo pedido</button></> : ''}</div>
      )}

      {r && (
        <div className="kpis">
          {r.produtos && <div className="kpi"><div className="v">{r.produtos.ativos}</div><div className="t">Produtos ativos no estoque</div></div>}
          {r.produtos && <div className="kpi"><div className="v">{r.produtos.copa}</div><div className="t">Produtos de copa</div></div>}
          {r.produtos && <div className="kpi"><div className="v">{r.produtos.papelaria}</div><div className="t">Produtos de papelaria</div></div>}
          {gestor && r.funcionarios && <div className="kpi"><div className="v">{r.funcionarios.ativos}</div><div className="t">Funcionários ativos</div></div>}
          {gestor && <div className="kpi"><div className="v">{andamento}</div><div className="t">Pedidos em andamento</div></div>}
          {r.entregas && <div className="kpi"><div className="v">{r.entregas.a_receber}</div><div className="t">Entregas a receber</div></div>}
        </div>
      )}

      <h3>Módulos</h3>
      <div className="modulos">
        {pode(usuario, 'CONSULTAR_ESTOQUE') && (
          <Modulo ic="📦" titulo="Estoque local" texto={gestor ? 'Produtos de copa e papelaria, saldos e saldo inicial' : 'Consultar produtos e saldos'} onClick={() => irPara('produtos')} />
        )}
        {gestor && <Modulo ic="👥" titulo="Contas e permissões" texto="Cadastrar funcionários e definir o que cada um pode fazer" onClick={() => irPara('contas')} />}
        <Modulo ic="🏛" titulo="Minha biblioteca" texto="Dados da unidade (cadastro da Prefeitura)" onClick={() => irPara('biblioteca')} />
        {gestor && <Modulo ic="📝" titulo="Pedidos ao Estoque Central" texto="Novo pedido, resposta por item, fechamento e histórico" n={r && r.pedidos ? (r.pedidos.ATENDIMENTO_TOTAL || 0) + (r.pedidos.ATENDIMENTO_PARCIAL || 0) + (r.pedidos.RESPOSTA_ATRASADA || 0) : 0} onClick={() => irPara('pedidos')} />}
        {!gestor && (pode(usuario, 'VER_LINHA_DO_TEMPO') || pode(usuario, 'DAR_BAIXA')) && <Modulo ic="🚚" titulo="Linha do tempo e recebimento" texto="Acompanhar entregas e confirmar recebimento" n={r && r.entregas ? r.entregas.a_receber : 0} onClick={() => irPara('pedidos')} />}
        {gestor && <Modulo ic="⚠" titulo="Ocorrências" texto="Problemas nas entregas tratados pelo canal" n={r ? r.ocorrencias_respondidas : 0} onClick={() => irPara('ocorrencias')} />}
        {(pode(usuario, 'REGISTRAR_SAIDA') || pode(usuario, 'CONSULTAR_ESTOQUE')) && <Modulo ic="↘" titulo="Saídas e movimentações" texto={gestor ? 'Saídas, ajustes de saldo e histórico' : 'Registrar retiradas e ver o histórico'} onClick={() => irPara('movimentacoes')} />}
        {gestor && <Modulo ic="📊" titulo="Relatórios" texto="Consumo e movimentação por período e categoria" onClick={() => irPara('relatorios')} />}
        {gestor && <Modulo ic="🗂" titulo="Histórico e auditoria" texto="Quem fez o quê e quando" onClick={() => irPara('auditoria')} />}
      </div>

      {r && r.saldo_baixo && r.saldo_baixo.length > 0 && (
        <div className="card">
          <h3>Produtos com saldo baixo</h3>
          <table>
            <thead><tr><th>Produto</th><th>Categoria</th><th>Medida</th><th>Saldo</th></tr></thead>
            <tbody>
              {r.saldo_baixo.map((p) => (
                <tr key={p.id_produto_local}>
                  <td>{p.descricao}</td>
                  <td>{p.categoria === 'COPA' ? 'Copa' : 'Papelaria'}</td>
                  <td>{p.unidade_medida}</td>
                  <td><span className={`chip ${p.saldo_atual === 0 ? 'no' : 'pa'}`}>{p.saldo_atual}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
