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
 * - servir de novo em até 7 dias custa caro, mesmo que seja em outra escala
 * - o mês anterior só desempata
 */
const Scheduler = {
    ROUNDS: 4,
    STEPS: 15000,

    COST_EMPTY: 100000,
    COST_CONFLICT: 2000,   // já está em outra escala no mesmo dia
    COST_LOAD: 20,         // multiplica o quadrado da carga
    COST_PREVIOUS: 0.5,
    // Custo de servir duas vezes no mesmo dia, no mesmo culto da semana seguinte
    // ou em outro culto dentro de 7 dias
    gapCost(a, b) {
        const days = Math.abs(a.day - b.day);
        if (days === 0) return 200;
        if (days === 7) return a.period === b.period ? 90 : 50;
        return days < 7 ? 25 : 0;
    },

    /**
     * @param services       cultos do mês
     * @param slots          vagas de cada culto: [{ field, list }]
     * @param members        membros, cada um com sua lista em `list`
     * @param getOthers      (membro) => { dates, load, previous }: cultos em que já serve,
     *                       { date, period }, em outras escalas ou nos meses vizinhos;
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
            return [m, { ...others, dates: others.dates.map(d => ({ day: this.dayNumber(d.date), period: d.period })), served: [] }];
        }));
        const days = services.map(s => ({ day: this.dayNumber(s.date), period: s.period }));
        const busy = services.map(s => getBusyNames(s.date));
        const isBusy = (m, i) => busy[i].has(normalizeName(m.name));
        const eligible = services.map((service, i) => units.filter(unit => unit.every(m =>
            canServe(m, service.period) && !isUnavailable(m, service.date) && (allowConflict || !isBusy(m, i)))));

        const personCost = m => {
            const { served, dates, load, previous } = people.get(m);
            const total = served.length + load;
            let cost = this.COST_LOAD * total * total + this.COST_PREVIOUS * previous * served.length;
            served.forEach(i => { if (isBusy(m, i)) cost += this.COST_CONFLICT; });
            const all = [...dates, ...served.map(i => days[i])];
            for (let a = 0; a < all.length; a++) {
                for (let b = a + 1; b < all.length; b++) cost += this.gapCost(all[a], all[b]);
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
                const heat = 40 * (1 - step / this.STEPS) ** 2 + 0.01;
                const i = Math.floor(Math.random() * services.length);
                const old = plan[i];
                // Troca uma pessoa ou dupla; às vezes, o culto inteiro
                const out = Math.random() < 0.7 && old.length ? [old[Math.floor(Math.random() * old.length)]] : [...old];
                const next = old.filter(u => !out.includes(u));
                const before = new Map(old.flat().map(m => [m, personCost(m)]));
                out.forEach(u => remove(u, i));
                const kept = new Set(next.flat());
                fill(i, next);

                let change = emptyCost(next) - emptyCost(old);
                before.forEach((value, m) => { change += personCost(m) - value; });
                next.flat().filter(m => !before.has(m) && !kept.has(m)).forEach(m => {
                    const after = personCost(m);
                    const { served } = people.get(m);
                    const at = served.indexOf(i);
                    served.splice(at, 1);
                    change += after - personCost(m);
                    served.splice(at, 0, i);
                });

                if (change <= 0 || Math.random() < Math.exp(-change / heat)) {
                    plan[i] = next;
                    cost += change;
                    if (cost < best.cost - 1e-6) best = { cost, plan: plan.map(c => [...c]) };
                } else {
                    next.filter(u => !old.includes(u) || out.includes(u)).forEach(u => remove(u, i));
                    out.forEach(u => add(u, i));
                }
            }
        }
        return this.placeInSlots(best.plan, slots);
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
