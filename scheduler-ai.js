/**
 * AI SCHEDULER LOGIC
 * Automates the schedule generation respecting availability constraints.
 * 
 * Correções aplicadas:
 * - Correção 1: Disponibilidade padrão false (não true)
 * - Correção 2: previousSchedule utilizado para balanceamento entre meses
 * - Correção 3: handlePartnerAssignment com validação completa
 * - Correção 4: oncePerMonth como exclusão absoluta (não penalty)
 * - Correção 5: Culto consecutivo como filtro (com fallback)
 */

const AI_SCHEDULER = {
    /**
     * Main function to generate the schedule
     */
    generate: function (month, year, members, previousSchedule, getAssignedSomForDate) {
        console.log(`🤖 AI: Starting generation for ${month}/${year}`);

        const services = getServiceDays(month, year);
        const schedule = [];

        // Helper to track usage count for load balancing
        const usageCount = {};

        // Initialize counts
        [...members.porteiros, ...members.auxiliares].forEach(m => {
            usageCount[m.id] = 0;
        });

        // ✅ CORREÇÃO 2: Incorporar histórico do mês anterior para balanceamento
        if (previousSchedule && previousSchedule.length > 0) {
            const allMembers = [...members.porteiros, ...members.auxiliares];
            const nameToId = {};
            allMembers.forEach(m => { nameToId[m.name] = m.id; });

            previousSchedule.forEach(entry => {
                // entry pode ter: porteiroPrincipal, porteiroLateral, auxiliarPrincipal, auxiliarLateral
                // OU pode ter: member.name (formato do AI_SCHEDULER)
                const roles = ['porteiroPrincipal', 'porteiroLateral', 'auxiliarPrincipal', 'auxiliarLateral'];
                roles.forEach(role => {
                    if (entry[role]) {
                        const memberId = nameToId[entry[role]];
                        if (memberId !== undefined && usageCount[memberId] !== undefined) {
                            usageCount[memberId] += 0.5; // Peso menor que o mês atual (0.5 vs 1.0)
                        }
                    }
                });
            });
            console.log('🤖 AI: Previous month data loaded for balancing');
        }

        for (let i = 0; i < services.length; i++) {
            const service = services[i];
            const serviceDate = service.date;
            const isWednesday = serviceDate.getDay() === 3;
            const isSunday = serviceDate.getDay() === 0;
            const isSundayMorning = isSunday && service.type.includes('Manhã');
            const isSundayNight = isSunday && !service.type.includes('Manhã');

            const somNamesOnDay = typeof getAssignedSomForDate === 'function' ? getAssignedSomForDate(serviceDate) : [];

            const serviceContext = {
                date: serviceDate,
                isWednesday,
                isSundayMorning,
                isSundayNight,
                somNamesOnDay
            };

            // Helpers to check if slot is already filled (by partner logic)
            const isRoleFilled = (role) => schedule.some(s => s.serviceIndex === i && s.role === role);

            // 1. Select Porteiros (Irmãos)
            // Porteiro Principal
            if (!isRoleFilled('porteiroPrincipal')) {
                const porteiroP = this.selectBestCandidate(
                    members.porteiros,
                    usageCount,
                    serviceContext,
                    schedule,
                    services,
                    'porteiroPrincipal',
                    i,
                    members
                );

                if (porteiroP) {
                    this.assignMember(schedule, usageCount, i, 'porteiroPrincipal', porteiroP);
                    this.handlePartnerAssignment(porteiroP, members, schedule, usageCount, i, services);
                }
            }

            // Porteiro Lateral
            if (!isRoleFilled('porteiroLateral')) {
                // Get exclusion list (people already in this service)
                const currentServiceMembers = schedule.filter(s => s.serviceIndex === i).map(s => s.member.id);

                const porteiroL = this.selectBestCandidate(
                    members.porteiros,
                    usageCount,
                    serviceContext,
                    schedule,
                    services,
                    'porteiroLateral',
                    i,
                    members,
                    currentServiceMembers
                );

                if (porteiroL) {
                    this.assignMember(schedule, usageCount, i, 'porteiroLateral', porteiroL);
                    this.handlePartnerAssignment(porteiroL, members, schedule, usageCount, i, services);
                }
            }

            // 2. Select Auxiliares (Irmãs)
            // Auxiliar Principal
            if (!isRoleFilled('auxiliarPrincipal')) {
                const currentServiceMembers = schedule.filter(s => s.serviceIndex === i).map(s => s.member.id);

                const auxiliarP = this.selectBestCandidate(
                    members.auxiliares,
                    usageCount,
                    serviceContext,
                    schedule,
                    services,
                    'auxiliarPrincipal',
                    i,
                    members,
                    currentServiceMembers
                );

                if (auxiliarP) {
                    this.assignMember(schedule, usageCount, i, 'auxiliarPrincipal', auxiliarP);
                    this.handlePartnerAssignment(auxiliarP, members, schedule, usageCount, i, services);
                }
            }

            // Auxiliar Lateral
            if (!isRoleFilled('auxiliarLateral')) {
                const currentServiceMembers = schedule.filter(s => s.serviceIndex === i).map(s => s.member.id);

                const auxiliarL = this.selectBestCandidate(
                    members.auxiliares,
                    usageCount,
                    serviceContext,
                    schedule,
                    services,
                    'auxiliarLateral',
                    i,
                    members,
                    currentServiceMembers
                );

                if (auxiliarL) {
                    this.assignMember(schedule, usageCount, i, 'auxiliarLateral', auxiliarL);
                    this.handlePartnerAssignment(auxiliarL, members, schedule, usageCount, i, services);
                }
            }
        }

        return schedule;
    },

    assignMember: function (schedule, usageCount, serviceIndex, role, member) {
        usageCount[member.id]++;
        schedule.push({ serviceIndex, role, member });
    },

    /**
     * ✅ CORREÇÃO 3: Partner assignment com validação completa
     * Se o membro tem parceiro, tenta atribuí-lo ao mesmo culto
     * MAS agora verifica: disponibilidade, oncePerMonth, consecutivo, e duplicação
     */
    handlePartnerAssignment: function (member, allMembers, schedule, usageCount, serviceIndex, services) {
        if (!member.partnerId) return;

        // Find partner (apenas em porteiros e auxiliares)
        const partnerId = member.partnerId;
        let partner = allMembers.porteiros.find(m => m.id == partnerId);
        let partnerType = 'porteiro';
        if (!partner) {
            partner = allMembers.auxiliares.find(m => m.id == partnerId);
            partnerType = 'auxiliar';
        }

        if (!partner) return; // Partner not found (maybe deleted)

        // Check if partner is already scheduled in this service
        if (schedule.some(s => s.serviceIndex === serviceIndex && s.member.id == partner.id)) return;

        // ✅ NOVO: Verificar disponibilidade do parceiro
        const service = services[serviceIndex];
        const serviceDate = service.date;
        const serviceContext = {
            date: serviceDate,
            isWednesday: serviceDate.getDay() === 3,
            isSundayMorning: serviceDate.getDay() === 0 && service.type.includes('Manhã'),
            isSundayNight: serviceDate.getDay() === 0 && !service.type.includes('Manhã')
        };

        if (!this.checkAvailability(partner, serviceContext)) {
            console.log(`🤖 Parceiro ${partner.name} indisponível para este culto`);
            return;
        }

        // ✅ NOVO: Verificar oncePerMonth do parceiro
        if (partner.oncePerMonth) {
            const alreadyAssigned = schedule.some(s => s.member.id == partner.id);
            if (alreadyAssigned) {
                console.log(`🤖 Parceiro ${partner.name} já escalado este mês (1x/mês)`);
                return;
            }
        }

        // ✅ NOVO: Verificar culto consecutivo do parceiro
        if (serviceIndex > 0) {
            const prevAssigned = schedule.filter(s => s.serviceIndex === serviceIndex - 1);
            if (prevAssigned.some(s => s.member.id == partner.id)) {
                console.log(`🤖 Parceiro ${partner.name} em culto consecutivo, pulando`);
                return;
            }
        }

        // Determine available role for partner
        const isRoleFilled = (r) => schedule.some(s => s.serviceIndex === serviceIndex && s.role === r);

        let targetRole = null;
        if (partnerType === 'porteiro') {
            if (!isRoleFilled('porteiroPrincipal')) targetRole = 'porteiroPrincipal';
            else if (!isRoleFilled('porteiroLateral')) targetRole = 'porteiroLateral';
        } else {
            if (!isRoleFilled('auxiliarPrincipal')) targetRole = 'auxiliarPrincipal';
            else if (!isRoleFilled('auxiliarLateral')) targetRole = 'auxiliarLateral';
        }

        if (targetRole) {
            this.assignMember(schedule, usageCount, serviceIndex, targetRole, partner);
            console.log(`🤖 Parceiro ${partner.name} atribuído como ${targetRole}`);
        }
    },

    /**
     * ✅ CORREÇÃO 4 + 5: Selects the best candidate for a specific slot
     * - oncePerMonth agora é exclusão absoluta (filtro hard)
     * - Culto consecutivo tentado como exclusão, com fallback para penalty
     */
    selectBestCandidate: function (candidates, usageCount, context, currentSchedule, allServices, roleName, serviceIndex, allMembers, excludeIds = []) {
        // Base filter: availability + oncePerMonth + exclude already assigned
        const baseFilter = (c) => {
            // 1. Check strict exclusion (already picked in this service)
            if (excludeIds.includes(c.id)) return false;

            // 2. Check Availability Rules (Day of week, etc)
            if (!this.checkAvailability(c, context)) return false;

            // ✅ Excluir se escalado na escala de Som no mesmo dia
            if (context.somNamesOnDay && context.somNamesOnDay.includes(c.name.trim().toLowerCase())) {
                return false;
            }

            // 3. ✅ CORREÇÃO 4: oncePerMonth como exclusão absoluta
            if (c.oncePerMonth && usageCount[c.id] >= 1) return false;

            // 4. Partner Constraint Logic
            if (c.partnerId) {
                const partnerId = c.partnerId;

                // Find partner object
                let partner = allMembers.porteiros.find(m => m.id == partnerId);
                let partnerType = 'porteiro';
                if (!partner) {
                    partner = allMembers.auxiliares.find(m => m.id == partnerId);
                    partnerType = 'auxiliar';
                }

                if (partner) {
                    // Check if partner is already scheduled in this service (then it's ok, we join them)
                    const partnerInService = currentSchedule.find(s => s.serviceIndex === serviceIndex && s.member.id == partner.id);
                    if (partnerInService) return true;

                    // If partner NOT in service, check if they CAN be added
                    const isRoleFilled = (r) => currentSchedule.some(s => s.serviceIndex === serviceIndex && s.role === r);
                    let partnerHasSlot = false;
                    if (partnerType === 'porteiro') {
                        partnerHasSlot = !isRoleFilled('porteiroPrincipal') || !isRoleFilled('porteiroLateral');
                    } else {
                        partnerHasSlot = !isRoleFilled('auxiliarPrincipal') || !isRoleFilled('auxiliarLateral');
                    }

                    if (!partnerHasSlot) return false; // No room for partner

                    // Check partner availability for this time
                    if (!this.checkAvailability(partner, context)) return false;
                    if (context.somNamesOnDay && context.somNamesOnDay.includes(partner.name.trim().toLowerCase())) return false;
                    if (partner.oncePerMonth && usageCount[partner.id] >= 1) return false;
                }
            }

            return true;
        };

        // ✅ CORREÇÃO 5: Tentar primeiro SEM consecutivos; se vazio, permitir com penalty
        let available = candidates.filter(c => {
            if (!baseFilter(c)) return false;

            // Tentar excluir quem serviu no culto anterior
            if (serviceIndex > 0) {
                const prevAssigned = currentSchedule.filter(s => s.serviceIndex === serviceIndex - 1);
                if (prevAssigned.some(s => s.member.id == c.id)) return false;
            }

            return true;
        });

        // Se ninguém sobrou sem consecutivo, fazer fallback permitindo consecutivo com penalty
        if (available.length === 0) {
            available = candidates.filter(c => baseFilter(c));

            if (available.length === 0) return null;

            // Aplicar penalty de consecutivo no scoring
            available = available.sort(() => Math.random() - 0.5);
            available.sort((a, b) => {
                let scoreA = usageCount[a.id] || 0;
                let scoreB = usageCount[b.id] || 0;

                // Penalty por consecutivo
                if (serviceIndex > 0) {
                    const prevAssigned = currentSchedule.filter(s => s.serviceIndex === serviceIndex - 1);
                    if (prevAssigned.some(s => s.member.id == a.id)) scoreA += 3;
                    if (prevAssigned.some(s => s.member.id == b.id)) scoreB += 3;
                }

                return scoreA - scoreB;
            });

            console.log(`🤖 Fallback: permitindo consecutivo para ${roleName} no culto ${serviceIndex}`);
            return available[0];
        }

        // Shuffle for randomness
        available = available.sort(() => Math.random() - 0.5);

        // Sort by usage (Least used first)
        available.sort((a, b) => {
            const countA = usageCount[a.id] || 0;
            const countB = usageCount[b.id] || 0;
            return countA - countB;
        });

        // Pick the top one
        return available[0];
    },

    /**
     * ✅ CORREÇÃO 1: Checks if a member is available for a specific context
     * Membro sem availability definida = INDISPONÍVEL (não disponível)
     */
    checkAvailability: function (member, context) {
        // ✅ CORREÇÃO 1: Se não tem objeto de disponibilidade, considerar indisponível
        if (!member.availability) return false;

        const { isWednesday, isSundayMorning, isSundayNight } = context;

        // Check Wednesday
        if (isWednesday && !member.availability.wednesday) return false;

        // Check Sunday Morning
        if (isSundayMorning && !member.availability.sunday_morning) return false;

        // Check Sunday Night
        if (isSundayNight && !member.availability.sunday_night) return false;

        return true;
    }
};
