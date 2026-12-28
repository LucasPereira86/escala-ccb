/* Consulta dos dias de culto na tela de entrada.
   Os arquivos da pasta relatorio/ são gerados por ferramentas/gerar-relatorio.py. */

const PLACE_KEY = 'escala-ccb-comum';
const WEEK_ORDER = [0, 1, 2, 3, 4, 5, 6];
const SHORT_DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const report = { cities: null, updated: '', city: null, churches: [] };
const files = {};

const plain = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

function loadReportFile(name) {
    files[name] = files[name] || fetch(`relatorio/${name}.json`).then(response => {
        if (!response.ok) throw new Error(`${name}: ${response.status}`);
        return response.json();
    }).catch(error => {
        delete files[name]; // deixa tentar de novo
        throw error;
    });
    return files[name];
}

// "0-10:00-j 3-19:30" vira a lista de cultos da comum
const parseServices = text => text.split(' ').map(item => {
    const [weekday, time, youth] = item.split('-');
    const hour = Number(time.slice(0, 2));
    return {
        weekday: Number(weekday), time, youth: !!youth,
        turn: hour < 12 ? 'Manhã' : hour < 18 ? 'Tarde' : 'Noite'
    };
});

// "Dom 10:00 jovens e 18:30, Qua 19:30"
function describeWeek(services) {
    return WEEK_ORDER.map(day => {
        const times = services.filter(s => s.weekday === day).map(s => s.time + (s.youth ? '\u00a0jovens' : ''));
        return times.length ? `${SHORT_DAYS[day]}\u00a0${joinWords(times)}` : ''; // espaço fixo: não separa o dia da hora
    }).filter(Boolean).join(', ');
}

// ---------- Comum lembrada neste aparelho ----------

function rememberPlace(place) {
    try {
        localStorage.setItem(PLACE_KEY, JSON.stringify(place));
    } catch (error) {
        console.warn('Não foi possível lembrar a comum neste aparelho:', error);
    }
}

function readPlace() {
    try {
        const place = JSON.parse(localStorage.getItem(PLACE_KEY));
        return place && Array.isArray(place.days) && place.days.length ? place : null;
    } catch (error) {
        return null;
    }
}

// ---------- Painel ----------

function showEntryPart(part) {
    ['next', 'search'].forEach(p => { $(`entry-${p}`).hidden = p !== part; });
}

function renderEntry() {
    const place = readPlace();
    if (!place) {
        openSearch();
        return;
    }
    const days = [];
    nextServices(14, place.days).forEach(s => {
        const label = s.time ? s.time + (s.youth ? ' jovens' : '') : s.turn;
        const last = days[days.length - 1];
        if (last && last.date.getTime() === s.date.getTime()) last.labels.push(s.time ? label : label.toLowerCase());
        else days.push({ date: s.date, labels: [label] });
    });
    $('entry-title').textContent = place.name ? `Próximos cultos em ${place.name}` : 'Próximos cultos';
    $('entry-services').innerHTML = days.slice(0, 4).map(({ date, labels }) => `
        <li>
            <span class="day">${pad(date.getDate())}</span>
            <span><strong>${DAY_NAMES[date.getDay()]}</strong>${MONTH_NAMES[date.getMonth()]}</span>
            <span class="times">${joinWords(labels)}</span>
        </li>`).join('');
    showEntryPart('next');
}

function openSearch(focus) {
    showEntryPart('search');
    $('report-back').hidden = !readPlace();
    $('report-query').value = '';
    showCities();
    if (focus) $('report-query').focus();
}

function setReport({ message = '', rows = '' }) {
    $('report-message').textContent = message;
    $('report-results').innerHTML = rows;
    $('report-results').scrollTop = 0;
}

async function showCities() {
    report.city = null;
    $('report-query').placeholder = 'Digite a cidade';
    $('report-label').textContent = 'Cidade';
    $('report-change').hidden = true;
    const query = plain($('report-query').value);
    if (query.length < 2) {
        setReport({ message: 'Exemplo: Ituiutaba, Uberlândia, São Paulo.' });
        return;
    }
    if (!report.cities) {
        setReport({ message: 'Abrindo o relatório' });
        try {
            const data = await loadReportFile('cidades');
            report.updated = data.updated;
            report.cities = data.cities.map(([name, state, count]) => ({ name, state, count, key: plain(name) }));
        } catch (error) {
            console.error(error);
            setReport({ message: 'Não foi possível abrir o relatório. Verifique a conexão e digite de novo.' });
            return;
        }
        if (report.city || plain($('report-query').value) !== query) return; // já digitaram outra coisa
    }
    // Aceita "Ituiutaba", "ituiutaba mg" e "Ituiutaba, MG"
    const text = query.replace(/,/g, ' ').replace(/\s+/g, ' ');
    const rank = c => c.key === text || `${c.key} ${c.state.toLowerCase()}` === text ? 0
        : `${c.key} ${c.state.toLowerCase()}`.startsWith(text) ? 1 : c.key.includes(` ${text}`) ? 2 : 3;
    const found = report.cities.map(c => ({ ...c, rank: rank(c) })).filter(c => c.rank < 3)
        .sort((a, b) => a.rank - b.rank || b.count - a.count).slice(0, 8);
    setReport({
        message: found.length ? '' : 'Nenhuma cidade com esse nome. Confira a escrita ou tente uma cidade vizinha.',
        rows: found.map(c => `
            <li><button type="button" data-city="${esc(c.name)}" data-state="${c.state}">
                <strong>${esc(c.name)}, ${c.state}</strong>
                <span>${c.count} ${c.count === 1 ? 'comum' : 'comuns'}</span>
            </button></li>`).join('')
    });
}

async function chooseCity(name, state) {
    report.city = { name, state };
    setReport({ message: 'Abrindo o relatório' });
    try {
        const churches = (await loadReportFile(state))[name];
        if (!report.city || report.city.name !== name || report.city.state !== state) return;
        report.churches = churches.map(([church, services]) => ({ name: church, services: parseServices(services) }));
    } catch (error) {
        console.error(error);
        report.city = null;
        setReport({ message: 'Não foi possível abrir o relatório. Verifique a conexão e tente de novo.' });
        return;
    }
    $('report-query').value = '';
    $('report-query').placeholder = 'Filtrar pelo nome da comum';
    $('report-label').textContent = `Comuns em ${name}, ${state}`;
    $('report-change').hidden = false;
    showChurches();
    $('report-query').focus();
}

function showChurches() {
    const query = plain($('report-query').value);
    const found = report.churches.map((church, index) => ({ ...church, index }))
        .filter(c => plain(c.name).includes(query));
    setReport({
        message: found.length ? '' : 'Nenhuma comum com esse nome nesta cidade.',
        rows: found.map(c => `
            <li><button type="button" data-church="${c.index}">
                <strong>${esc(c.name)}</strong>
                <span>${describeWeek(c.services)}</span>
            </button></li>`).join('')
    });
}

function chooseChurch(index) {
    const { name, services } = report.churches[index];
    rememberPlace({ name, city: `${report.city.name}-${report.city.state}`, days: services, fromReport: true });
    renderEntry();
    $('entry-title').focus();
}
