/* Escala CCB: membros, escalas e telas */

const MONTH_NAMES = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];
const DAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const PERIODS = { wednesday: 'Quarta', sunday_morning: 'Domingo de manhã', sunday_night: 'Domingo à noite' };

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

const splitTables = (fields, nightTitle, fill) => [
    { title: nightTitle, fields, fill, filter: s => !isMorning(s) },
    { title: 'DOMINGO MANHÃ (Jovens/Crianças)', fields, fill, filter: s => isMorning(s), hideType: true }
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
                tables: splitTables(['porteiroPrincipal', 'porteiroLateral'], 'CULTOS REGULARES (Quarta e Domingo Noite)')
            },
            {
                label: 'PDF das irmãs', title: 'Escala das Irmãs (Auxiliares da Porta)', file: 'Escala_Auxiliares',
                orientation: 'portrait', color: PINK,
                tables: splitTables(['auxiliarPrincipal', 'auxiliarLateral'], 'CULTOS REGULARES (Quarta e Domingo Noite)', LIGHT_PINK)
            }
        ]
    },
    {
        id: 'som', key: 'som_schedules', prefix: 'som-', title: 'Som', conflictsWith: 'porta', allowConflict: true,
        slots: [{ field: 'operadorSom', label: 'Operador de Som', list: 'som' }],
        pdfs: [{
            label: 'PDF', title: 'Escala de Operadores de Som', file: 'Escala_Som_CCB',
            orientation: 'landscape', color: PURPLE,
            tables: splitTables(['operadorSom'], 'CULTOS NOTURNOS (Quarta e Domingo Noite)')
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

let state = null;        // { info, members, schedules, som_schedules, brigadista_schedules }
let isAdmin = false;
let accessCode = '';
let form = null;         // escala aberta: { def, month, year, services: [{campo: nome}], dirty, manual }
let marked = '';          // nome destacado na escala
let picking = null;      // vaga aberta na janela de escolha: { index, slot }
let editing = null;      // membro aberto na janela: { list, member } ou null para um novo
let draftDates = [];     // períodos indisponíveis na janela do membro

// ---------- Auxiliares ----------

const $ = id => document.getElementById(id);
const normalizeName = name => (name || '').trim().toLowerCase();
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
    if (user) openApp();
    else showScreen('login');
});

async function openApp() {
    showScreen('loading');
    $('loading-text').textContent = 'Carregando';
    $('loading-retry').hidden = true;
    try {
        const data = await loadAllData();
        isAdmin = await checkIsAdmin();
        accessCode = isAdmin ? await getGlobalAccessCode() : '';

        const { accessCode: _old, ...info } = data.info || {};
        state = { info: { ...DEFAULT_INFO, ...info }, members: { ...data.members } };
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
    renderInfo();
    renderMembers();
    renderHome();
    await switchTab('inicio');
    showScreen('app');
}

function showLoginForm(name) {
    ['entrar', 'criar'].forEach(f => {
        $(`form-${f}`).hidden = f !== name;
        $(`erro-${f}`).textContent = '';
    });
    $('aviso-entrar').textContent = '';
    $(`form-${name}`).querySelector('input').focus();
}

// Os cultos têm dia fixo, então dá para mostrar os próximos antes do login
function renderEntry() {
    const days = [];
    nextServices(7).forEach(s => {
        const last = days[days.length - 1];
        if (last && last.date.getTime() === s.date.getTime()) last.times = 'Manhã e noite';
        else days.push({ date: s.date, times: s.period === 'sunday_morning' ? 'Manhã' : 'Noite' });
    });
    $('entry-services').innerHTML = days.slice(0, 4).map(({ date, times }) => `
        <li>
            <span class="day">${pad(date.getDate())}</span>
            <span><strong>${DAY_NAMES[date.getDay()]}</strong>${MONTH_NAMES[date.getMonth()]}</span>
            <span class="times">${times}</span>
        </li>`).join('');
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

function getServiceDays(month, year) {
    const services = [];
    const days = new Date(year, month + 1, 0).getDate();
    for (let day = 1; day <= days; day++) {
        const date = new Date(year, month, day);
        if (date.getDay() === 3) {
            services.push({ date, period: 'wednesday', type: 'Quarta - Noite', short: 'Noite' });
        }
        if (date.getDay() === 0) {
            services.push({ date, period: 'sunday_morning', type: 'Domingo - Manhã (Jovens/Crianças)', short: 'Manhã, jovens e crianças' });
            services.push({ date, period: 'sunday_night', type: 'Domingo - Noite', short: 'Noite' });
        }
    }
    return services.map((s, index) => ({ ...s, index }));
}

const formatDate = date =>
    `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} (${DAY_NAMES[date.getDay()]})`;

const dayCell = date => `
    <span class="day">${pad(date.getDate())}</span>
    <span class="weekday">${DAY_NAMES[date.getDay()]}</span>`;

// Dados salvos de um culto, ou null se o mês não tem escala
function savedService(def, date, index) {
    const month = date.getMonth();
    const year = date.getFullYear();
    const saved = getSchedule(def, month, year);
    return saved ? toList(saved.services).find(s => s.serviceId === `${def.prefix}${year}-${month}-${index}`) || null : null;
}

function nextServices(count) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const next = new Date(today.getFullYear(), today.getMonth() + 1, 1);
    return [
        ...getServiceDays(today.getMonth(), today.getFullYear()),
        ...getServiceDays(next.getMonth(), next.getFullYear())
    ].filter(s => s.date >= today).slice(0, count);
}

function renderHome() {
    const services = nextServices(6);
    const [first, ...rest] = services;
    const namesFor = (def, service) => {
        const saved = savedService(def, service.date, service.index);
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
    const days = Object.keys(PERIODS).filter(p => member.availability && member.availability[p]);
    if (days.length === 0) notes.push('Sem dia marcado para servir');
    else if (days.length < 3) notes.push(`Só ${days.map(p => PERIODS[p].toLowerCase()).join(' e ')}`);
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
    const availability = member ? member.availability || {} : { wednesday: true, sunday_morning: true, sunday_night: true };

    $('member-title').textContent = member ? 'Editar membro' : 'Adicionar membro';
    $('member-name').value = member ? member.name : '';
    $('member-list').value = list || $('member-filter').value || 'porteiros';
    Object.keys(PERIODS).forEach(p => { $(`avail-${p}`).checked = !!availability[p]; });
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
    const availability = {};
    Object.keys(PERIODS).forEach(p => { availability[p] = $(`avail-${p}`).checked; });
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
    const services = getServiceDays(month, year).map(service => {
        const saved = savedService(def, service.date, service.index) || {};
        return Object.fromEntries(def.slots.map(s => [s.field, saved[s.field] || '']));
    });
    form = { def, month, year, services, dirty: false, manual: false };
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
    const { def, services, month, year } = form;
    const service = getServiceDays(month, year)[index];
    const member = state.members[slot.list].find(m => m.name === name);
    const reasons = [];
    if (def.slots.some(s => s !== slot && normalizeName(services[index][s.field]) === normalizeName(name))) {
        reasons.push('Já está neste culto');
    }
    if (member) {
        if (isUnavailable(member, service.date)) reasons.push('Não pode nesta data');
        else if (!member.availability || !member.availability[service.period]) {
            reasons.push(`Não serve ${{ wednesday: 'na quarta', sunday_morning: 'domingo de manhã', sunday_night: 'domingo à noite' }[service.period]}`);
        }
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
    const { def, month, year, services, dirty } = form;
    const saved = getSchedule(def, month, year);
    const names = services.flatMap(s => Object.values(s));
    const blank = !saved && !form.manual && !names.some(Boolean);

    document.querySelectorAll('#schedule-types button').forEach(b =>
        b.setAttribute('aria-pressed', b.dataset.id === def.id));
    $('sheet-title').textContent = `${MONTH_NAMES[month]} ${year}`;
    $('sheet-status').textContent = saved && !dirty ? 'Salva' : '';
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
    const days = getServiceDays(month, year);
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
    const { def, services, month } = form;
    $('tally-title').textContent = `Vezes em ${MONTH_NAMES[month].toLowerCase()}`;
    $('tally-lists').innerHTML = [...new Set(def.slots.map(s => s.list))].map(list => {
        const counts = countNames(def, list, services);
        const people = state.members[list]
            .map(m => ({ name: m.name, count: counts.get(normalizeName(m.name)) || 0 }))
            .sort((a, b) => b.count - a.count || byName(a, b));
        return `<h3>${LISTS[list].title}</h3><ul>${people.map(p => `
            <li><button type="button" data-name="${esc(p.name)}" aria-pressed="${p.name === marked}"
                aria-label="${esc(p.name)}, ${p.count} ${p.count === 1 ? 'vez' : 'vezes'}. Destacar na escala">
                <span>${esc(p.name)}</span><span class="marks" aria-hidden="true">${'<i></i>'.repeat(Math.min(p.count, 8))}</span><b>${p.count}</b>
            </button></li>`).join('')}</ul>`;
    }).join('');
}

function updateSaveBar(empty, problems) {
    $('save-bar').hidden = !form.dirty;
    document.body.classList.toggle('dirty', form.dirty);
    const parts = [];
    if (empty) parts.push(`${empty} ${empty === 1 ? 'vaga vazia' : 'vagas vazias'}`);
    if (problems) parts.push(`${problems} ${problems === 1 ? 'nome para conferir' : 'nomes para conferir'}`);
    $('save-detail').textContent = parts.join(' e ');
}

// ---------- Escolha de quem serve ----------

function openPicker(index, field) {
    const { def, services, month, year } = form;
    const slot = def.slots.find(s => s.field === field);
    const service = getServiceDays(month, year)[index];
    const current = services[index][field];
    const counts = countNames(def, slot.list, services);
    picking = { index, slot };

    const people = state.members[slot.list].map(m => {
        const near = [index - 1, index + 1].some(i => services[i] && Object.values(services[i]).includes(m.name));
        const partner = partnerInSchedule(def, slot, m);
        const notes = findImpediments(m.name, slot, index);
        const blocked = notes.length > 0;
        if (near && !blocked) notes.push('Serve no culto anterior ou no seguinte');
        if (partner && !blocked) notes.push(`Serve com ${partner.name}`);
        return { name: m.name, count: counts.get(normalizeName(m.name)) || 0, near, blocked, notes };
    }).sort((a, b) => a.near - b.near || a.count - b.count || byName(a, b));

    const group = (title, list) => !list.length ? '' : `<h3>${title}</h3><ul>${list.map(p => `
        <li><button type="button" data-pick="${esc(p.name)}" ${p.name === current ? 'aria-current="true"' : ''}>
            <span class="who">${esc(p.name)}${p.notes.map(n => `<span class="${p.blocked ? 'why' : 'note'}">${esc(n)}</span>`).join('')}</span>
            <span class="times">${p.name === current ? 'Escalado aqui' : p.count ? `${p.count} no mês` : 'Livre no mês'}</span>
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
    const names = getServiceDays(date.getMonth(), date.getFullYear())
        .filter(s => s.date.getTime() === date.getTime())
        .flatMap(s => {
            const saved = savedService(other, s.date, s.index);
            return saved ? other.slots.map(slot => normalizeName(saved[slot.field])).filter(Boolean) : [];
        });
    return new Set(names);
}

async function autoFill() {
    const { def, month, year } = form;
    const members = allMembers([...new Set(def.slots.map(s => s.list))]);
    if (!members.length) return toast('Cadastre os membros desta função antes de preencher.', true);
    if (form.services.some(s => Object.values(s).some(Boolean)) &&
        !await ask('Preencher de novo?', 'Os nomes que estão nesta escala serão trocados.', 'Preencher')) return;

    const previous = month === 0 ? getSchedule(def, 11, year - 1) : getSchedule(def, month - 1, year);
    form.services = Scheduler.generate({
        services: getServiceDays(month, year),
        slots: def.slots,
        members,
        previousNames: previous ? toList(previous.services).flatMap(s => def.slots.map(x => s[x.field]).filter(Boolean)) : [],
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
    const { def, month, year, services } = form;
    return getServiceDays(month, year).flatMap((service, i) => def.slots.flatMap(slot =>
        findSlotProblems(slot, i).map(problem =>
            `${pad(service.date.getDate())}/${pad(month + 1)}, ${services[i][slot.field]}: ${problem.toLowerCase().replace(/^falta .*/, () => problem)}`)))
        .filter((line, i, all) => all.indexOf(line) === i);
}

async function saveSchedule(button) {
    const { def, month, year, services } = form;
    const problems = findProblems();
    if (problems.length) {
        const extra = problems.length > 8 ? `\ne mais ${problems.length - 8}` : '';
        if (!await ask('Salvar assim mesmo?', problems.slice(0, 8).join('\n') + extra, 'Salvar')) return null;
    }
    const schedule = {
        id: Date.now(), month, year,
        monthName: MONTH_NAMES[month],
        services: getServiceDays(month, year).map((service, i) => ({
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
    form.dirty = false;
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
    const schedule = form.dirty ? await saveSchedule(button) : getSchedule(def, month, year);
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
    $('church').textContent = `${state.info.neighborhood}, ${state.info.city}`;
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
    if (!await busy(event.submitter, () => saveData('info', info))) return saveFailed();
    state.info = info;
    renderInfo();
    toast('Dados da congregação salvos.');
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

$('ir-entrar').onclick = () => showLoginForm('entrar');
$('ir-criar').onclick = () => showLoginForm('criar');
$('forgot').onclick = handleForgot;
document.querySelectorAll('[data-show]').forEach(b => { b.onclick = () => togglePassword(b); });
renderEntry();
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
$('code-form').onsubmit = saveCode;
$('restore').onclick = handleRestore;
window.addEventListener('beforeunload', e => { if (form && form.dirty) e.preventDefault(); });
