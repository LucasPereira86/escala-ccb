# Escala CCB

Site para montar as escalas de porteiros, auxiliares da porta, som e brigadistas da congregação.
Publicado em <https://lucaspereira86.github.io/escala-ccb/>.

## Recursos

- Dias de culto configuráveis por congregação, em Ajustes
- Cadastro de membros com cultos em que podem servir, datas em que não podem, limite de 1 vez por mês e dupla ou casal
- Preenchimento automático que equilibra o mês somando todas as escalas, com ajuste manual
- PDF para impressão
- Login por email; cada conta tem os próprios dados

## Arquivos

- `index.html`, `styles.css`: telas
- `app.js`: membros, escalas e ajustes
- `scheduler.js`: regras do preenchimento automático
- `report.js`: mini relatório da tela de entrada
- `relatorio/`: dias de culto por cidade, gerados por `ferramentas/gerar-relatorio.py`
- `pdf.js`: impressão
- `firebase-config.js`: conexão com o Firebase, login e gravação
- `database.rules.json`: regras do Realtime Database

## Administrador

Só o administrador vê e troca o código de acesso usado para criar contas.
Para definir quem é, no console do Firebase:

1. Em **Authentication > Usuários**, copie o UID da conta.
2. Em **Realtime Database > Dados**, dentro de `settings`, crie `adminUid` com esse UID como texto.
3. Em **Realtime Database > Regras**, publique o conteúdo de `database.rules.json`.

## Mini relatório

Os dias de culto vêm do projeto [Casas-de-Oracao](https://github.com/RDEsley/Casas-de-Oracao), de Richard Oliveira (licença MIT, em `relatorio/LICENCA-Casas-de-Oracao.txt`), que copia o relatório público da Congregação.
Só nome da comum, cidade e horários são usados. Os dados não se atualizam sozinhos: para renovar, siga as instruções no início de `ferramentas/gerar-relatorio.py`.
Este site é independente, sem vínculo com a Congregação Cristã no Brasil.
