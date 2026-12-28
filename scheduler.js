/**
 * Preenchimento automático da escala
 *
 * - só escala quem pode naquele dia da semana e não está indisponível na data
 * - "1 vez por mês" é limite absoluto
 * - quem forma dupla ou casal na mesma escala serve junto
 * - evita cultos seguidos, repetindo só quando falta gente
 * - evita quem já está em outra escala no mesmo dia
 * - equilibra a quantidade, levando em conta o mês anterior
 */
const Scheduler = {
    UNITS_PER_GROUP: 8,
    COST_CONSECUTIVE: 100,
    COST_CONFLICT: 1000,

    /**
     * @param services       cultos do mês
     * @param slots          vagas de cada culto: [{ field, list }]
     * @param members        membros, cada um com sua lista em `list`
     * @param previousNames  nomes escalados no mês anterior, com repetição
     * @param getBusyNames   (date) => Set com nomes de outra escala no mesmo dia
     * @param allowConflict  se falta gente, aceita quem está em outra escala
     * @returns um objeto { field: nome } por culto
     */
    generate({ services, slots, members, previousNames, getBusyNames, allowConflict }) {
        const usage = new Map();
        const monthCount = new Map();
        members.forEach(m => {
            usage.set(m, 0.5 * previousNames.filter(n => n === m.name).length);
            monthCount.set(m, 0);
        });

        const capacity = {};
        slots.forEach(s => { capacity[s.list] = (capacity[s.list] || 0) + 1; });

        const units = this.buildUnits(members, capacity);
        let previous = new Set();

        return services.map(service => {
            const busy = getBusyNames(service.date);
            const isBusy = m => busy.has(normalizeName(m.name));

            const eligible = units.filter(unit => unit.every(m =>
                m.availability && m.availability[service.period] &&
                !isUnavailable(m, service.date) &&
                !(m.oncePerMonth && monthCount.get(m) >= 1) &&
                (allowConflict || !isBusy(m))));

            const cost = unit => unit.reduce((sum, m) => sum + usage.get(m) +
                (previous.has(m) ? this.COST_CONSECUTIVE : 0) +
                (isBusy(m) ? this.COST_CONFLICT : 0), 0);

            const chosen = this.pickBest(this.buildPool(eligible, cost), capacity, slots.length);
            chosen.forEach(m => {
                usage.set(m, usage.get(m) + 1);
                monthCount.set(m, monthCount.get(m) + 1);
            });
            previous = new Set(chosen);

            const waiting = this.shuffle(chosen);
            const result = {};
            slots.forEach(slot => {
                const i = waiting.findIndex(m => m.list === slot.list);
                result[slot.field] = i === -1 ? '' : waiting.splice(i, 1)[0].name;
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

    // Os mais baratos de cada tipo, para a busca ser rápida sem deixar função de fora
    buildPool(units, cost) {
        const groups = {};
        this.shuffle(units)
            .map(unit => ({ unit, cost: cost(unit) }))
            .sort((a, b) => a.cost - b.cost)
            .forEach(item => {
                const key = item.unit.map(m => m.list).sort().join('+');
                (groups[key] = groups[key] || []).push(item);
            });
        return Object.values(groups).flatMap(g => g.slice(0, this.UNITS_PER_GROUP));
    },

    // Combinação que preenche mais vagas com o menor custo
    pickBest(pool, capacity, total) {
        let best = { filled: 0, cost: Infinity, members: [] };
        const used = {};
        const search = (start, chosen, cost) => {
            if (chosen.length > best.filled || (chosen.length === best.filled && cost < best.cost)) {
                best = { filled: chosen.length, cost, members: chosen };
            }
            if (chosen.length === total) return;
            for (let i = start; i < pool.length; i++) {
                const { unit, cost: unitCost } = pool[i];
                unit.forEach(m => { used[m.list] = (used[m.list] || 0) + 1; });
                if (unit.every(m => used[m.list] <= capacity[m.list])) {
                    search(i + 1, [...chosen, ...unit], cost + unitCost);
                }
                unit.forEach(m => { used[m.list]--; });
            }
        };
        search(0, [], 0);
        return best.members;
    },

    shuffle(list) {
        const copy = [...list];
        for (let i = copy.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy;
    }
};
