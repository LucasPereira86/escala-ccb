"""Gera os arquivos da pasta relatorio/ a partir do projeto Casas-de-Oracao.

Uso:
    git clone https://github.com/RDEsley/Casas-de-Oracao
    python ferramentas/gerar-relatorio.py Casas-de-Oracao/data/churches relatorio

Copia só nome da comum, cidade e dias de culto. Nomes e telefones do
ministério, endereços e coordenadas ficam de fora de propósito.
"""
import json
import sys
from pathlib import Path

DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
source, target = Path(sys.argv[1]), Path(sys.argv[2])
target.mkdir(exist_ok=True)

cities, updated = [], ''
for file in sorted(source.glob('??.json')):
    data = json.loads(file.read_text(encoding='utf-8'))
    updated = max(updated, data['updatedAt'])
    state = {}
    for church in data['churches']:
        # "0-10:00-j": domingo, 10:00, reunião de jovens e menores
        services = sorted({
            f"{DAYS.index(s['day'])}-{s['time']}{'-j' if 'jovens' in s['type'] else ''}"
            for s in church['services'] if not s['time'].startswith('00:')})
        if services:
            state.setdefault(church['city'].strip(), []).append([church['name'].strip(), ' '.join(services)])
    for name, churches in state.items():
        churches.sort()
        cities.append([name, file.stem, len(churches)])
    (target / file.name).write_text(json.dumps(state, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')

cities.sort()
(target / 'cidades.json').write_text(
    json.dumps({'updated': updated, 'cities': cities}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print(len(cities), 'cidades,', sum(c[2] for c in cities), 'comuns, dados de', updated)
