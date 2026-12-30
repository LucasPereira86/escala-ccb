/**
 * Preenchimento automático da escala
 *
 * Regras que nunca são quebradas:
 * - só serve quem pode naquele culto e não está indisponível na data
 * - "1 vez por mês" é limite absoluto
 * - quem forma dupla ou casal na mesma escala serve junto
 *
 * Dentro delas, procura a escala do mês inteiro com o menor custo:
 * - vagas vazias custam mais que tudo
 * - a carga de cada um é a soma de todas as escalas do mês; quanto mais
 *   desigual, mais caro
 * - dois cultos seguidos, ou a mesma manhã ou noite na semana seguinte, custam
 *   mais que uma vez a mais no mês; em outra escala, custam menos
 * - o mês anterior só desempata
 */
const Scheduler = {
    ROUNDS: 4,
    STEPS: 60000,

    COST_EMPTY: 100000,
    COST_CONFLICT: 2000,   // já está em outra escala no mesmo dia
    COST_LOAD: 120,        // multiplica o quadrado da carga
    COST_PREVIOUS: 0.5,
    // Custo de dois cultos próximos da mesma pessoa. Os piores são os que saem em
    // linhas vizinhas do PDF: domingo à noite e quarta, ou duas manhãs de jovens
    // seguidas. Vale menos se um deles é de outra escala
    gapCost(a, b) {
        const days = Math.abs(a.day - b.day);
        if (days > 7) return 0;
        const cost = days === 0 ? 1300
            : days < 7 ? (a.youth === b.youth ? 800 : 70)
            : a.period === b.period ? 800 : 30;
        return a.other || b.other ? cost / 8 : cost;
    },

    /**
     * @param services       cultos do mês
     * @param slots          vagas de cada culto: [{ field, list }]
     * @param members        membros, cada um com sua lista em `list`
     * @param getOthers      (membro) => { dates, load, previous }: cultos em que já serve,
     *                       { date, period, youth, other }, em outras escalas (other) ou nos meses vizinhos;
     *                       carga das outras escalas neste mês; total do mês anterior
     * @param getBusyNames   (date) => Set com nomes de outra escala no mesmo dia
     * @param allowConflict  se falta gente, aceita quem está em outra escala
     * @returns um objeto { field: nome } por culto
     */
    generate({ services, slots, members, getOthers, getBusyNames, allowConflict }) {
        const capacity = {};
        slots.forEach(s => { capacity[s.list] = (capacity[s.list] || 0) + 1; });

        const units = this.buildUnits(members, capacity);
        const people = new Map(members.map(m => {
            const others = getOthers(m);
            return [m, { ...others, dates: others.dates.map(d => ({ ...d, day: this.dayNumber(d.date) })), served: [] }];
        }));
        const days = services.map(s => ({ day: this.dayNumber(s.date), period: s.period, youth: s.youth }));
        const busy = services.map(s => getBusyNames(s.date));
        const isBusy = (m, i) => busy[i].has(normalizeName(m.name));
        const eligible = services.map((service, i) => units.filter(unit => unit.every(m =>
            canServe(m, service.period) && !isUnavailable(m, service.date) && (allowConflict || !isBusy(m, i)))));

        // Tabelas prontas, para a busca testar muito mais combinações
        const pairCost = days.map(a => days.map(b => this.gapCost(a, b)));
        people.forEach((p, m) => {
            p.fixed = days.map((day, i) => (isBusy(m, i) ? this.COST_CONFLICT : 0) + this.COST_PREVIOUS * p.previous +
                p.dates.reduce((sum, d) => sum + this.gapCost(d, day), 0));
        });
        const personCost = m => {
            const { served, load, fixed } = people.get(m);
            const total = served.length + load;
            let cost = this.COST_LOAD * total * total;
            for (let a = 0; a < served.length; a++) {
                cost += fixed[served[a]];
                for (let b = a + 1; b < served.length; b++) cost += pairCost[served[a]][served[b]];
            }
            return cost;
        };
        const canAdd = m => !(m.oncePerMonth && people.get(m).served.length);
        const add = (unit, i) => unit.forEach(m => people.get(m).served.push(i));
        const remove = (unit, i) => unit.forEach(m => {
            const { served } = people.get(m);
            served.splice(served.indexOf(i), 1);
        });

        // Completa um culto com unidades sorteadas que ainda cabem
        const fill = (i, chosen) => {
            const free = { ...capacity };
            chosen.flat().forEach(m => { free[m.list]--; });
            this.shuffle(eligible[i]).forEach(unit => {
                if (chosen.includes(unit) || !unit.every(canAdd)) return;
                const need = {};
                unit.forEach(m => { need[m.list] = (need[m.list] || 0) + 1; });
                if (Object.keys(need).some(list => need[list] > free[list])) return;
                unit.forEach(m => { free[m.list]--; });
                chosen.push(unit);
                add(unit, i);
            });
            return chosen;
        };
        const emptyCost = chosen => this.COST_EMPTY * (slots.length - chosen.flat().length);

        let best = { cost: Infinity, plan: [] };
        for (let round = 0; round < this.ROUNDS; round++) {
            people.forEach(p => { p.served = []; });
            const plan = services.map((_, i) => fill(i, []));
            let cost = plan.reduce((sum, chosen) => sum + emptyCost(chosen), 0);
            people.forEach((_, m) => { cost += personCost(m); });
            if (cost < best.cost) best = { cost, plan: plan.map(c => [...c]) };

            for (let step = 0; step < this.STEPS && services.length; step++) {
                const heat = 300 * (1 - step / this.STEPS) ** 2 + 0.01;
                const next = this.tryMove(plan, eligible, fill, add, remove);
                if (!next) continue;

                // Compara só quem mudou de culto
                const spots = Object.keys(next);
                const moved = new Set(spots.flatMap(i => [...plan[i], ...next[i]]).flat());
                const total = () => [...moved].reduce((sum, m) => sum + personCost(m), 0);
                const apply = (from, to) => spots.forEach(i => {
                    from[i].forEach(u => remove(u, Number(i)));
                    to[i].forEach(u => add(u, Number(i)));
                });
                const empties = chosen => spots.reduce((sum, i) => sum + emptyCost(chosen[i]), 0);
                const before = total() + empties(plan);
                apply(plan, next);
                const change = total() + empties(next) - before;
                if (change <= 0 || Math.random() < Math.exp(-change / heat)) {
                    spots.forEach(i => { plan[i] = next[i]; });
                    cost += change;
                    if (cost < best.cost - 1e-6) best = { cost, plan: plan.map(c => [...c]) };
                } else {
                    apply(next, plan);
                }
            }
        }
        return this.placeInSlots(best.plan, slots);
    },

    // Sorteia uma mudança: { culto: unidades }, ou null se não der
    tryMove(plan, eligible, fill, add, remove) {
        const any = list => list[Math.floor(Math.random() * list.length)];
        const kind = unit => unit.map(m => m.list).sort().join();
        const swap = (chosen, out, unit) => chosen.map(u => u === out ? unit : u);
        const i = Math.floor(Math.random() * plan.length);
        const out = any(plan[i]);
        const dice = Math.random();

        // Tira alguns e completa de novo: acha outra combinação de duplas e vagas
        if (!out || dice < 0.1) {
            const gone = out && Math.random() < 0.5 ? [out] : [...plan[i]];
            const kept = plan[i].filter(u => !gone.includes(u));
            gone.forEach(u => remove(u, i));
            const next = fill(i, [...kept]);
            next.filter(u => !kept.includes(u)).forEach(u => remove(u, i));
            gone.forEach(u => add(u, i));
            return { [i]: next };
        }
        // Duas pessoas trocam de culto entre si
        if (dice < 0.55) {
            const j = Math.floor(Math.random() * plan.length);
            const other = any(plan[j]);
            const fits = i !== j && other && other !== out && kind(other) === kind(out) &&
                !plan[i].includes(other) && !plan[j].includes(out) &&
                eligible[i].includes(other) && eligible[j].includes(out);
            return fits ? { [i]: swap(plan[i], out, other), [j]: swap(plan[j], other, out) } : null;
        }
        // Outra pessoa entra no lugar
        const unit = any(eligible[i]);
        const once = unit.some(m => m.oncePerMonth) && plan.some(chosen => chosen.includes(unit));
        return !once && !plan[i].includes(unit) && kind(unit) === kind(out) ? { [i]: swap(plan[i], out, unit) } : null;
    },

    // Distribui quem foi escolhido entre as vagas, alternando principal e lateral
    placeInSlots(plan, slots) {
        const times = new Map();
        const count = (m, field) => times.get(`${m.list}|${m.id}|${field}`) || 0;
        return plan.map(chosen => {
            const result = {};
            const waiting = this.shuffle(chosen.flat());
            this.shuffle(slots).forEach(slot => {
                const others = slots.filter(s => s.list === slot.list && s !== slot);
                const fit = waiting.filter(m => m.list === slot.list).sort((a, b) => {
                    const lean = m => count(m, slot.field) - others.reduce((sum, s) => sum + count(m, s.field), 0);
                    return lean(a) - lean(b);
                })[0];
                result[slot.field] = fit ? fit.name : '';
                if (!fit) return;
                waiting.splice(waiting.indexOf(fit), 1);
                times.set(`${fit.list}|${fit.id}|${slot.field}`, count(fit, slot.field) + 1);
            });
            return result;
        });
    },

    // Uma unidade é uma pessoa sozinha ou uma dupla que serve junto
    buildUnits(members, capacity) {
        const done = new Set();
        const units = [];
        members.forEach(m => {
            if (done.has(m)) return;
            const partner = m.partnerId &&
                members.find(p => p !== m && !done.has(p) && sameId(p.id, m.partnerId));
            const fits = partner && (partner.list !== m.list || capacity[m.list] >= 2);
            const unit = fits ? [m, partner] : [m];
            unit.forEach(x => done.add(x));
            units.push(unit);
        });
        return units;
    },

    // Dia corrido, sem depender de fuso nem horário de verão
    dayNumber: date => Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000),

    shuffle(list) {
        const copy = [...list];
        for (let i = copy.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy;
    }
};
