import React from 'react';
import { NOME_STATUS, formatarData } from '../api.js';

// Posição de cada status na linha do tempo
const POSICAO = {
  PEDIDO_ENVIADO: 0, RESPOSTA_ATRASADA: 1, ATENDIMENTO_TOTAL: 1, ATENDIMENTO_PARCIAL: 1, NAO_ATENDIDO: 1,
  PEDIDO_FECHADO: 2, PREPARANDO_PEDIDO: 3, PEDIDO_A_CAMINHO: 4, PEDIDO_ENTREGUE: 5, RECEBIMENTO_CONFIRMADO: 6,
};
const RESPOSTAS = ['ATENDIMENTO_TOTAL', 'ATENDIMENTO_PARCIAL', 'NAO_ATENDIDO'];

// Data da última vez em que o pedido entrou em um dos status (mudança real, não anotação)
function quando(hist, codigos) {
  const h = [...hist].reverse().find((x) => codigos.includes(x.status_novo) && x.status_anterior !== x.status_novo);
  return h ? formatarData(h.data_hora) : null;
}

// Linha do tempo do pedido (RF09, RF10) – no estilo das lojas virtuais
export default function LinhaDoTempo({ pedido }) {
  const hist = pedido.linha_do_tempo || [];
  const s = pedido.situacao;
  const cancelado = s === 'CANCELADO';
  // Se cancelado, a posição é a do último status antes do cancelamento
  let pos = POSICAO[s];
  if (cancelado) {
    const c = [...hist].reverse().find((x) => x.status_novo === 'CANCELADO');
    pos = c && POSICAO[c.status_anterior] !== undefined ? POSICAO[c.status_anterior] : 0;
  }
  const resposta = RESPOSTAS.includes(s) ? NOME_STATUS[s]
    : [...hist].reverse().find((x) => RESPOSTAS.includes(x.status_novo)) ? NOME_STATUS[[...hist].reverse().find((x) => RESPOSTAS.includes(x.status_novo)).status_novo]
    : 'Resposta do Estoque Central';
  const etapas = [
    { t: 'Pedido enviado', d: quando(hist, ['PEDIDO_ENVIADO']) },
    { t: s === 'RESPOSTA_ATRASADA' ? 'Resposta atrasada – aguardando o Estoque Central' : resposta, d: s === 'RESPOSTA_ATRASADA' ? quando(hist, ['RESPOSTA_ATRASADA']) : quando(hist, RESPOSTAS), x: s === 'RESPOSTA_ATRASADA' || s === 'NAO_ATENDIDO' },
    { t: 'Pedido fechado' + (pedido.codigo_pedido ? ` – código ${pedido.codigo_pedido}` : ''), d: quando(hist, ['PEDIDO_FECHADO']) },
    { t: 'Preparando pedido', d: quando(hist, ['PREPARANDO_PEDIDO']) },
    { t: 'Pedido a caminho', d: quando(hist, ['PEDIDO_A_CAMINHO']) },
    { t: 'Pedido entregue', d: quando(hist, ['PEDIDO_ENTREGUE']) },
    { t: 'Recebimento confirmado', d: quando(hist, ['RECEBIMENTO_CONFIRMADO']) },
  ];
  const notas = hist.filter((x) => x.status_anterior === x.status_novo && x.observacao);

  return (
    <div>
      <div className="tl">
        {etapas.map((e, i) => {
          const feita = i < pos || (i === pos && !cancelado);
          let cls = feita ? '' : 'f';
          if (i === pos && e.x) cls = 'x';
          return (
            <div key={i} className={`st ${cls} ${i === pos && !cancelado ? 'cur' : ''}`}>
              {e.t}
              {feita && e.d && <small>{e.d}</small>}
              {feita && !e.d && i === 5 && <small>Baixa feita na chegada</small>}
            </div>
          );
        })}
        {cancelado && <div className="st x cur">Pedido cancelado<small>{quando(hist, ['CANCELADO'])}</small></div>}
      </div>
      {notas.length > 0 && (
        <ul className="notas">
          {notas.map((n) => <li key={n.id_historico}>{formatarData(n.data_hora)} – {n.observacao}{n.usuario_nome ? ` (${n.usuario_nome})` : ''}</li>)}
        </ul>
      )}
    </div>
  );
}

export function ChipStatus({ s }) {
  const cor = { PEDIDO_ENVIADO: 'bl', RESPOSTA_ATRASADA: 'no', ATENDIMENTO_TOTAL: 'ok', ATENDIMENTO_PARCIAL: 'pa', NAO_ATENDIDO: 'no', PEDIDO_FECHADO: 'bl', PREPARANDO_PEDIDO: 'bl', PEDIDO_A_CAMINHO: 'pa', PEDIDO_ENTREGUE: 'pa', RECEBIMENTO_CONFIRMADO: 'ok', CANCELADO: 'cz' }[s] || 'cz';
  return <span className={`chip ${cor}`}>{NOME_STATUS[s] || s}</span>;
}

// Cadeado: pedido encerrado e reservado para auditoria da Prefeitura (RN19)
export function Cadeado({ pedido }) {
  if (!pedido || !pedido.trancado) return null;
  return <span className="chip cadeado" title="Reservado para auditoria">🔒 Reservado para auditoria</span>;
}
