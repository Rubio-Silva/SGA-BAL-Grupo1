// Comunicação com o backend (token guardado apenas durante a sessão do navegador)
const CHAVE = 'sgabal_token';

export const sessao = {
  token: () => { try { return sessionStorage.getItem(CHAVE); } catch { return null; } },
  salvar: (t) => { try { sessionStorage.setItem(CHAVE, t); } catch { /* ignora */ } },
  limpar: () => { try { sessionStorage.removeItem(CHAVE); } catch { /* ignora */ } },
};

let aoExpirar = () => {};
export function definirAoExpirar(fn) { aoExpirar = fn; }

export async function api(caminho, { metodo = 'GET', corpo } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const t = sessao.token();
  if (t) headers.Authorization = `Bearer ${t}`;
  let resp;
  try {
    resp = await fetch(`/api${caminho}`, { method: metodo, headers, body: corpo ? JSON.stringify(corpo) : undefined });
  } catch {
    throw new Error('Não foi possível falar com o servidor. Confira se o backend está rodando.');
  }
  const dados = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    if (resp.status === 401 && t) aoExpirar();
    throw new Error(dados.erro || `Erro ${resp.status}`);
  }
  return dados;
}

export const NOME_PERFIL = { GESTOR_LOCAL: 'Gestor Local', FUNCIONARIO: 'Funcionário', ESTOQUE_CENTRAL: 'Estoque Central' };
export const NOME_PERMISSAO = {
  VER_LINHA_DO_TEMPO: 'Ver linha do tempo',
  DAR_BAIXA: 'Dar baixa',
  REGISTRAR_SAIDA: 'Registrar saídas',
  CONSULTAR_ESTOQUE: 'Consultar estoque',
};
export function pode(usuario, permissao) {
  if (!usuario) return false;
  if (usuario.perfil === 'GESTOR_LOCAL') return true;
  return usuario.perfil === 'FUNCIONARIO' && usuario.permissoes.includes(permissao);
}
export function formatarData(s) {
  if (!s) return '—';
  // Data sem horário (ex.: 2026-11-23) é exibida como está, sem conversão de fuso
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const d = new Date(String(s).replace(' ', 'T'));
  if (isNaN(d)) return s;
  return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

// Status do pedido (linha do tempo) e etiquetas
export const NOME_STATUS = {
  PEDIDO_ENVIADO: 'Pedido enviado',
  RESPOSTA_ATRASADA: 'Resposta atrasada',
  ATENDIMENTO_TOTAL: 'Respondido – atendimento total',
  ATENDIMENTO_PARCIAL: 'Respondido – atendimento parcial',
  NAO_ATENDIDO: 'Respondido – não atendido',
  PEDIDO_FECHADO: 'Pedido fechado',
  PREPARANDO_PEDIDO: 'Preparando pedido',
  PEDIDO_A_CAMINHO: 'Pedido a caminho',
  PEDIDO_ENTREGUE: 'Pedido entregue',
  RECEBIMENTO_CONFIRMADO: 'Recebimento confirmado',
  CANCELADO: 'Cancelado',
};
export const COR_STATUS = {
  PEDIDO_ENVIADO: 'bl', RESPOSTA_ATRASADA: 'no', ATENDIMENTO_TOTAL: 'ok', ATENDIMENTO_PARCIAL: 'pa', NAO_ATENDIDO: 'no',
  PEDIDO_FECHADO: 'bl', PREPARANDO_PEDIDO: 'bl', PEDIDO_A_CAMINHO: 'pa', PEDIDO_ENTREGUE: 'pa', RECEBIMENTO_CONFIRMADO: 'ok', CANCELADO: 'cz',
};
export const NOME_SITUACAO_ITEM = { PENDENTE: ['cz', 'Aguardando'], ATENDIMENTO_TOTAL: ['ok', 'Total'], ATENDIMENTO_PARCIAL: ['pa', 'Parcial'], INDISPONIVEL: ['no', 'Indisponível'] };
export const NOME_PROBLEMA = { FALTA: 'Falta', PRODUTO_TROCADO: 'Produto trocado', INCORRETO: 'Produto incorreto', AVARIADO: 'Avariado', OUTRO: 'Outro' };
export const NOME_CAT = { COPA: 'Copa', PAPELARIA: 'Papelaria' };
// Etapas que aparecem na linha do tempo (como em lojas virtuais)
export const ETAPAS = ['PEDIDO_ENVIADO', 'RESPONDIDO', 'PEDIDO_FECHADO', 'PREPARANDO_PEDIDO', 'PEDIDO_A_CAMINHO', 'PEDIDO_ENTREGUE', 'RECEBIMENTO_CONFIRMADO'];
export const PODE_ALTERAR = ['PEDIDO_ENVIADO', 'RESPOSTA_ATRASADA', 'ATENDIMENTO_TOTAL', 'ATENDIMENTO_PARCIAL', 'PEDIDO_FECHADO', 'PREPARANDO_PEDIDO'];
export function hoje() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
export function agoraHora() { return new Date().toTimeString().slice(0, 5); }
export const fmtQtd = (n) => (n === null || n === undefined ? '—' : Number(n).toLocaleString('pt-BR'));

// Máscaras de preenchimento (o banco guarda só os dígitos)
const dig = (v, max) => String(v || '').replace(/\D/g, '').slice(0, max);
export const mascara = {
  cpf: (v) => dig(v, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2'),
  telefone: (v) => {
    const d = dig(v, 11);
    if (d.length <= 10) return d.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{4})(\d{1,4})$/, '$1-$2');
    return d.replace(/(\d{2})(\d{5})(\d{1,4})/, '($1) $2-$3');
  },
  cep: (v) => dig(v, 8).replace(/(\d{5})(\d{1,3})$/, '$1-$2'),
  matricula: (v) => dig(v, 8),
  inteiro: (v) => dig(v, 7),
  // Código do pedido: PED-EC-000000 (letras maiúsculas e números)
  codigoPedido: (v) => {
    const d = dig(v, 6);
    return d ? 'PED-EC-' + d : String(v || '').toUpperCase().replace(/[^A-Z-]/g, '').slice(0, 7);
  },
  login: (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9._]/g, '').slice(0, 60),
};

// Pesquisa sem diferenciar acentos nem maiúsculas (ex.: "acucar" encontra "Açúcar")
export const semAcento = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
