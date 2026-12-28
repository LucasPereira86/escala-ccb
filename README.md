# Escala CCB

Site para montar as escalas de porteiros, auxiliares da porta, som e brigadistas da congregação.
Publicado em <https://lucaspereira86.github.io/escala-ccb/>.

## Recursos

- Dias de culto configuráveis por congregação, em Ajustes
- Cadastro de membros com cultos em que podem servir, datas em que não podem, limite de 1 vez por mês e dupla ou casal
- Preenchimento automático da escala do mês, com ajuste manual
- PDF para impressão
- Login por email; cada conta tem os próprios dados

## Arquivos

- `index.html`, `styles.css`: telas
- `app.js`: membros, escalas e ajustes
- `scheduler.js`: regras do preenchimento automático
- `pdf.js`: impressão
- `firebase-config.js`: conexão com o Firebase, login e gravação
- `database.rules.json`: regras do Realtime Database

## Administrador

Só o administrador vê e troca o código de acesso usado para criar contas.
Para definir quem é, no console do Firebase:

1. Em **Authentication > Usuários**, copie o UID da conta.
2. Em **Realtime Database > Dados**, dentro de `settings`, crie `adminUid` com esse UID como texto.
3. Em **Realtime Database > Regras**, publique o conteúdo de `database.rules.json`.
