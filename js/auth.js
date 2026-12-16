/* auth.js — Login e senha
   • Modo local e demonstração web: os usuários ficam no próprio banco (coleção "users").
     A senha nunca é guardada: só um "hash" (PBKDF2-SHA256 com sal), que não dá para reverter.
   • Modo Firebase: o login é o do Firebase Authentication (ver app.js).
   A tela de entrada só tem login. Na primeira inicialização existe um acesso inicial
   (admin / admin); ao usá-lo, a pessoa cria o próprio usuário e senha e recebe um código de recuperação. */

const SESSION_KEY = DB_NAME + ':sessao';
let currentUser = null;            // { id, name, username, email, admin, role, perms } (ver perms.js)
let authScreen = 'loading';        // 'loading' | 'login' | 'newpass' | 'firebase' | null (dentro do sistema)

/* ---------- Acesso inicial ----------
   A tela de entrada só tem login. Quando o sistema ainda não tem nenhuma conta, ele cria
   sozinho um acesso inicial (padrão: usuário "admin", senha "admin", ou o que estiver em
   config.js → acessoInicial). Ao entrar com ele, o sistema pede na hora o nome, o usuário
   (ou e-mail) e uma senha nova; depois disso o acesso inicial deixa de funcionar. */
const DEFAULT_ADMIN_ID = 'admin-inicial';
let pendingUserId = null;          // conta que entrou com o acesso inicial e precisa trocar a senha
let pendingRemember = true;
let creatingDefault = false;
let finishingNewpass = false;      // salvando o novo acesso: a tela não muda no meio
let freshUserId = null;            // conta recém-criada que ainda pode não ter chegado na lista
function initialAccess(){
  const a = (window.APP_CONFIG || {}).acessoInicial || {};
  let usuario = String(a.usuario || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{2,30}$/.test(usuario)) usuario = 'admin';
  const senha = String(a.senha || '') || 'admin';
  return { usuario, senha };
}
let loginFailures = 0, loginBlockedUntil = 0;

function usesAppLogin(){ return storageMode !== 'firebase' && !offline; }

/* ---------- SHA-256 em JavaScript (reserva para páginas sem crypto.subtle, ex.: http comum) ---------- */
const SHA_K = new Uint32Array([
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,
  0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,
  0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,
  0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
function sha256Hex(str){
  const msg = new TextEncoder().encode(str);
  const len = msg.length;
  const total = ((len + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(total);
  buf.set(msg);
  buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  const bits = len * 8;
  dv.setUint32(total - 8, Math.floor(bits / 0x100000000));
  dv.setUint32(total - 4, bits >>> 0);
  const H = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
  const W = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) W[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + SHA_K[i] + W[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return Array.from(H, x => x.toString(16).padStart(8, '0')).join('');
}

/* ---------- Hash de senha ---------- */
function toHex(buf){ return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join(''); }
function randomHex(n){ const a = new Uint8Array(n); crypto.getRandomValues(a); return toHex(a); }
function hasSubtle(){ return !!(window.crypto && crypto.subtle && window.isSecureContext !== false); }

async function hashSecret(secret, salt, algo, iterations){
  if (algo === 'pbkdf2') {
    if (!hasSubtle()) throw { code: 'no-subtle' };
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveBits']);
    const out = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations }, key, 256);
    return toHex(out);
  }
  let h = sha256Hex(salt + ':' + secret);
  for (let i = 1; i < iterations; i++) h = sha256Hex(h + salt);
  return h;
}
async function makeSecret(secret){
  const algo = hasSubtle() ? 'pbkdf2' : 'sha256x';
  const iterations = algo === 'pbkdf2' ? 150000 : 4000;
  const salt = randomHex(16);
  return { algo, iterations, salt, hash: await hashSecret(secret, salt, algo, iterations) };
}
async function checkSecret(rec, secret){
  if (!rec || !rec.hash) return false;
  return (await hashSecret(secret, rec.salt, rec.algo || 'pbkdf2', rec.iterations || 150000)) === rec.hash;
}

// Código de recuperação: 8 letras/números fáceis de ler, ex.: K7M2-Q9TX
function newRecoveryCode(){
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const a = new Uint8Array(8);
  crypto.getRandomValues(a);
  const s = Array.from(a, n => abc[n % abc.length]).join('');
  return s.slice(0, 4) + '-' + s.slice(4);
}
function normalizeCode(c){ return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function normalizeUsername(u){ return String(u || '').trim().toLowerCase(); }

/* ---------- Login com usuário ou e-mail ----------
   Um campo só: com "@" é e-mail; sem, é usuário. Uma conta pode ter os dois. */
function isValidEmail(v){ return v.length <= 80 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v); }
// Lê o que foi digitado e devolve { username } ou { email } ou { error }
function parseLoginId(raw){
  const v = normalizeUsername(raw);
  if (!v) return { error: 'Digite o usuário ou e-mail.' };
  if (v.includes('@')) {
    if (!isValidEmail(v)) return { error: 'Esse e-mail parece incompleto. Use o formato nome@gmail.com.' };
    return { email: v };
  }
  if (!/^[a-z0-9._-]{2,30}$/.test(v)) return { error: 'O usuário deve ter de 2 a 30 letras ou números, sem espaços nem acentos. Ou use um e-mail.' };
  return { username: v };
}
// Já existe conta com esse usuário/e-mail? (ignora a própria conta, na edição)
function loginIdTaken(idr, exceptId){
  return state.users.some(u => u.id !== exceptId && ((idr.username && u.username === idr.username) || (idr.email && u.email === idr.email)));
}
// Acha a conta pelo que foi digitado: com "@" procura pelo e-mail; sem, pelo usuário
function findUserByLogin(raw){
  const v = normalizeUsername(raw);
  if (!v) return null;
  return state.users.find(u => v.includes('@') ? u.email === v : u.username === v) || null;
}
function loginLabel(u){ return u.username || u.email || ''; }
function loginIdsHTML(u){
  return [u.username ? 'usuário: <b>' + esc(u.username) + '</b>' : '', u.email ? 'e-mail: <b>' + esc(u.email) + '</b>' : ''].filter(Boolean).join(' · ');
}
// Campo único de usuário ou e-mail: teclado com "@" no celular, sem letra maiúscula automática
function prepLoginInput(input, placeholder){
  input.type = 'text';
  input.inputMode = 'email';
  input.autocomplete = 'username';
  input.autocapitalize = 'none';
  input.spellcheck = false;
  input.placeholder = placeholder || '';
}

/* ---------- Sessão ---------- */
function readSession(){
  try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY) || 'null'); }
  catch (e) { return null; }
}
function writeSession(userId, remember){
  const v = JSON.stringify({ userId, at: new Date().toISOString() });
  try {
    (remember ? localStorage : sessionStorage).setItem(SESSION_KEY, v);
    (remember ? sessionStorage : localStorage).removeItem(SESSION_KEY);
  } catch (e) { /* navegador sem armazenamento: vale só enquanto a página estiver aberta */ }
}
function clearSession(){
  try { sessionStorage.removeItem(SESSION_KEY); localStorage.removeItem(SESSION_KEY); } catch (e) { /* nada a limpar */ }
}
// Contas "pendente" vieram da antiga opção "Criar nova conta": só entram depois que um administrador aprovar.
// "inativo": acesso desativado (no modo Firebase a conta de login não pode ser apagada pelo sistema).
function isActiveUser(u){ return u.status !== 'pendente' && u.status !== 'inativo'; }
// Quantas pessoas podem gerenciar usuários (precisa sobrar pelo menos uma)
function activeAdminsCount(){ return state.users.filter(u => managesUsers(u) && isActiveUser(u)).length; }
function userView(u){
  const perms = userPermsOf(u);
  return { id: u.id, name: u.name || loginLabel(u), username: u.username || null, email: u.email || null, admin: !!perms.usuarios, role: userRoleOf(u), perms };
}
function sellerInfo(){ return currentUser ? { id: currentUser.id, name: currentUser.name } : { id: null, name: '' }; }

/* ---------- Tela de entrada ---------- */
function showAuthScreen(mode){
  authScreen = mode;
  const ov = $('#loginOverlay');
  ov.classList.remove('hidden');
  const loading = mode === 'loading';
  $('#loginLoading').style.display = loading ? '' : 'none';
  $('#loginForm').style.display = loading ? 'none' : '';
  if (loading) return;
  const newpass = mode === 'newpass';
  const firebase = mode === 'firebase';
  setText('loginTitle', newpass ? 'Crie o seu acesso' : 'Entrar');
  setText('loginSub', newpass
    ? 'Você entrou com o acesso inicial. Para continuar, informe o seu nome, o usuário (ou e-mail) que vai usar e uma senha nova. O acesso inicial deixa de funcionar.'
    : firebase ? 'Use o e-mail e a senha cadastrados no Firebase.' : 'Entre com o seu usuário ou e-mail e a senha.');
  $$('.newpass-only').forEach(el => { el.style.display = newpass ? '' : 'none'; });
  $$('.local-only').forEach(el => { el.style.display = (firebase || newpass) ? 'none' : ''; });
  $('#btnForgot').style.display = (newpass || firebase) ? 'none' : '';
  setText('loginUserLabel', firebase ? 'E-mail' : newpass ? 'Usuário ou e-mail que você vai usar' : 'Usuário ou e-mail');
  prepLoginInput($('#loginUser'), firebase ? 'voce@email.com' : newpass ? 'Ex: ze ou ze@gmail.com' : '');
  if (firebase) { $('#loginUser').type = 'email'; $('#loginUser').autocomplete = 'email'; }
  setText('loginPassLabel', newpass ? 'Senha nova' : 'Senha');
  $('#loginPass').autocomplete = newpass ? 'new-password' : 'current-password';
  setText('btnLogin', newpass ? 'Salvar e entrar' : 'Entrar');
  if (newpass) { ['setupName', 'loginUser', 'loginPass', 'setupPass2'].forEach(id => { $('#' + id).value = ''; }); }
  $('#loginError').style.display = 'none';
  $('#userChip').style.display = 'none';
  renderFirstHint();
  focusLater(() => newpass ? $('#setupName') : $('#loginUser'), 60);
}

// Mostra o acesso inicial na tela de entrada enquanto ele ainda não foi usado
function defaultAdminPending(){
  const active = state.users.filter(isActiveUser);
  return active.length === 1 && active[0].mustChangePassword ? active[0] : null;
}
function renderFirstHint(){
  const el = $('#firstHint');
  const show = authScreen === 'login' && usesAppLogin() && !!defaultAdminPending();
  el.style.display = show ? '' : 'none';
  if (show) {
    const ia = initialAccess();
    el.innerHTML = '<b>Primeiro acesso:</b> entre com o usuário <b>' + esc(ia.usuario) + '</b> e a senha <b>' + esc(ia.senha) + '</b>. Em seguida, você cria o seu usuário e a sua senha.';
  }
}

// Cria o acesso inicial quando não existe nenhuma conta (id fixo: abrir em duas abas não duplica).
// Contas de verdade nunca usam esse id, então isso não sobrescreve ninguém.
async function ensureDefaultAdmin(){
  if (creatingDefault || !db) return;
  creatingDefault = true;
  try {
    // Fora do modo local, os dados chegam pela internet: espera um pouco e confere de novo
    if (storageMode !== 'local') {
      await new Promise(r => setTimeout(r, 1500));
      if (state.users.some(isActiveUser)) return;
    }
    const ia = initialAccess();
    const data = Object.assign({ name: 'Administrador', username: ia.usuario, email: null, admin: true, mustChangePassword: true, createdAt: new Date().toISOString() }, await makeSecret(ia.senha));
    await db.collection('users').doc(DEFAULT_ADMIN_ID).set(data);
  } catch (e) {
    console.error(e);
    showLoginError(errMsg(e, loginErrorMsg(e) || 'Não foi possível preparar o acesso inicial. Recarregue a página.'));
  } finally { creatingDefault = false; }
}

function enterApp(){
  authScreen = null;
  $('#loginOverlay').classList.add('hidden');
  $('#loginError').style.display = 'none';
  $('#loginPass').value = '';
  renderUserChip();
  goTo('inicio');   // cada entrada começa pela tela Início
}

function renderUserChip(){
  const chip = $('#userChip');
  chip.style.display = currentUser && !authScreen ? 'flex' : 'none';
  if (currentUser) setText('userName', currentUser.name);
}

// O acesso inicial só existe enquanto não há nenhuma conta de verdade: se aparecer junto com contas
// (ex.: dados que chegaram atrasados), ele é apagado e não entra mais
function realAccounts(){ return state.users.filter(u => isActiveUser(u) && !u.mustChangePassword); }
function cleanupDefaultAdmin(){
  if (!realAccounts().length) return;
  state.users.filter(u => u.mustChangePassword && u.id !== pendingUserId)
    .forEach(u => db.collection('users').doc(u.id).delete().catch(() => {}));
}

// Decide o que mostrar sempre que a lista de usuários muda (modo local e demonstração)
function evaluateAuth(){
  if (storageMode === 'firebase') { evaluateFirebaseProfile(); return; }
  if (!usesAppLogin() || !loaded.users || finishingNewpass) return;
  cleanupDefaultAdmin();
  const active = state.users.filter(isActiveUser);
  if (!active.length) { currentUser = null; if (authScreen !== 'login') showAuthScreen('login'); ensureDefaultAdmin(); return; }
  // Trocando o acesso inicial: continua nessa tela, a não ser que a conta tenha sumido (ex.: backup carregado)
  if (authScreen === 'newpass') {
    if (!active.some(x => x.id === pendingUserId)) { pendingUserId = null; showAuthScreen('login'); }
    return;
  }
  if (currentUser) {
    const u = active.find(x => x.id === currentUser.id);
    if (!u) { if (currentUser.id !== freshUserId) logout('Seu usuário foi removido.'); return; }
    if (u.id === freshUserId) freshUserId = null;
    currentUser = userView(u);
    if (!authScreen) renderUserChip();
    return;
  }
  const sess = readSession();
  const u = sess && active.find(x => x.id === sess.userId);
  if (u && !u.mustChangePassword) { currentUser = userView(u); enterApp(); }
  else if (authScreen !== 'login') showAuthScreen('login');
  else renderFirstHint();
}

function logout(msg){
  clearSession();
  currentUser = null;
  if (typeof resetSaleForm === 'function') resetSaleForm();
  closeModal();
  if (storageMode === 'firebase' && db && db.auth) { db.auth.signOut(); }
  else showAuthScreen('login');
  if (msg) toast(msg);
}

function loginErrorMsg(e){
  const code = e && e.code ? e.code : '';
  if (code === 'no-subtle') return 'Este navegador não consegue conferir a senha nesta página. Abra o sistema pelo endereço https.';
  if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(code)) return 'E-mail ou senha incorretos.';
  if (/too-many-requests/.test(code)) return 'Muitas tentativas. Aguarde alguns minutos e tente de novo.';
  if (/network-request-failed/.test(code)) return 'Sem internet. Confira a conexão e tente de novo.';
  if (/operation-not-allowed/.test(code)) return 'O login por e-mail e senha não está ativado no Firebase.';
  return 'Não foi possível entrar. Tente de novo.';
}
function showLoginError(msg){ const err = $('#loginError'); err.textContent = msg; err.style.display = 'block'; }

function showRecoveryCode(code, forName, then){
  const sheet = openModal(`
    <h3>Anote o código de recuperação</h3>
    <div class="sub">Se ${forName ? esc(forName) + ' esquecer' : 'você esquecer'} a senha, este código permite criar uma nova na tela de entrada. Guarde num lugar seguro, fora do computador. Ele não aparece de novo.</div>
    <div class="recovery-code">${esc(code)}</div>
    <div class="modal-actions">
      <button class="btn btn-outline" id="rcCopy">Copiar</button>
      <button class="btn btn-primary" data-primary id="rcDone">Já anotei</button>
    </div>`);
  $('#rcCopy', sheet).addEventListener('click', () => copyText(code).then(() => toast('Código copiado.')).catch(() => {}));
  $('#rcDone', sheet).addEventListener('click', () => { closeModal(); if (then) then(); });
}

async function submitLogin(e){
  e.preventDefault();
  if (!db) return;
  const btn = $('#btnLogin');
  $('#loginError').style.display = 'none';
  const userIn = $('#loginUser').value;
  const pass = $('#loginPass').value;
  const remember = $('#loginRemember').checked;

  if (authScreen === 'firebase') {
    btn.disabled = true; btn.textContent = 'Entrando…';
    try { await db.auth.signIn(userIn.trim(), pass); $('#loginPass').value = ''; }
    catch (ex) { showLoginError(loginErrorMsg(ex)); }
    finally { btn.disabled = false; btn.textContent = 'Entrar'; }
    return;
  }

  if (authScreen === 'newpass') {
    const u = state.users.find(x => x.id === pendingUserId);
    if (!u) { showAuthScreen('login'); return; }
    const name = $('#setupName').value.trim();
    if (!name) { showLoginError('Digite seu nome.'); return; }
    const idr = parseLoginId(userIn);
    if (idr.error) { showLoginError(idr.error); return; }
    if (loginIdTaken(idr, u.id)) { showLoginError(idr.email ? 'Já existe uma conta com esse e-mail.' : 'Esse usuário já existe. Escolha outro.'); return; }
    if (pass.length < 4) { showLoginError('A senha precisa ter pelo menos 4 caracteres.'); return; }
    if (pass !== $('#setupPass2').value) { showLoginError('As senhas não conferem.'); return; }
    if (pass === initialAccess().senha) { showLoginError('Escolha uma senha diferente da senha inicial.'); return; }
    btn.disabled = true; btn.textContent = 'Salvando…';
    finishingNewpass = true;
    try {
      const code = newRecoveryCode();
      const now = new Date().toISOString();
      // A conta nova é criada à parte e o acesso inicial é apagado: ele deixa de funcionar
      const data = Object.assign({
        name, username: idr.username || null, email: idr.email || null, admin: true, role: 'dono', perms: roleDefaults('dono'),
        createdAt: now, lastLoginAt: now, recovery: await makeSecret(normalizeCode(code))
      }, await makeSecret(pass));
      const ref = await withSave(() => db.collection('users').add(data));
      await db.collection('users').doc(u.id).delete().catch(() => {});
      freshUserId = ref.id;
      writeSession(ref.id, pendingRemember);
      currentUser = userView(Object.assign({ id: ref.id, name, admin: true, role: 'dono' }, idr));
      pendingUserId = null;
      $('#setupName').value = ''; $('#setupPass2').value = '';
      finishingNewpass = false;
      enterApp();
      showRecoveryCode(code, null, () => toast('Pronto! Bem-vindo, ' + name + '.'));
    } catch (ex) { showLoginError(errMsg(ex, loginErrorMsg(ex))); }
    finally {
      finishingNewpass = false;
      btn.disabled = false; btn.textContent = authScreen === 'newpass' ? 'Salvar e entrar' : 'Entrar';
    }
    return;
  }

  // Entrar
  if (Date.now() < loginBlockedUntil) { showLoginError('Muitas tentativas erradas. Aguarde ' + Math.ceil((loginBlockedUntil - Date.now()) / 1000) + ' segundos.'); return; }
  btn.disabled = true; btn.textContent = 'Entrando…';
  try {
    if (!normalizeUsername(userIn)) { showLoginError('Digite o usuário ou e-mail.'); return; }
    if (!state.users.some(isActiveUser)) { showLoginError('Preparando o acesso inicial. Tente de novo em alguns segundos.'); ensureDefaultAdmin(); return; }
    const u = findUserByLogin(userIn);
    const ok = u ? await checkSecret(u, pass) : false;
    if (!ok) {
      loginFailures++;
      if (loginFailures >= 5) { loginBlockedUntil = Date.now() + 30000; loginFailures = 0; }
      showLoginError(userIn.includes('@') ? 'E-mail ou senha incorretos.' : 'Usuário ou senha incorretos.');
      return;
    }
    loginFailures = 0;
    if (!isActiveUser(u)) { showLoginError('Sua conta ainda está aguardando a aprovação de um administrador.'); return; }
    if (u.mustChangePassword && realAccounts().length) {   // já existem contas: o acesso inicial não vale mais
      cleanupDefaultAdmin();
      showLoginError('Usuário ou senha incorretos.');
      return;
    }
    if (u.mustChangePassword) {             // acesso inicial: antes de entrar, cria o próprio acesso
      pendingUserId = u.id;
      pendingRemember = remember;
      showAuthScreen('newpass');
      return;
    }
    writeSession(u.id, remember);
    currentUser = userView(u);
    enterApp();
    toast('Olá, ' + currentUser.name + '!');
    db.collection('users').doc(u.id).update({ lastLoginAt: new Date().toISOString() }).catch(() => {});
  } catch (ex) { showLoginError(loginErrorMsg(ex)); }
  finally { btn.disabled = false; btn.textContent = authScreen === 'newpass' ? 'Salvar e entrar' : 'Entrar'; }
}

/* ---------- Aparelho novo: trazer as contas e os dados de outro aparelho ---------- */
// Na tela "Crie o seu acesso" dá para carregar o backup de outro aparelho em vez de criar uma conta nova
async function loadBackupAtStart(file){
  const result = await restoreBackup(file);
  if (!result) return;
  if (result === 'com-contas') {
    pendingUserId = null;
    showAuthScreen('login');
    setText('loginSub', 'Dados carregados. Agora entre com o seu usuário ou e-mail e a senha.');
  } else {
    toast('O backup foi carregado, mas não tinha contas. Crie o seu acesso para continuar.');
  }
}

/* ---------- Esqueci a senha (código de recuperação) ---------- */
function openRecovery(){
  const sheet = openModal(`
    <h3>Esqueci a senha</h3>
    <div class="sub">Use o código de recuperação que apareceu quando o usuário foi criado. Sem o código, peça a um administrador para criar uma nova senha em Configurações.</div>
    <label class="field-label" for="rvUser">Usuário ou e-mail</label>
    <input type="text" id="rvUser" autocomplete="username" autocapitalize="none" spellcheck="false" value="${esc($('#loginUser').value)}">
    <label class="field-label" for="rvCode">Código de recuperação</label>
    <input type="text" id="rvCode" placeholder="XXXX-XXXX" autocomplete="off">
    <div class="row-2">
      <div><label class="field-label" for="rvPass">Nova senha</label><input type="password" id="rvPass" autocomplete="new-password"></div>
      <div><label class="field-label" for="rvPass2">Repita a senha</label><input type="password" id="rvPass2" autocomplete="new-password"></div>
    </div>
    <div class="modal-actions">
      <button class="btn btn-outline" data-close>Voltar</button>
      <button class="btn btn-primary" data-primary id="rvOk">Criar nova senha</button>
    </div>`);
  $('#rvOk', sheet).addEventListener('click', async ev => {
    const u = findUserByLogin($('#rvUser', sheet).value);
    const code = normalizeCode($('#rvCode', sheet).value);
    const p1 = $('#rvPass', sheet).value, p2 = $('#rvPass2', sheet).value;
    if (p1.length < 4) { toast('A nova senha precisa ter pelo menos 4 caracteres.', 'error'); return; }
    if (p1 !== p2) { toast('As senhas não conferem.', 'error'); return; }
    ev.target.disabled = true;
    try {
      if (!u || !u.recovery || !(await checkSecret(u.recovery, code))) { toast('Usuário/e-mail ou código de recuperação incorretos.', 'error'); return; }
      await withSave(async () => db.collection('users').doc(u.id).update(await makeSecret(p1)));
      closeModal();
      const typed = normalizeUsername($('#rvUser', sheet).value);
      $('#loginUser').value = typed;
      $('#loginPass').value = '';
      toast('Senha alterada. Entre com a nova senha.');
      if (canAutoFocus()) $('#loginPass').focus();
    } catch (ex) { toast(errMsg(ex, loginErrorMsg(ex)), 'error'); }
    finally { ev.target.disabled = false; }
  });
}

/* ---------- Modo Firebase: perfil de quem entrou ----------
   O login é o do Firebase, e o perfil (nome, perfil e permissões) fica na coleção "users", com o id da conta.
   Quem entra sem perfil ganha um: o primeiro a entrar vira Dono (ou só o e-mail de config.js → emailDoDono);
   os outros entram como Balcão, o perfil principal, até o dono mudar. */
let fbProfileBusy = false;
async function evaluateFirebaseProfile(){
  if (storageMode !== 'firebase' || !db || !db.auth || !loaded.users) return;
  const user = db.auth.user();
  if (!user) return;
  const prof = state.users.find(u => u.id === user.uid);
  const now = new Date().toISOString();
  if (prof) {
    if (prof.status === 'inativo') { logout('Seu acesso foi desativado. Fale com o dono do sistema.'); return; }
    const first = !currentUser || currentUser.pendingProfile;
    currentUser = Object.assign(userView(prof), { email: user.email });
    if (first) {
      enterApp();
      toast('Olá, ' + currentUser.name + '!');
      db.collection('users').doc(user.uid).update({ lastLoginAt: now }).catch(() => {});
    } else renderUserChip();
    return;
  }
  if (fbProfileBusy) return;
  fbProfileBusy = true;
  const base = { name: String(user.email || 'Usuário').split('@')[0], email: user.email || null, status: 'ativo', createdAt: now, lastLoginAt: now };
  const profileFor = role => Object.assign({}, base, { role, perms: roleDefaults(role), admin: role === 'dono' });
  try {
    const hasOwner = state.users.some(u => managesUsers(u) && isActiveUser(u));
    const cfgOwner = normalizeUsername((window.APP_CONFIG || {}).emailDoDono || '');
    const becomeOwner = !hasOwner && (!cfgOwner || cfgOwner === normalizeUsername(user.email));
    if (becomeOwner) {
      try {
        // meta/dono marca que o sistema já tem dono: as regras do Firebase só deixam isso acontecer uma vez
        await db.setMany([{ col: 'meta', id: 'dono', data: { uid: user.uid, email: user.email || null, at: now } }, { col: 'users', id: user.uid, data: profileFor('dono') }]);
        return;
      } catch (e) { console.warn('Não deu para criar o perfil de dono; entra como Balcão.', e); }
    }
    await db.collection('users').doc(user.uid).set(profileFor('balcao'));
  } catch (e) {
    console.error(e);
    toast(errMsg(e, 'Não foi possível preparar o seu perfil. Confira a internet e as regras do Firebase.'), 'error');
  } finally { fbProfileBusy = false; }
}

/* ---------- Usuários e permissões (Configurações) ---------- */
function fbMode(){ return storageMode === 'firebase' && db && db.auth; }
function renderUsersPanel(){
  const panel = $('#usersPanel');
  const show = usesAppLogin() || !!fbMode();
  panel.style.display = show ? '' : 'none';
  if (!show) return;
  const admin = can('usuarios');
  const fb = !!fbMode();
  $('#btnNewUser').style.display = admin ? '' : 'none';
  setText('usersNote', admin
    ? 'Cada pessoa entra com o próprio ' + (fb ? 'e-mail' : 'usuário ou e-mail') + ' e senha, e as vendas registram quem atendeu. O perfil define o que ela pode fazer: Balcão (o principal), Funcionário, Gerente ou Dono. Em Permissões dá para liberar ou tirar cada coisa.'
    : 'Só quem tem a permissão "Criar usuários e dar permissões" mexe nos usuários. Você pode trocar a sua senha' + (fb ? '.' : ' e o seu e-mail.'));
  const me = currentUser && state.users.find(u => u.id === currentUser.id);
  $('#btnMyEmail').style.display = fb ? 'none' : '';
  setText('btnMyEmail', me && me.email ? 'Trocar meu e-mail' : 'Cadastrar meu e-mail');
  setText('myAccessInfo', currentUser ? 'Você: ' + (me ? roleLabelOf(me) : (ROLES[currentUser.role] || {}).label || '') : '');

  const pending = state.users.filter(u => u.status === 'pendente').sort((x, y) => String(x.requestedAt || '').localeCompare(String(y.requestedAt || '')));
  const pendBox = $('#pendingUsers');
  pendBox.style.display = admin && pending.length ? '' : 'none';
  pendBox.innerHTML = admin && pending.length ? `
    <div class="pending-title">Aguardando aprovação (${pending.length})</div>
    ${pending.map(u => `
      <div class="list-row">
        <div class="lr-main">
          <div class="name">${esc(u.name || loginLabel(u))}</div>
          <div class="meta">${loginIdsHTML(u)}${u.requestedAt ? ' — pediu em ' + fmtDate(u.requestedAt) + ' às ' + fmtTime(u.requestedAt) : ''}</div>
        </div>
        <div class="row-actions">
          <button class="btn btn-outline btn-xs" data-ureject="${u.id}">Recusar</button>
          <button class="btn btn-primary btn-xs" data-uapprove="${u.id}">Aprovar</button>
        </div>
      </div>`).join('')}` : '';

  const managers = activeAdminsCount();
  const rank = u => ROLE_ORDER.length - ROLE_ORDER.indexOf(userRoleOf(u));
  const list = state.users.filter(u => u.status !== 'pendente' && u.id !== DEFAULT_ADMIN_ID)
    .sort((a, b) => (a.status === 'inativo') - (b.status === 'inativo') || rank(a) - rank(b) || byName(a, b));
  $('#usersList').innerHTML = list.map(u => {
    const isMe = currentUser && u.id === currentUser.id;
    const off = u.status === 'inativo';
    const lastManager = managesUsers(u) && managers <= 1;
    const role = userRoleOf(u);
    const perms = userPermsOf(u);
    const extras = PERM_LIST.filter(([k]) => perms[k]).map(([, l]) => l);
    return `
      <div class="list-row user-row${off ? ' is-off' : ''}">
        <div class="lr-main">
          <div class="name">${esc(u.name || loginLabel(u))} <span class="tag role-tag role-${role}">${esc(roleLabelOf(u))}</span>${isMe ? ' <span class="tag ok">Você</span>' : ''}${off ? ' <span class="tag neutral">Desativado</span>' : ''}</div>
          <div class="meta">${loginIdsHTML(u)}${u.lastLoginAt ? ' — último acesso ' + fmtDate(u.lastLoginAt) + ' às ' + fmtTime(u.lastLoginAt) : ''}</div>
          <div class="meta perm-summary">${role === 'dono' && !isCustomPerms(u) ? 'Pode tudo.' : 'Vende' + (extras.length ? ' · ' + esc(extras.join(' · ')) : ' (só vendas)') }</div>
        </div>
        <div class="row-actions">
          ${admin && !off ? `<button class="btn btn-outline btn-xs" data-uperms="${u.id}">Permissões</button>` : ''}
          ${admin && !isMe && !off && !fb ? `<button class="btn btn-outline btn-xs" data-uemail="${u.id}">E-mail</button>` : ''}
          ${admin && !isMe && !off ? `<button class="btn btn-outline btn-xs" data-ureset="${u.id}">${fb ? 'Redefinir senha' : 'Nova senha'}</button>` : ''}
          ${admin && off ? `<button class="btn btn-outline btn-xs" data-ureactivate="${u.id}">Reativar</button>` : ''}
          ${admin && !isMe && !lastManager && !off ? `<button class="icon-btn" data-udel="${u.id}" aria-label="${fb ? 'Desativar' : 'Remover'} usuário" title="${fb ? 'Desativar' : 'Remover'}">✕</button>` : ''}
        </div>
      </div>`;
  }).join('');
}

async function approveUser(id){
  const u = state.users.find(x => x.id === id);
  if (!u || !requireDb()) return;
  try {
    await withSave(() => db.collection('users').doc(id).update({ status: 'ativo', approvedAt: new Date().toISOString(), approvedBy: currentUser ? currentUser.name : '', role: userRoleOf(u) === 'dono' ? 'dono' : 'balcao', perms: roleDefaults(userRoleOf(u) === 'dono' ? 'dono' : 'balcao') }));
    toast('Conta de ' + (u.name || loginLabel(u)) + ' aprovada como Balcão. Já pode entrar.');
  } catch (e) { toast(errMsg(e, 'Não foi possível aprovar a conta.'), 'error'); }
}

async function rejectUser(id){
  const u = state.users.find(x => x.id === id);
  if (!u || !requireDb()) return;
  const ok = await confirmDialog({ title: 'Recusar conta?', message: 'O pedido de ' + (u.name || loginLabel(u)) + ' (' + (u.username ? 'usuário ' + u.username : 'e-mail ' + u.email) + ') será apagado.', okLabel: 'Recusar', danger: true });
  if (!ok) return;
  try { await withSave(() => db.collection('users').doc(id).delete()); toast('Pedido recusado.'); }
  catch (e) { toast(errMsg(e, 'Não foi possível recusar a conta.'), 'error'); }
}

// Escolha do perfil e das permissões (na criação e na edição do usuário)
function permsEditorHTML(){
  return `
    <label class="field-label">Perfil</label>
    <div class="role-grid" id="peRoles">${ROLE_ORDER.map(r => `
      <button type="button" class="role-opt" data-role="${r}">
        <b>${esc(ROLES[r].label)}${r === 'balcao' ? ' <span class="tag neutral">principal</span>' : ''}</b>
        <span>${esc(ROLES[r].desc)}</span>
      </button>`).join('')}
    </div>
    <div class="label-row perm-head">
      <label class="field-label">Permissões <span class="muted" id="peCustom"></span></label>
      <button type="button" class="link-btn" id="peReset" hidden>Voltar ao padrão do perfil</button>
    </div>
    <div class="perm-list" id="pePerms">${PERM_LIST.map(([k, l, h]) => `
      <label class="perm-item"><input type="checkbox" data-perm="${k}"><span><b>${esc(l)}</b>${h ? '<small>' + esc(h) + '</small>' : ''}</span></label>`).join('')}
    </div>
    <p class="hint">Todos podem fazer vendas (à vista) e ver o Início. O que não estiver marcado fica escondido para a pessoa.</p>`;
}
function bindPermsEditor(sheet, st, opts){
  opts = opts || {};
  const sync = () => {
    $$('#peRoles .role-opt', sheet).forEach(b => { const on = b.dataset.role === st.role; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); });
    $$('#pePerms [data-perm]', sheet).forEach(c => {
      c.checked = !!st.perms[c.dataset.perm];
      // quem está editando a si mesmo e é o último que gerencia usuários não pode tirar essa permissão
      c.disabled = !!(opts.lockUsuarios && c.dataset.perm === 'usuarios');
    });
    const custom = !samePerms(st.perms, roleDefaults(st.role));
    setTextIn(sheet, '#peCustom', custom ? '(personalizado)' : '');
    $('#peReset', sheet).hidden = !custom;
  };
  $('#peRoles', sheet).addEventListener('click', e => {
    const b = e.target.closest('[data-role]');
    if (!b) return;
    st.role = b.dataset.role;
    st.perms = roleDefaults(st.role);
    if (opts.lockUsuarios) st.perms.usuarios = true;
    sync();
  });
  $('#pePerms', sheet).addEventListener('change', e => {
    const c = e.target.closest('[data-perm]');
    if (c) { st.perms[c.dataset.perm] = c.checked; sync(); }
  });
  $('#peReset', sheet).addEventListener('click', () => { st.perms = roleDefaults(st.role); if (opts.lockUsuarios) st.perms.usuarios = true; sync(); });
  sync();
}
function setTextIn(root, sel, t){ const el = $(sel, root); if (el) el.textContent = t; }

function openNewUser(){
  if (!can('usuarios')) { noPermission('criar usuários'); return; }
  const fb = !!fbMode();
  const st = { role: 'balcao', perms: roleDefaults('balcao') };
  const sheet = openModal(`
    <h3>Novo usuário</h3>
    <div class="sub">A pessoa vai entrar com ${fb ? 'este e-mail' : 'este usuário (ou e-mail)'} e a senha. Depois você pode mudar o perfil e as permissões.</div>
    <label class="field-label" for="nuName">Nome</label>
    <input type="text" id="nuName" placeholder="Ex: Maria" autocomplete="off">
    <label class="field-label" for="nuUser">${fb ? 'E-mail (para entrar)' : 'Usuário ou e-mail (para entrar)'}</label>
    <input type="${fb ? 'email' : 'text'}" id="nuUser" inputmode="email" placeholder="${fb ? 'maria@gmail.com' : 'Ex: maria ou maria@gmail.com'}" autocomplete="off" autocapitalize="none" spellcheck="false">
    <div class="row-2">
      <div><label class="field-label" for="nuPass">Senha</label><input type="password" id="nuPass" autocomplete="new-password"></div>
      <div><label class="field-label" for="nuPass2">Repita a senha</label><input type="password" id="nuPass2" autocomplete="new-password"></div>
    </div>
    ${fb ? '<p class="hint">No Firebase a senha precisa ter pelo menos 6 caracteres.</p>' : ''}
    ${permsEditorHTML()}
    <div class="modal-actions">
      <button class="btn btn-outline" data-close>Cancelar</button>
      <button class="btn btn-primary" data-primary id="nuOk">Criar usuário</button>
    </div>`);
  bindPermsEditor(sheet, st);
  $('#nuOk', sheet).addEventListener('click', async ev => {
    if (!requireDb()) return;
    const name = $('#nuName', sheet).value.trim();
    const p1 = $('#nuPass', sheet).value, p2 = $('#nuPass2', sheet).value;
    if (!name) { toast('Digite o nome.', 'error'); return; }
    const role = st.role, perms = Object.assign({}, st.perms);
    const now = new Date().toISOString();
    if (fb) {
      const email = normalizeUsername($('#nuUser', sheet).value);
      if (!isValidEmail(email)) { toast('Digite um e-mail válido, como maria@gmail.com.', 'error'); return; }
      if (state.users.some(u => normalizeUsername(u.email) === email)) { toast('Já existe um usuário com esse e-mail.', 'error'); return; }
      if (p1.length < 6) { toast('No Firebase a senha precisa ter pelo menos 6 caracteres.', 'error'); return; }
      if (p1 !== p2) { toast('As senhas não conferem.', 'error'); return; }
      ev.target.disabled = true; ev.target.textContent = 'Criando…';
      try {
        const uid = await db.auth.createAccount(email, p1);
        await withSave(() => db.collection('users').doc(uid).set({ name, email, role, perms, admin: !!perms.usuarios, status: 'ativo', createdAt: now, createdBy: currentUser ? currentUser.name : '' }));
        closeModal();
        toast('Usuário ' + email + ' criado como ' + ROLES[role].label + '.');
      } catch (ex) {
        ev.target.disabled = false; ev.target.textContent = 'Criar usuário';
        const code = ex && ex.code || '';
        toast(code === 'auth/email-already-in-use'
          ? 'Esse e-mail já tem conta no Firebase. Peça para a pessoa entrar uma vez: ela aparece aqui como Balcão e você ajusta as permissões.'
          : code === 'auth/operation-not-allowed' ? 'Ative o login por e-mail e senha no Firebase (Authentication → Sign-in method).'
          : code === 'auth/weak-password' ? 'Senha fraca: use pelo menos 6 caracteres.'
          : errMsg(ex, 'Não foi possível criar o usuário.'), 'error');
      }
      return;
    }
    const idr = parseLoginId($('#nuUser', sheet).value);
    if (idr.error) { toast(idr.error, 'error'); return; }
    if (loginIdTaken(idr)) { toast(idr.email ? 'Já existe uma conta com esse e-mail.' : 'Já existe alguém com esse usuário.', 'error'); return; }
    if (p1.length < 4) { toast('A senha precisa ter pelo menos 4 caracteres.', 'error'); return; }
    if (p1 !== p2) { toast('As senhas não conferem.', 'error'); return; }
    ev.target.disabled = true;
    try {
      const data = Object.assign({ name, admin: !!perms.usuarios, role, perms, createdAt: now }, idr, await makeSecret(p1));
      let code = null;
      if (perms.usuarios) { code = newRecoveryCode(); data.recovery = await makeSecret(normalizeCode(code)); }
      await withSave(() => db.collection('users').add(data));
      closeModal();
      toast('Conta ' + (idr.username || idr.email) + ' criada como ' + ROLES[role].label + '.');
      if (code) showRecoveryCode(code, name);
    } catch (ex) {
      ev.target.disabled = false;
      toast(errMsg(ex, 'Não foi possível criar o usuário.'), 'error');
    }
  });
}

// Editar nome, perfil e permissões de um usuário
function openUserPerms(id){
  if (!can('usuarios')) { noPermission('mudar permissões'); return; }
  const u = state.users.find(x => x.id === id);
  if (!u) return;
  const isMe = currentUser && u.id === currentUser.id;
  const lastManager = managesUsers(u) && activeAdminsCount() <= 1;
  const st = { role: userRoleOf(u), perms: userPermsOf(u) };
  const sheet = openModal(`
    <h3>Permissões de ${esc(u.name || loginLabel(u))}</h3>
    <div class="sub">${esc(loginLabel(u))}${isMe ? ' — este é você' : ''}. As mudanças valem na hora, até para quem já está com o sistema aberto.</div>
    <label class="field-label" for="upName">Nome</label>
    <input type="text" id="upName" value="${esc(u.name || '')}" autocomplete="off">
    ${permsEditorHTML()}
    ${lastManager ? '<p class="hint">' + (isMe ? 'Você é' : 'Esta pessoa é') + ' a única que gerencia usuários, então essa permissão fica marcada.</p>' : ''}
    <div class="modal-actions">
      <button class="btn btn-outline" data-close>Cancelar</button>
      <button class="btn btn-primary" data-primary id="upOk">Salvar</button>
    </div>`);
  bindPermsEditor(sheet, st, { lockUsuarios: lastManager });
  $('#upOk', sheet).addEventListener('click', async ev => {
    if (!requireDb()) return;
    const name = $('#upName', sheet).value.trim();
    if (!name) { toast('Digite o nome.', 'error'); return; }
    const perms = Object.assign({}, st.perms);
    if (lastManager) perms.usuarios = true;
    const patch = { name, role: st.role, perms, admin: !!perms.usuarios };
    let code = null;
    if (!fbMode() && perms.usuarios && !u.recovery) { code = newRecoveryCode(); patch.recovery = await makeSecret(normalizeCode(code)); }
    ev.target.disabled = true;
    try {
      await withSave(() => db.collection('users').doc(u.id).update(patch));
      closeModal();
      toast(name + ' agora é ' + ROLES[st.role].label + (samePerms(perms, roleDefaults(st.role)) ? '' : ' (personalizado)') + '.');
      if (code) showRecoveryCode(code, name);
    } catch (ex) { ev.target.disabled = false; toast(errMsg(ex, 'Não foi possível salvar as permissões.'), 'error'); }
  });
}

function openPasswordChange(targetId){
  const u = state.users.find(x => x.id === targetId);
  if (!u) return;
  const self = currentUser && u.id === currentUser.id;
  if (!self && !can('usuarios')) { noPermission('trocar a senha de outra pessoa'); return; }
  // Firebase: a senha é trocada pelo link que o Firebase manda por e-mail
  if (fbMode()) {
    const email = self ? ((db.auth.user() || {}).email || u.email) : u.email;
    if (!email) { toast('Este usuário não tem e-mail cadastrado.', 'error'); return; }
    confirmDialog({ title: self ? 'Trocar minha senha?' : 'Redefinir a senha de ' + (u.name || email) + '?', message: 'O Firebase vai mandar para ' + email + ' um e-mail com o link para criar uma senha nova.', okLabel: 'Mandar e-mail' }).then(async ok => {
      if (!ok) return;
      try { await db.auth.sendReset(email); toast('E-mail enviado para ' + email + '. Confira também a caixa de spam.'); }
      catch (ex) { toast(errMsg(ex, 'Não foi possível mandar o e-mail.'), 'error'); }
    });
    return;
  }
  const sheet = openModal(`
    <h3>${self ? 'Trocar minha senha' : 'Nova senha para ' + esc(u.name || loginLabel(u))}</h3>
    <div class="sub">${self ? 'Confirme a senha atual e escolha uma nova.' : 'Passe a nova senha para a pessoa. Ela pode trocar depois.'}</div>
    ${self ? '<label class="field-label" for="pcOld">Senha atual</label><input type="password" id="pcOld" autocomplete="current-password">' : ''}
    <div class="row-2">
      <div><label class="field-label" for="pcNew">Nova senha</label><input type="password" id="pcNew" autocomplete="new-password"></div>
      <div><label class="field-label" for="pcNew2">Repita a senha</label><input type="password" id="pcNew2" autocomplete="new-password"></div>
    </div>
    <div class="modal-actions">
      <button class="btn btn-outline" data-close>Cancelar</button>
      <button class="btn btn-primary" data-primary id="pcOk">Salvar senha</button>
    </div>`);
  $('#pcOk', sheet).addEventListener('click', async ev => {
    if (!requireDb()) return;
    const p1 = $('#pcNew', sheet).value, p2 = $('#pcNew2', sheet).value;
    if (p1.length < 4) { toast('A senha precisa ter pelo menos 4 caracteres.', 'error'); return; }
    if (p1 !== p2) { toast('As senhas não conferem.', 'error'); return; }
    ev.target.disabled = true;
    try {
      if (self && !(await checkSecret(u, $('#pcOld', sheet).value))) { toast('A senha atual está errada.', 'error'); return; }
      await withSave(async () => db.collection('users').doc(u.id).update(await makeSecret(p1)));
      closeModal();
      toast(self ? 'Sua senha foi alterada.' : 'Nova senha definida para ' + (u.name || loginLabel(u)) + '.');
    } catch (ex) { toast(errMsg(ex, 'Não foi possível alterar a senha.'), 'error'); }
    finally { ev.target.disabled = false; }
  });
}

// Dá para adicionar um e-mail a contas que já existem (criadas só com usuário)
function openEmailChange(targetId){
  const u = state.users.find(x => x.id === targetId);
  if (!u) return;
  const self = currentUser && u.id === currentUser.id;
  if (!self && !can('usuarios')) { noPermission('mudar o e-mail de outra pessoa'); return; }
  const who = u.name || loginLabel(u);
  const sheet = openModal(`
    <h3>${u.email ? 'Trocar e-mail' : 'Cadastrar e-mail'}${self ? '' : ' de ' + esc(who)}</h3>
    <div class="sub">${self ? 'Com o e-mail cadastrado, você pode entrar usando o e-mail no lugar do usuário.' : who + ' vai poder entrar usando este e-mail.'}${u.email && u.username ? ' Deixe em branco para tirar o e-mail.' : ''}</div>
    <label class="field-label" for="emNew">E-mail</label>
    <input type="email" id="emNew" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" placeholder="nome@gmail.com" value="${esc(u.email || '')}">
    ${self ? '<label class="field-label" for="emPass">Sua senha (para confirmar)</label><input type="password" id="emPass" autocomplete="current-password">' : ''}
    <div class="modal-actions">
      <button class="btn btn-outline" data-close>Cancelar</button>
      <button class="btn btn-primary" data-primary id="emOk">Salvar e-mail</button>
    </div>`);
  $('#emOk', sheet).addEventListener('click', async ev => {
    if (!requireDb()) return;
    const v = normalizeUsername($('#emNew', sheet).value);
    if (!v && !u.username) { toast('Esta conta entra só pelo e-mail: ele não pode ficar em branco.', 'error'); return; }
    if (v && !isValidEmail(v)) { toast('Digite um e-mail válido, como nome@gmail.com.', 'error'); return; }
    if (v && loginIdTaken({ email: v }, u.id)) { toast('Já existe outra conta com esse e-mail.', 'error'); return; }
    if (v === (u.email || '')) { closeModal(); return; }
    ev.target.disabled = true;
    try {
      if (self && !(await checkSecret(u, $('#emPass', sheet).value))) { toast('A senha está errada.', 'error'); return; }
      await withSave(() => db.collection('users').doc(u.id).update({ email: v || null }));
      closeModal();
      toast(v ? (self ? 'E-mail salvo. Agora você pode entrar com ' + v + '.' : 'E-mail de ' + who + ' salvo.') : 'E-mail removido.');
    } catch (ex) { toast(errMsg(ex, 'Não foi possível salvar o e-mail.'), 'error'); }
    finally { ev.target.disabled = false; }
  });
}

// Remover (modo local) ou desativar (Firebase, onde a conta de login não pode ser apagada pelo sistema)
async function deleteUser(id){
  const u = state.users.find(x => x.id === id);
  if (!u || !requireDb()) return;
  if (!can('usuarios')) { noPermission('remover usuários'); return; }
  if (managesUsers(u) && activeAdminsCount() <= 1) { toast('Precisa sobrar pelo menos uma pessoa que gerencia usuários.', 'error'); return; }
  const fb = !!fbMode();
  const who = u.name || loginLabel(u);
  const ok = await confirmDialog({
    title: fb ? 'Desativar usuário?' : 'Remover usuário?',
    message: who + ' não vai mais conseguir entrar no sistema. As vendas feitas por essa pessoa continuam registradas.' + (fb ? ' Dá para reativar depois.' : ''),
    okLabel: fb ? 'Desativar' : 'Remover', danger: true
  });
  if (!ok) return;
  try {
    if (fb) await withSave(() => db.collection('users').doc(id).update({ status: 'inativo', disabledAt: new Date().toISOString(), disabledBy: currentUser ? currentUser.name : '' }));
    else await withSave(() => db.collection('users').doc(id).delete());
    toast(fb ? who + ' foi desativado.' : 'Usuário removido.');
  } catch (e) { toast(errMsg(e, 'Não foi possível ' + (fb ? 'desativar' : 'remover') + ' o usuário.'), 'error'); }
}
async function reactivateUser(id){
  const u = state.users.find(x => x.id === id);
  if (!u || !requireDb() || !can('usuarios')) return;
  try { await withSave(() => db.collection('users').doc(id).update({ status: 'ativo' })); toast((u.name || loginLabel(u)) + ' pode entrar de novo.'); }
  catch (e) { toast(errMsg(e, 'Não foi possível reativar o usuário.'), 'error'); }
}

/* ---------- Eventos ---------- */
$('#loginForm').addEventListener('submit', submitLogin);
$('#btnForgot').addEventListener('click', openRecovery);
$('#btnNewpassBackup').addEventListener('click', () => $('#newpassBackupFile').click());
$('#newpassBackupFile').addEventListener('change', e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) loadBackupAtStart(f); });
$('#btnNewpassBack').addEventListener('click', () => { pendingUserId = null; showAuthScreen('login'); });
$('#btnLogoutTop').addEventListener('click', () => logout());
$('#btnNewUser').addEventListener('click', openNewUser);
$('#btnMyPassword').addEventListener('click', () => { if (currentUser) openPasswordChange(currentUser.id); });
$('#btnMyEmail').addEventListener('click', () => { if (currentUser) openEmailChange(currentUser.id); });
$('#usersList').addEventListener('click', e => {
  const r = e.target.closest('[data-ureset]'); if (r) { openPasswordChange(r.dataset.ureset); return; }
  const em = e.target.closest('[data-uemail]'); if (em) { openEmailChange(em.dataset.uemail); return; }
  const d = e.target.closest('[data-udel]'); if (d) { deleteUser(d.dataset.udel); return; }
  const pe = e.target.closest('[data-uperms]'); if (pe) { openUserPerms(pe.dataset.uperms); return; }
  const ra = e.target.closest('[data-ureactivate]'); if (ra) { reactivateUser(ra.dataset.ureactivate); return; }
});
$('#pendingUsers').addEventListener('click', e => {
  const ap = e.target.closest('[data-uapprove]'); if (ap) { approveUser(ap.dataset.uapprove); return; }
  const rj = e.target.closest('[data-ureject]'); if (rj) { rejectUser(rj.dataset.ureject); return; }
});
