/* Impressão das escalas em PDF, no mesmo formato de sempre */

const isYouth = service => service.type.includes('(Jovens/Crianças)');

// Junta os tipos de culto da tabela: "Quarta e Domingo Noite, Sábado Tarde"
function describeTypes(rows) {
    const turns = {};
    new Set(rows.map(r => r.type)).forEach(type => {
        const [, day, turn] = /^(\S+) - (Manhã|Tarde|Noite)/.exec(type);
        (turns[turn] = turns[turn] || new Set()).add(day);
    });
    const week = [...DAY_NAMES.slice(1), DAY_NAMES[0]];
    return Object.entries(turns).map(([turn, days]) => `${joinWords(week.filter(d => days.has(d)))} ${turn}`).join(', ');
}

// "Noturnos" só vale se não houver culto de dia
const regularTitle = word => rows =>
    `CULTOS ${rows.every(r => r.type.includes('- Noite')) ? word : 'REGULARES'} (${describeTypes(rows)})`;

const youthTitle = rows => `${describeTypes(rows).toUpperCase()} (Jovens/Crianças)`;

function openPDF(def, pdf, schedule) {
    if (!window.jspdf) {
        return toast('O gerador de PDF não carregou. Verifique a internet e recarregue a página.', true);
    }
    const doc = new window.jspdf.jsPDF(pdf.orientation, 'mm', 'a4');
    const width = doc.internal.pageSize.width;
    const height = doc.internal.pageSize.height;
    const period = `${MONTH_NAMES[schedule.month]} ${schedule.year}`;
    const margin = pdf.orientation === 'landscape' ? 15 : 10;

    doc.setFillColor(...pdf.color);
    doc.rect(0, 0, width, 30, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold').setFontSize(18);
    doc.text(state.info.name, width / 2, 12, { align: 'center' });
    doc.setFont('helvetica', 'normal').setFontSize(12);
    doc.text(`${state.info.city} - ${state.info.neighborhood}`, width / 2, 20, { align: 'center' });
    doc.setFontSize(10);
    doc.text(`${pdf.title} - ${period}`, width / 2, 27, { align: 'center' });

    let y = 40;
    const services = toList(schedule.services);
    pdf.tables.forEach(table => {
        const rows = table.filter ? services.filter(table.filter) : services;
        const slots = def.slots.filter(s => table.fields.includes(s.field));
        if (!rows.length || (table.skipEmpty && !rows.some(r => slots.some(s => r[s.field])))) return;
        if (y > height - 50) { doc.addPage(); y = 20; }

        const hideType = table.hideSingleType && new Set(rows.map(r => r.type)).size === 1;
        const color = table.color || pdf.color;
        doc.setTextColor(...color);
        doc.setFont('helvetica', 'bold').setFontSize(12);
        doc.text(typeof table.title === 'function' ? table.title(rows) : table.title, margin, y);
        doc.autoTable({
            startY: y + 5,
            head: [['Data', ...(hideType ? [] : ['Culto']), ...slots.map(s => s.label)]],
            body: rows.map(r => [r.date, ...(hideType ? [] : [r.type]), ...slots.map(s => r[s.field] || '-')]),
            theme: 'grid',
            headStyles: { fillColor: color, textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center', fontSize: 9 },
            bodyStyles: { fontSize: 9, halign: 'center', ...(table.fill ? { fillColor: table.fill } : {}) },
            margin: { left: margin, right: margin, bottom: 18 }
        });
        y = doc.lastAutoTable.finalY + 12;
    });

    const now = new Date();
    doc.setTextColor(100, 100, 100);
    doc.setFont('helvetica', 'normal').setFontSize(8);
    doc.text(`Gerado em ${now.toLocaleDateString('pt-BR')} às ${now.toLocaleTimeString('pt-BR')}`,
        width / 2, height - 10, { align: 'center' });

    const url = URL.createObjectURL(doc.output('blob'));
    if (!window.open(url, '_blank')) {
        const link = document.createElement('a');
        link.href = url;
        link.download = `${pdf.file}_${period.replace(' ', '_')}.pdf`;
        link.click();
    }
    setTimeout(() => URL.revokeObjectURL(url), 30000);
}
