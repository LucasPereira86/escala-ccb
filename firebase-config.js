/* Escala CCB: conexão com o Firebase, login e gravação dos dados */

const firebaseConfig = {
    apiKey: "AIzaSyAthMf4xEznaz7TRo-U36Je7UsNxOHe_q8",
    authDomain: "escala-ccb.firebaseapp.com",
    databaseURL: "https://escala-ccb-default-rtdb.firebaseio.com",
    projectId: "escala-ccb",
    storageBucket: "escala-ccb.firebasestorage.app",
    messagingSenderId: "446919518418",
    appId: "1:446919518418:web:35ed5dc07a153b9f2c250b",
    measurementId: "G-1NGBPJHNGQ"
};

const DEFAULT_ACCESS_CODE = 'CCB2026';

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const database = firebase.database();
let currentUser = null;

// ---------- Dados da conta ----------

function getDataPath() {
    return `users/${currentUser.uid}/church_data`;
}

// Em caso de falha lança erro, para o app não abrir vazio e
// sobrescrever o que está no banco.
async function loadAllData() {
    const snapshot = await database.ref(getDataPath()).once('value');
    return snapshot.val() || {};
}

async function saveData(key, value) {
    try {
        await database.ref(`${getDataPath()}/${key}`).set(value);
        return true;
    } catch (error) {
        console.error(`Erro ao salvar ${key}:`, error);
        return false;
    }
}

// ---------- Administrador ----------

// O administrador é definido à mão no console do Firebase, em
// settings/adminUid. Nenhuma conta consegue se tornar administradora pelo site.
async function checkIsAdmin() {
    try {
        const snapshot = await database.ref('settings/adminUid').once('value');
        return snapshot.val() === currentUser.uid;
    } catch (error) {
        console.error('Erro ao verificar administrador:', error);
        return false;
    }
}

async function getGlobalAccessCode() {
    const snapshot = await database.ref('settings/accessCode').once('value');
    return snapshot.val() || DEFAULT_ACCESS_CODE;
}

async function saveGlobalAccessCode(code) {
    try {
        await database.ref('settings/accessCode').set(code);
        return true;
    } catch (error) {
        console.error('Erro ao salvar código de acesso:', error);
        return false;
    }
}

// Copia os dados da versão antiga, que era compartilhada, para esta conta
async function restorePreviousData() {
    const snapshot = await database.ref('church_data').once('value');
    if (!snapshot.val()) return false;
    await database.ref(getDataPath()).set(snapshot.val());
    return true;
}

// ---------- Login ----------

const AUTH_ERRORS = {
    'auth/email-already-in-use': 'Este email já está cadastrado.',
    'auth/invalid-email': 'Email inválido.',
    'auth/weak-password': 'Senha muito fraca. Use pelo menos 6 caracteres.',
    'auth/user-disabled': 'Esta conta foi desativada.',
    'auth/user-not-found': 'Usuário não encontrado.',
    'auth/wrong-password': 'Senha incorreta.',
    'auth/invalid-credential': 'Email ou senha incorretos.',
    'auth/invalid-login-credentials': 'Email ou senha incorretos.',
    'auth/network-request-failed': 'Sem conexão com a internet.',
    'auth/too-many-requests': 'Muitas tentativas. Aguarde um momento e tente de novo.'
};

// Devolve a mensagem de erro, ou texto vazio se deu certo
async function runAuth(action) {
    try {
        await action();
        return '';
    } catch (error) {
        console.error(error);
        return AUTH_ERRORS[error.code] || 'Não foi possível concluir. Tente de novo.';
    }
}
