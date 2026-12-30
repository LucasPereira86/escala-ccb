/* Escala CCB: membros, escalas e telas */

const MONTH_NAMES = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];
const DAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const TURNS = { 'Manhã': 'de manhã', 'Tarde': 'à tarde', 'Noite': 'à noite' };

// Dias de culto de quem ainda não escolheu os seus em Ajustes
const DEFAULT_SERVICE_DAYS = [
    { weekday: 3, turn: 'Noite', youth: false },
    { weekday: 0, turn: 'Manhã', youth: true },
    { weekday: 0, turn: 'Noite', youth: false }
];

// Listas de membros, com os mesmos nomes usados no banco
const LISTS = {
    porteiros: { title: 'Porteiros', one: 'Porteiro (irmão)' },
    auxiliares: { title: 'Auxiliares da porta', one: 'Auxiliar da porta (irmã)' },
    som: { title: 'Operadores de som', one: 'Operador de som (irmão)' },
    brigadista_irmao: { title: 'Brigadistas (irmãos)', one: 'Brigadista (irmão)' },
    brigadista_irma: { title: 'Brigadistas (irmãs)', one: 'Brigadista (irmã)' }
};

const BLUE = [30, 64, 175];
const PINK = [199, 21, 133];
const PURPLE = [75, 0, 130];
const LIGHT_PINK = [255, 240, 245];

const splitTables = (fields, word, fill) => [
    { title: regularTitle(word), fields, fill, filter: s => !isYouth(s) },
    { title: youthTitle, fields, fill, filter: isYouth, hideSingleType: true }
];

// Tipos de escala. `key`, `field` e `prefix` são o formato salvo no banco: não mudar.
const SCHEDULES = [
    {
        id: 'porta', key: 'schedules', prefix: '', title: 'Porteiros e auxiliares', conflictsWith: 'som',
        slots: [
            { field: 'porteiroPrincipal', label: 'Porteiro Principal', list: 'porteiros' },
            { field: 'porteiroLateral', label: 'Porteiro Lateral', list: 'porteiros' },
            { field: 'auxiliarPrincipal', label: 'Auxiliar Principal', list: 'auxiliares' },
            { field: 'auxiliarLateral', label: 'Auxiliar Lateral', list: 'auxiliares' }
        ],
        pdfs: [
            {
                label: 'PDF dos irmãos', title: 'Escala dos Irmãos (Porteiros)', file: 'Escala_Porteiros',
                orientation: 'portrait', color: BLUE,
                tables: splitTables(['porteiroPrincipal', 'porteiroLateral'], 'REGULARES')
            },
            {
                label: 'PDF das irmãs', title: 'Escala das Irmãs (Auxiliares da Porta)', file: 'Escala_Auxiliares',
                orientation: 'portrait', color: PINK,
                tables: splitTables(['auxiliarPrincipal', 'auxiliarLateral'], 'REGULARES', LIGHT_PINK)
            }
        ]
    },
    {
        id: 'som', key: 'som_schedules', prefix: 'som-', title: 'Som', conflictsWith: 'porta', allowConflict: true,
        slots: [{ field: 'operadorSom', label: 'Operador de Som', list: 'som' }],
        pdfs: [{
            label: 'PDF', title: 'Escala de Operadores de Som', file: 'Escala_Som_CCB',
            orientation: 'landscape', color: PURPLE,
            tables: splitTables(['operadorSom'], 'NOTURNOS')
        }]
    },
    {
        id: 'brigadista', key: 'brigadista_schedules', prefix: '', title: 'Brigadistas',
        slots: [
            { field: 'brigadistaIrmao', label: 'Brigadista (Irmão)', list: 'brigadista_irmao' },
            { field: 'brigadistaIrma', label: 'Brigadista (Irmã)', list: 'brigadista_irma' }
        ],
        pdfs: [{
            label: 'PDF', title: 'Escala de Brigadistas', file: 'Escala_Brigadistas_CCB',
            orientation: 'portrait', color: [220, 53, 69],
            tables: [
                { title: 'ESCALA DOS IRMÃOS (Brigadistas)', fields: ['brigadistaIrmao'], color: BLUE, skipEmpty: true },
                { title: 'ESCALA DAS IRMÃS (Brigadistas)', fields: ['brigadistaIrma'], color: PINK, fill: LIGHT_PINK, skipEmpty: true }
            ]
        }]
    }
];

const DEFAULT_INFO = {
    name: 'Congregação Cristã no Brasil',
    city: 'Ituiutaba-MG',
    neighborhood: 'Novo Tempo II'
};

let state = null;        // { info, service_days, members, schedules, som_schedules, brigadista_schedules }
let daysSaved = false;   // os dias de culto já foram gravados nesta conta
let isAdmin = false;
let accessCode = '';
let form = null;         // escala aberta: { def, month, year, days, services: [{campo: nome}], dirty, outdated, manual }
let marked = '';          // nome destacado na escala
let picking = null;      // vaga aberta na janela de escolha: { index, slot }
let editing = null;      // membro aberto na janela: { list, member } ou null para um novo
let draftServices = [];  // dias de culto em edição nos Ajustes
let draftDates = [];     // períodos indisponíveis na janela do membro

// ---------- Auxiliares ----------

const $ = id => document.getElementById(id);
// Ignora acento, maiúsculas e espaços a mais: é assim que se reconhece a mesma pessoa em duas escalas
const normalizeName = name => plain(name || '').replace(/\s+/g, ' ');
const sameId = (a, b) => String(a) === String(b);
const byName = (a, b) => a.name.localeCompare(b.name, 'pt-BR');
const toList = value => value ? Object.values(value).filter(Boolean) : [];
const pad = n => String(n).padStart(2, '0');
const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const getSchedule = (def, month, year) => state[def.key].find(s => s.month === month && s.year === year);
const getDef = id => SCHEDULES.find(d => d.id === id);

const esc = text => String(text ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Todos os membros, cada um com a lista em que está. O objeto é uma cópia rasa.
const allMembers = (lists = Object.keys(LISTS)) =>
    lists.flatMap(list => state.members[list].map(m => ({ ...m, list })));

function isUnavailable(member, date) {
    const day = isoDate(date);
    return toList(member.unavailable).some(p => day >= p.from && day <= p.to);
}

function periodLabel({ from, to }) {
    const year = new Date().getFullYear();
    const short = iso => {
        const [y, m, d] = iso.split('-');
        return `${d}/${m}${Number(y) === year ? '' : '/' + y}`;
    };
    return from === to ? short(from) : `${short(from)} a ${short(to)}`;
}

let toastTimer;
function toast(message, isError) {
    $('toast').textContent = message;
    $('toast').className = 'toast visible' + (isError ? ' error' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('toast').className = 'toast'; }, isError ? 7000 : 4000);
}

function ask(title, text, action, danger) {
    $('ask-title').textContent = title;
    $('ask-text').textContent = text;
    $('ask-ok').textContent = action;
    $('ask-ok').className = danger ? 'btn danger' : 'btn primary';
    const dialog = $('ask-dialog');
    dialog.returnValue = '';
    dialog.showModal();
    return new Promise(resolve =>
        dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true }));
}

async function busy(button, action) {
    button.disabled = true;
    try {
        return await action();
    } finally {
        button.disabled = false;
    }
}

const saveFailed = () => toast('Não foi possível salvar. Verifique a conexão e tente de novo.', true);

// ---------- Entrada ----------

function showScreen(name) {
    ['loading', 'login', 'app'].forEach(s => { $(`${s}-screen`).hidden = s !== name; });
}

auth.onAuthStateChanged(user => {
    currentUser = user;
    state = null;
    form = null;
    if (user) {
        openApp();
    } else {
        // Não deixa a senha no campo depois de sair
        $('form-entrar').reset();
        $('form-criar').reset();
        renderEntry();
        showScreen('login');
    }
});

async function openApp() {
    let isNew;
    showScreen('loading');
    $('loading-text').textContent = 'Carregando';
    $('loading-retry').hidden = true;
    try {
        const data = await loadAllData();
        isAdmin = await checkIsAdmin();
        accessCode = isAdmin ? await getGlobalAccessCode() : '';

        const { accessCode: _old, ...info } = data.info || {};
        const serviceDays = toList(data.service_days);
        state = {
            info: { ...DEFAULT_INFO, ...info },
            service_days: serviceDays.length ? serviceDays : DEFAULT_SERVICE_DAYS,
            members: { ...data.members }
        };
        isNew = !data.info && !data.members;
        daysSaved = serviceDays.length > 0;
        if (isNew) suggestPlace();
        Object.keys(LISTS).forEach(list => { state.members[list] = toList(state.members[list]); });
        SCHEDULES.forEach(def => { state[def.key] = toList(data[def.key]); });
    } catch (error) {
        console.error('Erro ao carregar dados:', error);
        $('loading-text').textContent = 'Não foi possível carregar os dados. Verifique a conexão.';
        $('loading-retry').hidden = false;
        return;
    }
    const today = new Date();
    openSchedule('porta', today.getMonth(), today.getFullYear());
    if (!isNew) rememberAccount();
    renderInfo();
    renderServiceDays();
    renderMembers();
    renderHome();
    $('welcome').hidden = !isNew;
    await switchTab(isNew ? 'ajustes' : 'inicio');
    showScreen('app');
}

// A tela de entrada mostra os cultos da conta usada por último neste aparelho
const rememberAccount = () => rememberPlace({ name: state.info.neighborhood, days: state.service_days });

// Conta nova: aproveita a comum escolhida no relatório da tela de entrada, para a pessoa conferir
function suggestPlace() {
    const place = readPlace();
    const known = place && place.fromReport;
    state.info.neighborhood = known ? place.name : '';
    state.info.city = known ? place.city : '';
    if (!known) return;
    // O cadastro aceita um culto por turno; se houver dois, fica o culto oficial
    const byTurn = new Map();
    [...place.days].sort((a, b) => b.youth - a.youth)
        .forEach(({ weekday, turn, youth }) => byTurn.set(serviceKey({ weekday, turn }), { weekday, turn, youth }));
    const order = Object.keys(TURNS);
    state.service_days = [...byTurn.values()].sort((a, b) =>
        a.weekday - b.weekday || order.indexOf(a.turn) - order.indexOf(b.turn));
}

function showLoginForm(name) {
    ['entrar', 'criar'].forEach(f => {
        $(`form-${f}`).hidden = f !== name;
        $(`erro-${f}`).textContent = '';
    });
    $('aviso-entrar').textContent = '';
    $(`form-${name}`).querySelector('input').focus();
}

function togglePassword(button) {
    const input = $(button.dataset.show);
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    button.textContent = show ? 'Ocultar' : 'Mostrar';
    button.setAttribute('aria-pressed', show);
}

async function handleLogin(event) {
    event.preventDefault();
    $('aviso-entrar').textContent = '';
    const error = await busy(event.submitter, () => runAuth(() =>
        auth.signInWithEmailAndPassword($('login-email').value, $('login-password').value)));
    $('erro-entrar').textContent = error;
    if (error) $('login-password').focus();
}

async function handleForgot(event) {
    const email = $('login-email');
    $('erro-entrar').textContent = $('aviso-entrar').textContent = '';
    if (!email.value || !email.checkValidity()) {
        $('erro-entrar').textContent = 'Digite seu email no campo acima e clique de novo em "Esqueci a senha".';
        email.focus();
        return;
    }
    const error = await busy(event.currentTarget, () => runAuth(() => auth.sendPasswordResetEmail(email.value)));
    if (error) $('erro-entrar').textContent = error;
    else $('aviso-entrar').textContent = `Se houver uma conta com ${email.value}, o link para criar outra senha chega em alguns minutos. Olhe também no spam.`;
}

async function handleRegister(event) {
    event.preventDefault();
    const error = $('erro-criar');
    const password = $('register-password').value;
    await busy(event.submitter, async () => {
        try {
            const code = await getGlobalAccessCode();
            if ($('register-code').value.trim() !== code.trim()) {
                error.textContent = 'Código de acesso incorreto. Peça o código ao responsável pela escala.';
                return;
            }
        } catch (e) {
            console.error(e);
            error.textContent = 'Não foi possível conferir o código. Verifique a conexão.';
            return;
        }
        error.textContent = await runAuth(() =>
            auth.createUserWithEmailAndPassword($('register-email').value, password));
    });
}

async function handleLogout() {
    if (await canLeaveForm()) auth.signOut();
}

async function switchTab(name) {
    if (name !== 'escalas' && !await canLeaveForm()) return;
    document.querySelectorAll('nav button').forEach(b => {
        if (b.dataset.tab === name) b.setAttribute('aria-current', 'page');
        else b.removeAttribute('aria-current');
    });
    document.querySelectorAll('main > section').forEach(s => { s.hidden = s.id !== name; });
    window.scrollTo(0, 0);
}

// ---------- Início ----------

// Identifica o culto pelo dia da semana e turno. Os três primeiros nomes já
// estão gravados no cadastro dos membros.
function serviceKey({ weekday, turn }) {
    const key = `${weekday}-${turn}`;
    return { '3-Noite': 'wednesday', '0-Manhã': 'sunday_morning', '0-Noite': 'sunday_night' }[key] || `d${key}`;
}

const serviceName = ({ weekday, turn }) => `${DAY_NAMES[weekday]} ${TURNS[turn]}`;

const makeService = (date, { weekday, turn, youth, time }) => ({
    date, turn, youth, time,
    period: serviceKey({ weekday, turn }),
    name: serviceName({ weekday, turn }),
    type: `${DAY_NAMES[weekday]} - ${turn}${youth ? ' (Jovens/Crianças)' : ''}`,
    short: turn + (youth ? ', jovens e crianças' : '')
});

// Um culto novo ainda não está no cadastro dos membros: até alguém desmarcar, todos podem
const canServe = (member, key) => !!member.availability && member.availability[key] !== false;

const sortServices = list => [...list].sort((a, b) =>
    a.date - b.date || Object.keys(TURNS).indexOf(a.turn) - Object.keys(TURNS).indexOf(b.turn) ||
    (a.time || '').localeCompare(b.time || ''));

function getServiceDays(month, year, serviceDays = state.service_days) {
    const services = [];
    const days = new Date(year, month + 1, 0).getDate();
    for (let day = 1; day <= days; day++) {
        const date = new Date(year, month, day);
        serviceDays.filter(d => d.weekday === date.getDay())
            .forEach(d => services.push(makeService(date, d)));
    }
    return sortServices(services);
}

// Lê um culto salvo: { date: "03/01/2027 (Domingo)", type: "Domingo - Noite" }
function parseSavedService(saved) {
    const date = /^(\d+)\/(\d+)\/(\d+)/.exec(saved.date);
    const type = /^(\S+) - (Manhã|Tarde|Noite)/.exec(saved.type);
    return makeService(new Date(date[3], date[2] - 1, date[1]),
        { weekday: DAY_NAMES.indexOf(type[1]), turn: type[2], youth: isYouth(saved) });
}

const sameService = (a, b) => a.date.getTime() === b.date.getTime() && a.period === b.period;

// Cultos de uma escala. O que já passou fica como foi salvo; de hoje em diante
// valem os dias de culto dos Ajustes. `outdated` avisa que os dois diferem.
function getScheduleDays(def, month, year) {
    const configured = getServiceDays(month, year);
    const schedule = getSchedule(def, month, year);
    if (!schedule) return { days: configured, outdated: false };
    const today = new Date().setHours(0, 0, 0, 0);
    const saved = toList(schedule.services).map(parseSavedService);
    const past = saved.filter(s => s.date < today);
    const future = configured.filter(s => s.date >= today);
    const savedFuture = saved.filter(s => s.date >= today);
    return {
        days: sortServices([...past, ...future]),
        outdated: future.length !== savedFuture.length ||
            future.some(s => !savedFuture.some(x => sameService(s, x) && s.type === x.type))
    };
}

const joinWords = words => words.length < 2 ? words.join('')
    : `${words.slice(0, -1).join(', ')} e ${words[words.length - 1]}`;

const formatDate = date =>
    `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} (${DAY_NAMES[date.getDay()]})`;

const dayCell = date => `
    <span class="day">${pad(date.getDate())}</span>
    <span class="weekday">${DAY_NAMES[date.getDay()]}</span>`;

// Dados salvos de um culto, ou null se o mês não tem escala
function savedService(def, service) {
    const schedule = getSchedule(def, service.date.getMonth(), service.date.getFullYear());
    return schedule ? toList(schedule.services).find(s => sameService(parseSavedService(s), service)) || null : null;
}

function nextServices(count, serviceDays) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const next = new Date(today.getFullYear(), today.getMonth() + 1, 1);
    return [
        ...getServiceDays(today.getMonth(), today.getFullYear(), serviceDays),
        ...getServiceDays(next.getMonth(), next.getFullYear(), serviceDays)
    ].filter(s => s.date >= today).slice(0, count);
}

function renderHome() {
    const services = nextServices(6);
    const [first, ...rest] = services;
    const namesFor = (def, service) => {
        const saved = savedService(def, service);
        return saved ? def.slots.map(s => saved[s.field]).filter(Boolean) : [];
    };

    const days = Math.round((first.date - new Date().setHours(0, 0, 0, 0)) / 86400000);
    const when = days === 0 ? 'Hoje' : days === 1 ? 'Amanhã' : `Em ${days} dias`;
    $('next-service').innerHTML = `
        <div class="next-date">
            <p>Próximo culto</p>
            <span class="day">${pad(first.date.getDate())}</span>
            <p class="next-when"><strong>${DAY_NAMES[first.date.getDay()]}</strong>${MONTH_NAMES[first.date.getMonth()]}, ${first.short.toLowerCase()}</p>
            <p>${when}</p>
        </div>
        <dl>${SCHEDULES.map(def => {
            const names = namesFor(def, first);
            return `<div><dt>${def.title}</dt>${names.map(n => `<dd>${esc(n)}</dd>`).join('') || '<dd class="none">Ninguém escalado</dd>'}</div>`;
        }).join('')}</dl>`;

    // Meses destes cultos em que falta montar alguma escala
    const months = [...new Map(services.map(s => [s.date.getMonth(), s.date])).values()];
    $('missing').innerHTML = months.map(date => {
        const [month, year] = [date.getMonth(), date.getFullYear()];
        const missing = SCHEDULES.filter(def => !getSchedule(def, month, year));
        return missing.length ? `<li>
            <span>Falta montar em ${MONTH_NAMES[month].toLowerCase()}:</span>
            ${missing.map(def => `<button type="button" class="link" data-schedule="${def.id}-${month}-${year}">${def.title}</button>`).join('')}
        </li>` : '';
    }).join('');

    $('next-services').innerHTML = rest.map((service, i) => {
        const newDay = i === 0 || rest[i - 1].date.getTime() !== service.date.getTime();
        const groups = SCHEDULES.map(def => ({ title: def.title, names: namesFor(def, service) }));
        const people = groups.some(g => g.names.length)
            ? groups.map(g => `<td data-label="${g.title}">${g.names.map(esc).join('<br>') || '<span class="muted">A definir</span>'}</td>`).join('')
            : `<td colspan="${groups.length}" class="muted">Escala ainda não montada</td>`;
        return `<tr class="${newDay ? 'new-day' : ''}">
            <th scope="row">${newDay ? dayCell(service.date) : ''}</th>
            <td class="service">${newDay ? `<span class="month">${MONTH_NAMES[service.date.getMonth()]}</span>` : ''}${service.short}</td>${people}</tr>`;
    }).join('');
}

// ---------- Membros ----------

function getPartner(member) {
    return member.partnerId ? allMembers().find(m => sameId(m.id, member.partnerId)) : null;
}

function memberNotes(member) {
    const today = isoDate(new Date());
    const partner = getPartner(member);
    const notes = [];
    const can = state.service_days.filter(d => canServe(member, serviceKey(d)));
    const cannot = state.service_days.filter(d => !can.includes(d));
    const names = list => joinWords(list.map(d => serviceName(d).toLowerCase()));
    if (!can.length) notes.push('Sem dia marcado para servir');
    else if (cannot.length) notes.push(can.length < cannot.length ? `Só ${names(can)}` : `Não serve ${names(cannot)}`);
    if (partner) notes.push(`Serve com ${partner.name}`);
    if (member.oncePerMonth) notes.push('1 vez por mês');
    toList(member.unavailable).filter(p => p.to >= today)
        .forEach(p => notes.push(`Não pode ${periodLabel(p)}`));
    return notes;
}

function renderMembers() {
    const filter = $('member-filter').value;
    const search = normalizeName($('member-search').value);
    const lists = filter ? [filter] : Object.keys(LISTS);
    const today = new Date();
    const monthName = MONTH_NAMES[today.getMonth()].toLowerCase();
    $('members').innerHTML = lists.map(list => {
        const members = [...state.members[list]].sort(byName).filter(m => normalizeName(m.name).includes(search));
        if (search && !members.length) return '';
        const def = SCHEDULES.find(d => d.slots.some(s => s.list === list));
        const saved = getSchedule(def, today.getMonth(), today.getFullYear());
        const counts = saved && countNames(def, list, toList(saved.services));
        const rows = members.map(m => {
            const count = counts ? counts.get(normalizeName(m.name)) || 0 : 0;
            return `<li><button type="button" data-list="${list}" data-id="${esc(m.id)}">
                <span class="name">${esc(m.name)}</span>
                <span class="notes">${memberNotes(m).map(esc).join('<br>')}</span>
                <span class="times">${counts ? `${count ? `${count} ${count === 1 ? 'vez' : 'vezes'}` : 'Não serve'} em ${monthName}` : ''}</span>
            </button></li>`;
        }).join('');
        return `<section class="group">
            <h2>${LISTS[list].title} <span class="count">${members.length}</span></h2>
            ${rows ? `<ul>${rows}</ul>` : '<p class="muted">Ninguém cadastrado.</p>'}
        </section>`;
    }).join('') || '<p class="muted">Nenhum membro encontrado.</p>';
}

function openMemberDialog(list, id) {
    const member = id ? state.members[list].find(m => sameId(m.id, id)) : null;
    editing = member ? { list, member } : null;

    $('member-title').textContent = member ? 'Editar membro' : 'Adicionar membro';
    $('member-name').value = member ? member.name : '';
    $('member-list').value = list || $('member-filter').value || 'porteiros';
    $('availability').innerHTML = state.service_days.map(d => `
        <label class="check"><input type="checkbox" value="${serviceKey(d)}"
            ${!member || canServe(member, serviceKey(d)) ? 'checked' : ''}> ${serviceName(d)}</label>`).join('');
    $('member-once').checked = !!(member && member.oncePerMonth);
    $('member-remove').hidden = !member;
    $('member-error').textContent = '';
    $('date-from').value = $('date-to').value = '';

    const others = allMembers().filter(m => !member || !sameId(m.id, member.id)).sort(byName);
    $('member-partner').innerHTML = '<option value="">Ninguém</option>' + others.map(m =>
        `<option value="${esc(m.id)}">${esc(m.name)} (${LISTS[m.list].one})</option>`).join('');
    const partner = member && getPartner(member);
    $('member-partner').value = partner ? partner.id : '';

    draftDates = member ? toList(member.unavailable).map(p => ({ ...p })) : [];
    renderDates();
    $('member-dialog').showModal();
}

function renderDates() {
    draftDates.sort((a, b) => a.from.localeCompare(b.from));
    $('dates').innerHTML = draftDates.map((p, i) =>
        `<li>${periodLabel(p)} <button type="button" class="link" data-index="${i}" aria-label="Remover ${periodLabel(p)}">Remover</button></li>`).join('');
}

// Devolve false se as datas digitadas não valem
function addDates() {
    const from = $('date-from').value;
    const to = $('date-to').value || from;
    if (!from || to < from) {
        $('member-error').textContent = from ? 'A data final precisa ser depois da inicial.' : 'Escolha a data inicial.';
        return false;
    }
    if (!draftDates.some(p => p.from === from && p.to === to)) draftDates.push({ from, to });
    $('member-error').textContent = '';
    $('date-from').value = $('date-to').value = '';
    renderDates();
    return true;
}

// Mantém a dupla sempre nos dois sentidos e só entre os dois
function linkPartner(members, id, partnerId) {
    Object.keys(LISTS).forEach(list => members[list].forEach(m => {
        if (sameId(m.id, id)) m.partnerId = partnerId || null;
        else if (partnerId && sameId(m.id, partnerId)) m.partnerId = String(id);
        else if (m.partnerId && (sameId(m.partnerId, id) || (partnerId && sameId(m.partnerId, partnerId)))) m.partnerId = null;
    }));
}

const copyMembers = () => JSON.parse(JSON.stringify(state.members));

async function commitMembers(members) {
    if (!await saveData('members', members)) {
        saveFailed();
        return false;
    }
    state.members = members;
    renderMembers();
    if (form) renderSheet();
    return true;
}

async function saveMember(event) {
    event.preventDefault();
    // Datas digitadas e não adicionadas também contam
    if (($('date-from').value || $('date-to').value) && !addDates()) return;

    const name = $('member-name').value.trim();
    const list = $('member-list').value;
    const id = editing ? editing.member.id : Date.now();
    if (!name) {
        $('member-error').textContent = 'Digite o nome.';
        return;
    }
    if (state.members[list].some(m => !sameId(m.id, id) && normalizeName(m.name) === normalizeName(name))) {
        $('member-error').textContent = 'Já existe alguém com esse nome nesta função.';
        return;
    }

    const members = copyMembers();
    // Mantém a resposta sobre cultos que saíram dos Ajustes, caso voltem
    const availability = { ...(editing && editing.member.availability) };
    $('availability').querySelectorAll('input').forEach(box => { availability[box.value] = box.checked; });
    const member = {
        ...(editing ? editing.member : {}),
        id, name, availability,
        oncePerMonth: $('member-once').checked,
        unavailable: draftDates
    };
    if (editing && editing.list === list) {
        members[list] = members[list].map(m => sameId(m.id, id) ? member : m);
    } else {
        if (editing) members[editing.list] = members[editing.list].filter(m => !sameId(m.id, id));
        members[list].push(member);
    }
    linkPartner(members, id, $('member-partner').value);

    if (await busy(event.submitter, () => commitMembers(members))) {
        $('member-dialog').close();
        toast(`${name} salvo.`);
    }
}

async function removeMember() {
    const { list, member } = editing;
    if (!await ask(`Remover ${member.name}?`, 'As escalas já salvas continuam com o nome.', 'Remover', true)) return;
    const members = copyMembers();
    linkPartner(members, member.id, null);
    members[list] = members[list].filter(m => !sameId(m.id, member.id));
    if (await commitMembers(members)) {
        $('member-dialog').close();
        toast(`${member.name} removido.`);
    }
}

// ---------- Escalas ----------

async function canLeaveForm() {
    if (!form || !form.dirty) return true;
    const leave = await ask('Sair sem salvar?', 'As mudanças feitas nesta escala serão perdidas.', 'Sair sem salvar', true);
    if (leave) openSchedule(form.def.id, form.month, form.year);
    return leave;
}

function openSchedule(id, month, year) {
    const def = getDef(id);
    const { days, outdated } = getScheduleDays(def, month, year);
    const services = days.map(service => {
        const saved = savedService(def, service) || {};
        return Object.fromEntries(def.slots.map(s => [s.field, saved[s.field] || '']));
    });
    form = { def, month, year, days, services, dirty: false, outdated, manual: false };
    marked = '';
    renderSheet();
}

async function goToSchedule(id, month, year) {
    if (!await canLeaveForm()) return;
    const date = new Date(year, month, 1);
    openSchedule(id, date.getMonth(), date.getFullYear());
}

// Quantas vezes cada nome aparece nas vagas de uma lista
function countNames(def, list, services) {
    const counts = new Map();
    const fields = def.slots.filter(s => s.list === list).map(s => s.field);
    services.forEach(service => fields.forEach(field => {
        const name = normalizeName(service[field]);
        if (name) counts.set(name, (counts.get(name) || 0) + 1);
    }));
    return counts;
}

// A dupla de alguém, se os dois cabem no mesmo culto desta escala
function partnerInSchedule(def, slot, member) {
    const partner = member && getPartner(member);
    if (!partner) return null;
    const places = def.slots.filter(s => s.list === partner.list).length;
    return places > (partner.list === slot.list ? 1 : 0) ? partner : null;
}

// Por que esta pessoa não deveria ficar nesta vaga. Lista vazia: está livre.
function findImpediments(name, slot, index) {
    const { def, services, days } = form;
    const service = days[index];
    const member = state.members[slot.list].find(m => m.name === name);
    const reasons = [];
    if (def.slots.some(s => s !== slot && normalizeName(services[index][s.field]) === normalizeName(name))) {
        reasons.push('Já está neste culto');
    }
    if (member) {
        if (isUnavailable(member, service.date)) reasons.push('Não pode nesta data');
        else if (!canServe(member, service.period)) reasons.push(`Não serve ${service.name.toLowerCase()}`);
        if (member.oncePerMonth && services.some((s, i) => i !== index &&
            def.slots.some(x => x.list === slot.list && s[x.field] === name))) reasons.push('Só serve 1 vez por mês');
    }
    if (getBusyNames(def, service.date).has(normalizeName(name))) {
        reasons.push(`Já está em ${getDef(def.conflictsWith).title.toLowerCase()} neste dia`);
    }
    return reasons;
}

// O que há de errado com quem está na vaga, incluindo a falta da dupla
function findSlotProblems(slot, index) {
    const { def, services, month, year } = form;
    const name = services[index][slot.field];
    const today = new Date();
    if (!name || year * 12 + month < today.getFullYear() * 12 + today.getMonth()) return [];
    const problems = findImpediments(name, slot, index);
    const partner = partnerInSchedule(def, slot, state.members[slot.list].find(m => m.name === name));
    if (partner && !Object.values(services[index]).includes(partner.name)) problems.push(`Falta ${partner.name}`);
    return problems;
}

function renderSheet() {
    const { def, month, year, days, services, dirty } = form;
    const saved = getSchedule(def, month, year);
    const names = services.flatMap(s => Object.values(s));
    const blank = !saved && !form.manual && !names.some(Boolean);

    document.querySelectorAll('#schedule-types button').forEach(b =>
        b.setAttribute('aria-pressed', b.dataset.id === def.id));
    $('sheet-title').textContent = `${MONTH_NAMES[month]} ${year}`;
    $('sheet-status').textContent = saved && !dirty && !form.outdated ? 'Salva' : '';
    $('sheet-empty').hidden = !blank;
    $('workspace').hidden = $('sheet-actions').hidden = blank;
    $('pdf-buttons').innerHTML = def.pdfs.map((p, i) =>
        `<button type="button" class="btn" data-pdf="${i}">${p.label}</button>`).join('');
    renderSaved();

    if (blank) {
        const hasMembers = def.slots.some(s => state.members[s.list].length);
        $('empty-title').textContent = `${MONTH_NAMES[month]} ainda não tem escala de ${def.title.toLowerCase()}`;
        $('empty-text').textContent = hasMembers
            ? 'O preenchimento automático respeita os dias, as viagens e os casais, e divide os cultos por igual. Depois você ajusta o que quiser.'
            : 'Cadastre primeiro quem serve nesta função.';
        $('empty-fill').hidden = $('empty-manual').hidden = !hasMembers;
        $('empty-members').hidden = hasMembers;
        updateSaveBar(0, 0);
        return;
    }

    let problemCount = 0;
    $('sheet-head').innerHTML = '<th scope="col">Dia</th><th scope="col">Culto</th>' +
        def.slots.map(s => `<th scope="col">${s.label}</th>`).join('');
    $('sheet-body').innerHTML = days.map((service, i) => {
        const newDay = i === 0 || days[i - 1].date.getTime() !== service.date.getTime();
        const cells = def.slots.map(slot => {
            const name = services[i][slot.field];
            const problems = findSlotProblems(slot, i);
            problemCount += problems.length ? 1 : 0;
            const classes = ['slot', !name && 'vacant', problems.length && 'problem', name && name === marked && 'marked'];
            return `<td data-label="${slot.label}"><button type="button" class="${classes.filter(Boolean).join(' ')}"
                data-index="${i}" data-field="${slot.field}"
                aria-label="${slot.label}, ${formatDate(service.date)}, ${service.short}: ${esc(name) || 'vazia'}${problems.length ? '. ' + esc(problems.join('. ')) : ''}">
                ${esc(name) || 'Escolher'}${problems.map(p => `<span class="why">${esc(p)}</span>`).join('')}</button></td>`;
        }).join('');
        return `<tr class="${newDay ? 'new-day' : ''}">
            <th scope="row">${newDay ? dayCell(service.date) : ''}</th>
            <td class="service">${service.short}</td>${cells}</tr>`;
    }).join('');

    renderTally();
    updateSaveBar(names.filter(n => !n).length, problemCount);
}

// Quantas vezes cada um serve no mês, para ver se a escala está dividida
function renderTally() {
    const { def, services, month, year } = form;
    const others = countOthers(def, month, year);
    $('tally-title').textContent = `Vezes em ${MONTH_NAMES[month].toLowerCase()}`;
    $('tally-lists').innerHTML = [...new Set(def.slots.map(s => s.list))].map(list => {
        const counts = countNames(def, list, services);
        const people = state.members[list].map(m => {
            const name = normalizeName(m.name);
            const here = counts.get(name) || 0;
            const elsewhere = others.get(name);
            return { name: m.name, here, elsewhere, total: here + sumCounts(elsewhere) };
        }).sort((a, b) => b.total - a.total || byName(a, b));
        return `<h3>${LISTS[list].title}</h3><ul>${people.map(p => {
            const detail = p.elsewhere ? `${p.here} aqui, ${describeOthers(p.elsewhere)}` : '';
            return `
            <li><button type="button" data-name="${esc(p.name)}" aria-pressed="${p.name === marked}"
                aria-label="${esc(p.name)}, ${p.total} ${p.total === 1 ? 'vez' : 'vezes'}${detail ? `: ${detail}` : ''}. Destacar na escala">
                <span>${esc(p.name)}${detail ? `<small>${detail}</small>` : ''}</span>
                <span class="marks" aria-hidden="true">${'<i></i>'.repeat(Math.min(p.here, 8))}${'<i class="other"></i>'.repeat(Math.min(p.total - p.here, 8))}</span>
                <b>${p.total}</b>
            </button></li>`;
        }).join('')}</ul>`;
    }).join('');
}

function updateSaveBar(empty, problems) {
    const show = form.dirty || form.outdated;
    $('save-bar').hidden = !show;
    $('discard').hidden = !form.dirty;
    $('save-title').textContent = form.dirty ? 'Mudanças não salvas' : 'Os dias de culto mudaram. Confira e salve.';
    document.body.classList.toggle('dirty', show);
    const parts = [];
    if (empty) parts.push(`${empty} ${empty === 1 ? 'vaga vazia' : 'vagas vazias'}`);
    if (problems) parts.push(`${problems} ${problems === 1 ? 'nome para conferir' : 'nomes para conferir'}`);
    $('save-detail').textContent = parts.join(' e ');
}

// ---------- Escolha de quem serve ----------

function openPicker(index, field) {
    const { def, services, days, month, year } = form;
    const slot = def.slots.find(s => s.field === field);
    const service = days[index];
    const current = services[index][field];
    const counts = countNames(def, slot.list, services);
    const others = countOthers(def, month, year);
    picking = { index, slot };

    // Onde cada um serve até 7 dias antes ou depois, nesta escala ou em outra
    const day = Scheduler.dayNumber(service.date);
    const around = [-1, 0, 1].map(n => new Date(year, month + n, 1))
        .flatMap(d => getAppearances(d.getMonth(), d.getFullYear()))
        .filter(a => a.def !== def || a.date.getMonth() !== month)
        .concat(days.flatMap((d, i) => i === index ? [] : Object.values(services[i]).filter(Boolean)
            .map(name => ({ def, date: d.date, name: normalizeName(name) }))))
        .map(a => ({ ...a, gap: Math.abs(Scheduler.dayNumber(a.date) - day) }))
        .filter(a => a.gap <= 7).sort((a, b) => a.gap - b.gap);

    const people = state.members[slot.list].map(m => {
        const near = around.find(a => a.name === normalizeName(m.name));
        const elsewhere = others.get(normalizeName(m.name));
        const here = counts.get(normalizeName(m.name)) || 0;
        const partner = partnerInSchedule(def, slot, m);
        const notes = findImpediments(m.name, slot, index);
        const blocked = notes.length > 0;
        if (near && !blocked) {
            notes.push(`Serve também em ${pad(near.date.getDate())}/${pad(near.date.getMonth() + 1)}${near.def === def ? '' : `, em ${near.def.title.toLowerCase()}`}`);
        }
        if (partner && !blocked) notes.push(`Serve com ${partner.name}`);
        return { name: m.name, here, elsewhere, count: here + sumCounts(elsewhere), near: near ? 1 : 0, blocked, notes };
    }).sort((a, b) => a.near - b.near || a.count - b.count || byName(a, b));

    const group = (title, list) => !list.length ? '' : `<h3>${title}</h3><ul>${list.map(p => `
        <li><button type="button" data-pick="${esc(p.name)}" ${p.name === current ? 'aria-current="true"' : ''}>
            <span class="who">${esc(p.name)}${p.notes.map(n => `<span class="${p.blocked ? 'why' : 'note'}">${esc(n)}</span>`).join('')}</span>
            <span class="times">${p.name === current ? 'Escalado aqui' : p.count ? `${p.count} no mês` : 'Livre no mês'}${p.elsewhere ? `<small>${describeOthers(p.elsewhere)}</small>` : ''}</span>
        </button></li>`).join('')}</ul>`;

    $('picker-title').textContent = slot.label;
    $('picker-when').textContent = `${DAY_NAMES[service.date.getDay()]}, ${service.date.getDate()} de ${MONTH_NAMES[month].toLowerCase()}, ${service.short.toLowerCase()}`;
    $('picker-list').innerHTML = group('Pode servir', people.filter(p => !p.blocked)) +
        group('Com impedimento', people.filter(p => p.blocked)) ||
        '<p class="muted">Ninguém cadastrado nesta função.</p>';
    $('picker-clear').hidden = !current;
    $('picker').showModal();
    $('picker-list').scrollTop = 0;
}

function pick(name) {
    const { index, slot } = picking;
    $('picker').close();
    if (form.services[index][slot.field] !== name) {
        form.services[index][slot.field] = name;
        form.dirty = true;
        renderSheet();
    }
    document.querySelector(`.slot[data-index="${index}"][data-field="${slot.field}"]`).focus();
}

async function discardChanges() {
    if (!await ask('Descartar as mudanças?', 'A escala volta a ficar como estava salva.', 'Descartar', true)) return;
    openSchedule(form.def.id, form.month, form.year);
}

function renderSaved() {
    const { def, month, year } = form;
    const list = [...state[def.key]].sort((a, b) => b.year - a.year || b.month - a.month);
    $('saved-list').innerHTML = list.map(s => `
        <li>
            <button type="button" class="link" data-open="${s.month}-${s.year}"
                ${s.month === month && s.year === year ? 'aria-current="true"' : ''}>${MONTH_NAMES[s.month]} ${s.year}</button>
            <button type="button" class="link quiet" data-delete="${esc(s.id)}"
                aria-label="Excluir ${MONTH_NAMES[s.month]} ${s.year}">Excluir</button>
        </li>`).join('') || '<li class="muted">Nenhuma escala salva.</li>';
}

// Nomes da escala que não pode coincidir no mesmo dia (porteiros e som)
function getBusyNames(def, date) {
    if (!def.conflictsWith) return new Set();
    const other = getDef(def.conflictsWith);
    const schedule = getSchedule(other, date.getMonth(), date.getFullYear());
    return new Set(toList(schedule && schedule.services)
        .filter(s => s.date === formatDate(date))
        .flatMap(s => other.slots.map(slot => normalizeName(s[slot.field])).filter(Boolean)));
}

// Tudo o que está salvo num mês: [{ def, date, period, youth, name }]
function getAppearances(month, year) {
    return SCHEDULES.flatMap(def => {
        const schedule = getSchedule(def, month, year);
        return toList(schedule && schedule.services).flatMap(service => {
            const { date, period, youth } = parseSavedService(service);
            return def.slots.filter(slot => service[slot.field])
                .map(slot => ({ def, date, period, youth, name: normalizeName(service[slot.field]) }));
        });
    });
}

// Quantas vezes cada um serve no mês nas outras escalas: Map nome => [{ def, count }]
function countOthers(def, month, year) {
    const totals = new Map();
    getAppearances(month, year).filter(a => a.def !== def).forEach(({ def: other, name }) => {
        const list = totals.get(name) || [];
        const item = list.find(x => x.def === other);
        if (item) item.count++;
        else list.push({ def: other, count: 1 });
        totals.set(name, list);
    });
    return totals;
}

const sumCounts = list => (list || []).reduce((sum, x) => sum + x.count, 0);
const describeOthers = list => joinWords((list || []).map(x => `${x.count} em ${x.def.title.toLowerCase()}`));

// Carga que as outras escalas ainda vão dar a cada um, se o mês delas não foi
// montado. Só conta as que vêm sendo usadas nos últimos meses.
function expectedLoads(def, month, year) {
    const loads = new Map();
    const recent = s => {
        const age = (year - s.year) * 12 + month - s.month;
        return age > 0 && age <= 3;
    };
    SCHEDULES.filter(other => other !== def && !getSchedule(other, month, year) && state[other.key].some(recent))
        .forEach(other => getServiceDays(month, year).forEach(service => {
            [...new Set(other.slots.map(s => s.list))].forEach(list => {
                const able = state.members[list].filter(m => canServe(m, service.period) && !isUnavailable(m, service.date));
                const share = other.slots.filter(s => s.list === list).length / able.length;
                able.forEach(m => {
                    const name = normalizeName(m.name);
                    loads.set(name, (loads.get(name) || 0) + share);
                });
            });
        }));
    return loads;
}

async function autoFill() {
    const { def, month, year } = form;
    const members = allMembers([...new Set(def.slots.map(s => s.list))]);
    if (!members.length) return toast('Cadastre os membros desta função antes de preencher.', true);
    if (form.services.some(s => Object.values(s).some(Boolean)) &&
        !await ask('Preencher de novo?', 'Os nomes que estão nesta escala serão trocados.', 'Preencher')) return;

    const others = countOthers(def, month, year);
    const expected = expectedLoads(def, month, year);
    const [before, after] = [new Date(year, month - 1, 1), new Date(year, month + 1, 1)]
        .map(d => getAppearances(d.getMonth(), d.getFullYear()));
    const around = [...before, ...after, ...getAppearances(month, year).filter(a => a.def !== def)];

    form.services = Scheduler.generate({
        services: form.days,
        slots: def.slots,
        members,
        getOthers: member => {
            const name = normalizeName(member.name);
            return {
                dates: around.filter(a => a.name === name).map(({ date, period, youth, def: from }) => ({ date, period, youth, other: from !== def })),
                load: sumCounts(others.get(name)) + (expected.get(name) || 0),
                previous: before.filter(a => a.name === name).length
            };
        },
        getBusyNames: date => getBusyNames(def, date),
        allowConflict: def.allowConflict
    });
    form.dirty = true;
    renderSheet();

    const empty = form.services.flatMap(s => Object.values(s)).filter(n => !n).length;
    if (empty) toast(`${empty} ${empty === 1 ? 'vaga ficou vazia' : 'vagas ficaram vazias'} por falta de gente disponível. Confira antes de salvar.`, true);
    else toast('Escala preenchida. Confira e salve.');
}

function findProblems() {
    const { def, month, days, services } = form;
    return days.flatMap((service, i) => def.slots.flatMap(slot =>
        findSlotProblems(slot, i).map(problem =>
            `${pad(service.date.getDate())}/${pad(month + 1)}, ${services[i][slot.field]}: ${problem.toLowerCase().replace(/^falta .*/, () => problem)}`)))
        .filter((line, i, all) => all.indexOf(line) === i);
}

async function saveSchedule(button) {
    const { def, month, year, days, services } = form;
    const problems = findProblems();
    if (problems.length) {
        const extra = problems.length > 8 ? `\ne mais ${problems.length - 8}` : '';
        if (!await ask('Salvar assim mesmo?', problems.slice(0, 8).join('\n') + extra, 'Salvar')) return null;
    }
    const schedule = {
        id: Date.now(), month, year,
        monthName: MONTH_NAMES[month],
        services: days.map((service, i) => ({
            serviceId: `${def.prefix}${year}-${month}-${i}`,
            date: formatDate(service.date),
            type: service.type,
            ...services[i]
        })),
        createdAt: new Date().toISOString()
    };
    const list = [...state[def.key].filter(s => !(s.month === month && s.year === year)), schedule];
    if (!await busy(button, () => saveData(def.key, list))) {
        saveFailed();
        return null;
    }
    state[def.key] = list;
    form.dirty = form.outdated = false;
    renderSheet();
    renderHome();
    renderMembers();
    toast('Escala salva.');
    return schedule;
}

async function printSchedule(button) {
    const { def, month, year } = form;
    const pdf = def.pdfs[button.dataset.pdf];
    if (!form.services.some(s => Object.values(s).some(Boolean))) {
        return toast('Preencha a escala antes de gerar o PDF.', true);
    }
    const schedule = form.dirty || form.outdated ? await saveSchedule(button) : getSchedule(def, month, year);
    if (schedule) openPDF(def, pdf, schedule);
}

async function deleteSchedule(id) {
    const { def } = form;
    const schedule = state[def.key].find(s => sameId(s.id, id));
    const period = `${MONTH_NAMES[schedule.month]} ${schedule.year}`;
    if (!await ask(`Excluir a escala de ${period}?`, 'Não dá para desfazer.', 'Excluir', true)) return;
    const list = state[def.key].filter(s => s !== schedule);
    if (!await saveData(def.key, list)) return saveFailed();
    state[def.key] = list;
    if (schedule.month === form.month && schedule.year === form.year) openSchedule(def.id, form.month, form.year);
    else renderSaved();
    renderHome();
    renderMembers();
    toast(`Escala de ${period} excluída.`);
}

// ---------- Configurações ----------

function renderInfo() {
    $('church').textContent = [state.info.neighborhood, state.info.city].filter(Boolean).join(', ');
    $('setting-name').value = state.info.name;
    $('setting-city').value = state.info.city;
    $('setting-neighborhood').value = state.info.neighborhood;
    $('setting-code').value = accessCode;
    $('admin-settings').hidden = !isAdmin;
}

async function saveInfo(event) {
    event.preventDefault();
    const info = {
        name: $('setting-name').value.trim(),
        city: $('setting-city').value.trim(),
        neighborhood: $('setting-neighborhood').value.trim()
    };
    // No primeiro acesso grava junto os dias de culto que estão na tela
    const save = async () => await saveData('info', info) &&
        (daysSaved || await saveData('service_days', state.service_days));
    if (!await busy(event.submitter, save)) return saveFailed();
    state.info = info;
    daysSaved = true;
    rememberAccount();
    renderInfo();
    $('welcome').hidden = true;
    toast('Dados da congregação salvos.');
}

function renderServiceDays() {
    draftServices = state.service_days.map(d => ({ ...d }));
    renderDraftServices();
}

function renderDraftServices() {
    const option = (value, label, selected) => `<option value="${value}" ${selected ? 'selected' : ''}>${label}</option>`;
    $('service-rows').innerHTML = draftServices.map((d, i) => `
        <li data-index="${i}">
            <select data-key="weekday" aria-label="Dia da semana do culto ${i + 1}">
                ${DAY_NAMES.map((name, day) => option(day, name, day === d.weekday)).join('')}
            </select>
            <select data-key="turn" aria-label="Turno do culto ${i + 1}">
                ${Object.keys(TURNS).map(turn => option(turn, turn, turn === d.turn)).join('')}
            </select>
            <label class="check"><input type="checkbox" data-key="youth" ${d.youth ? 'checked' : ''}> Jovens e crianças</label>
            <button type="button" class="link danger-text" data-remove aria-label="Remover ${serviceName(d)}">Remover</button>
        </li>`).join('');
    $('service-error').textContent = '';
}

function editServiceDay(event) {
    const { key } = event.target.dataset;
    const service = draftServices[event.target.closest('li').dataset.index];
    service[key] = key === 'weekday' ? Number(event.target.value) : key === 'youth' ? event.target.checked : event.target.value;
    $('service-error').textContent = '';
}

async function saveServiceDays(event) {
    event.preventDefault();
    const keys = draftServices.map(serviceKey);
    const repeated = draftServices.find((d, i) => keys.indexOf(keys[i]) !== i);
    if (!draftServices.length || repeated) {
        $('service-error').textContent = repeated
            ? `${serviceName(repeated)} está repetido.` : 'Deixe pelo menos um dia de culto.';
        return;
    }
    const removed = state.service_days.filter(d => !keys.includes(serviceKey(d)));
    if (removed.length && !await ask(`Tirar ${joinWords(removed.map(d => serviceName(d).toLowerCase()))}?`,
        'Nas escalas já montadas, esses cultos somem de hoje em diante quando você salvar a escala de novo. Os que já passaram ficam.', 'Tirar', true)) return;

    const order = Object.keys(TURNS);
    const serviceDays = [...draftServices].sort((a, b) =>
        a.weekday - b.weekday || order.indexOf(a.turn) - order.indexOf(b.turn));
    if (!await busy(event.submitter, () => saveData('service_days', serviceDays))) return saveFailed();
    state.service_days = serviceDays;
    daysSaved = true;
    rememberAccount();
    renderServiceDays();
    openSchedule(form.def.id, form.month, form.year);
    renderMembers();
    renderHome();
    toast('Dias de culto salvos.');
}

async function saveCode(event) {
    event.preventDefault();
    const code = $('setting-code').value.trim();
    if (!await busy(event.submitter, () => saveGlobalAccessCode(code))) return saveFailed();
    accessCode = code;
    toast('Código de acesso trocado.');
}

async function handleRestore() {
    if (!await ask('Restaurar dados da versão antiga?',
        'Todos os membros e escalas que estão na sua conta hoje serão substituídos pelos antigos.', 'Restaurar', true)) return;
    try {
        if (!await restorePreviousData()) return toast('Não há dados antigos para restaurar.', true);
    } catch (error) {
        console.error(error);
        return toast('Não foi possível restaurar. Verifique a conexão.', true);
    }
    await openApp();
    toast('Dados restaurados.');
}

// ---------- Eventos ----------

const functionOptions = Object.entries(LISTS).map(([id, l]) => `<option value="${id}">${l.one}</option>`).join('');
$('member-list').innerHTML = functionOptions;
$('member-filter').innerHTML = '<option value="">Todas as funções</option>' +
    Object.entries(LISTS).map(([id, l]) => `<option value="${id}">${l.title}</option>`).join('');
$('schedule-types').innerHTML = SCHEDULES.map(d => `<button type="button" data-id="${d.id}">${d.title}</button>`).join('');
$('home-head').innerHTML = '<th scope="col">Dia</th><th scope="col">Culto</th>' +
    SCHEDULES.map(d => `<th scope="col">${d.title}</th>`).join('');

$('report-open').onclick = () => openSearch(true);
$('report-back').onclick = renderEntry;
$('report-change').onclick = () => openSearch(true);
$('report-query').oninput = () => report.city ? showChurches() : showCities();
$('report-form').onsubmit = event => {
    event.preventDefault();
    const first = $('report-results').querySelector('button');
    if (first) first.click();
};
$('report-results').onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    const { city, state, church } = button.dataset;
    if (city) chooseCity(city, state);
    else chooseChurch(Number(church));
};

$('ir-entrar').onclick = () => showLoginForm('entrar');
$('ir-criar').onclick = () => showLoginForm('criar');
$('forgot').onclick = handleForgot;
document.querySelectorAll('[data-show]').forEach(b => { b.onclick = () => togglePassword(b); });
$('form-entrar').onsubmit = handleLogin;
$('form-criar').onsubmit = handleRegister;
$('loading-retry').onclick = openApp;
$('logout').onclick = handleLogout;
document.querySelectorAll('nav button').forEach(b => { b.onclick = () => switchTab(b.dataset.tab); });

$('member-filter').onchange = renderMembers;
$('member-search').oninput = renderMembers;
$('member-add').onclick = () => openMemberDialog();
$('members').onclick = e => {
    const button = e.target.closest('button');
    if (button) openMemberDialog(button.dataset.list, button.dataset.id);
};
$('member-form').onsubmit = saveMember;
$('member-cancel').onclick = () => $('member-dialog').close();
$('member-remove').onclick = removeMember;
$('date-add').onclick = addDates;
$('dates').onclick = e => {
    if (!e.target.dataset.index) return;
    draftDates.splice(e.target.dataset.index, 1);
    renderDates();
};

$('schedule-types').onclick = e => {
    if (e.target.dataset.id && e.target.dataset.id !== form.def.id) goToSchedule(e.target.dataset.id, form.month, form.year);
};
$('month-prev').onclick = () => goToSchedule(form.def.id, form.month - 1, form.year);
$('month-next').onclick = () => goToSchedule(form.def.id, form.month + 1, form.year);
$('sheet-body').onclick = e => {
    const slot = e.target.closest('.slot');
    if (slot) openPicker(Number(slot.dataset.index), slot.dataset.field);
};
$('tally-lists').onclick = e => {
    const button = e.target.closest('button');
    if (!button) return;
    const { name } = button.dataset;
    marked = marked === name ? '' : name;
    renderSheet();
    [...document.querySelectorAll('#tally-lists button')].find(b => b.dataset.name === name).focus();
};
$('picker-list').onclick = e => {
    const button = e.target.closest('button');
    if (button) pick(button.dataset.pick);
};
$('picker-clear').onclick = () => pick('');
$('picker-cancel').onclick = () => $('picker').close();
$('picker').onclick = e => { if (e.target === $('picker')) $('picker').close(); };
$('empty-fill').onclick = autoFill;
$('empty-manual').onclick = () => { form.manual = true; renderSheet(); };
$('empty-members').onclick = () => switchTab('membros');
$('discard').onclick = discardChanges;
$('missing').onclick = async e => {
    if (!e.target.dataset.schedule) return;
    const [id, month, year] = e.target.dataset.schedule.split('-');
    openSchedule(id, Number(month), Number(year));
    await switchTab('escalas');
};
$('auto-fill').onclick = autoFill;
$('schedule-save').onclick = e => saveSchedule(e.currentTarget);
$('pdf-buttons').onclick = e => { if (e.target.dataset.pdf) printSchedule(e.target); };
$('saved-list').onclick = e => {
    const { open, delete: id } = e.target.dataset;
    if (open) goToSchedule(form.def.id, ...open.split('-').map(Number)).then(() => window.scrollTo(0, 0));
    if (id) deleteSchedule(id);
};

$('info-form').onsubmit = saveInfo;
$('service-form').onsubmit = saveServiceDays;
$('service-rows').onchange = editServiceDay;
$('service-rows').onclick = e => {
    if (!('remove' in e.target.dataset)) return;
    draftServices.splice(e.target.closest('li').dataset.index, 1);
    renderDraftServices();
};
$('service-add').onclick = () => {
    draftServices.push({ weekday: 3, turn: 'Noite', youth: false });
    renderDraftServices();
    $('service-rows').lastElementChild.querySelector('select').focus();
};
$('code-form').onsubmit = saveCode;
$('restore').onclick = handleRestore;
window.addEventListener('beforeunload', e => { if (form && form.dirty) e.preventDefault(); });
