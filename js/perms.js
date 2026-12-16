/* perms.js — Perfis e permissões dos usuários
   Cada usuário tem um perfil (Balcão, Funcionário, Gerente ou Dono) e uma lista de permissões.
   O perfil já vem com as permissões marcadas; dá para marcar ou desmarcar uma por uma
   (aí o usuário fica com o perfil "personalizado").
   Balcão é o perfil principal: é o que vem marcado ao criar um usuário e o que recebe
   quem entra pela primeira vez sem perfil (no modo Firebase). */

// [chave, nome, explicação]
const PERM_LIST = [
  ['relatorio', 'Ver relatórios e faturamento', 'Tela Relatório, baixar relatórios e os valores de faturamento no Início.'],
  ['lucro', 'Ver lucros e custos', 'Lucro, margem e valor de custo dos produtos, em qualquer tela.'],
  ['vendas', 'Ver o histórico de vendas', 'Tela Vendas: procurar, abrir e reimprimir vendas antigas.'],
  ['editarVendas', 'Cancelar e editar vendas', 'Inclui cancelar uma venda fiado.'],
  ['caixa', 'Ver o caixa do dia', 'Totais do dia por forma de pagamento.'],
  ['desconto', 'Dar desconto e mudar o valor no carrinho', ''],
  ['fiado', 'Vender fiado e receber do fiado', 'Tela Fiado.'],
  ['clientes', 'Cadastrar e editar clientes', 'Tela Clientes. (Na venda, todos podem cadastrar um cliente novo.)'],
  ['produtos', 'Cadastrar e editar produtos e preços', 'Tela Produtos.'],
  ['estoque', 'Dar entrada no estoque', 'Tela Produtos, só a entrada de estoque.'],
  ['gastos', 'Ver e lançar gastos', 'Tela Gastos.'],
  ['usuarios', 'Criar usuários e dar permissões', 'Também troca senhas de outras pessoas.'],
  ['config', 'Mexer nas configurações', 'Nome e logo, backup, restaurar e apagar dados.']
];
const PERM_KEYS = PERM_LIST.map(p => p[0]);

const ROLES = {
  balcao: {
    label: 'Balcão',
    desc: 'Perfil principal, para quem fica no balcão: faz vendas e recebe do fiado.',
    perms: ['fiado']
  },
  funcionario: {
    label: 'Funcionário',
    desc: 'Vende, vê as vendas e o caixa do dia, dá desconto, cuida dos clientes e dá entrada no estoque.',
    perms: ['vendas', 'caixa', 'desconto', 'fiado', 'clientes', 'estoque']
  },
  gerente: {
    label: 'Gerente',
    desc: 'Tudo do dia a dia, inclusive relatórios, lucros, produtos e gastos. Não mexe em usuários nem nas configurações.',
    perms: PERM_KEYS.filter(k => k !== 'usuarios' && k !== 'config')
  },
  dono: {
    label: 'Dono',
    desc: 'Pode tudo, inclusive criar usuários, dar permissões e mexer nas configurações.',
    perms: PERM_KEYS.slice()
  }
};
const ROLE_ORDER = ['balcao', 'funcionario', 'gerente', 'dono'];

function permsFromList(list){ const o = {}; PERM_KEYS.forEach(k => { o[k] = list.includes(k); }); return o; }
function roleDefaults(role){ return permsFromList((ROLES[role] || ROLES.balcao).perms); }
// Contas antigas (antes dos perfis): administrador vira Dono; as outras, Gerente (o acesso que já tinham, menos usuários e configurações)
function userRoleOf(u){ return u && u.role && ROLES[u.role] ? u.role : (u && u.admin ? 'dono' : 'gerente'); }
function userPermsOf(u){
  const p = roleDefaults(userRoleOf(u));
  if (u && u.perms && typeof u.perms === 'object') PERM_KEYS.forEach(k => { if (typeof u.perms[k] === 'boolean') p[k] = u.perms[k]; });
  return p;
}
function samePerms(a, b){ return PERM_KEYS.every(k => !!a[k] === !!b[k]); }
function isCustomPerms(u){ return !samePerms(userPermsOf(u), roleDefaults(userRoleOf(u))); }
function roleLabelOf(u){ return (ROLES[userRoleOf(u)] || ROLES.balcao).label + (isCustomPerms(u) ? ' (personalizado)' : ''); }
// Quem gerencia usuários (o antigo "administrador")
function managesUsers(u){ return !!userPermsOf(u).usuarios; }

// Permissão do usuário que está usando o sistema
function can(key){ return !!(currentUser && currentUser.perms && currentUser.perms[key]); }

// Telas e o que é preciso para abrir cada uma (sem nada = todos)
const SCREEN_PERMS = { vendas: ['vendas'], caixa: ['caixa'], fiado: ['fiado'], gastos: ['gastos'], produtos: ['produtos', 'estoque'], clientes: ['clientes'], relatorio: ['relatorio'] };
function canScreen(screen){ const need = SCREEN_PERMS[screen]; return !need || need.some(can); }
function noPermission(what){ toast('Você não tem permissão para ' + what + '. Peça para o dono liberar em Configurações → Usuários.', 'error'); }

// Esconde o que o usuário não pode ver: classes no <body> (CSS: body.no-lucro .need-lucro { display:none })
// e os botões do menu das telas que ele não pode abrir
let lastPermSig = '';
function applyPerms(){
  const sig = currentUser ? PERM_KEYS.map(k => can(k) ? '1' : '0').join('') : '';
  if (sig === lastPermSig) return;
  lastPermSig = sig;
  PERM_KEYS.forEach(k => document.body.classList.toggle('no-' + k, !can(k)));
  $$('.nav-btn[data-goto]').forEach(b => { b.style.display = canScreen(b.dataset.goto) ? '' : 'none'; });
  $$('[data-goto]:not(.nav-btn):not(#btnHeaderVenda)').forEach(b => { if (!b.closest('.more-grid')) b.style.display = canScreen(b.dataset.goto) ? '' : 'none'; });
  if (typeof applySaleTypeUI === 'function') applySaleTypeUI();
  // perdeu a permissão da tela que estava aberta: volta para o Início
  if (currentUser && typeof currentScreen !== 'undefined' && !canScreen(currentScreen)) goTo('inicio');
}
