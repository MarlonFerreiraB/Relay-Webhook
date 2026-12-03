# Relay de Webhooks

Mediador assíncrono entre um produtor (envia avisos) e um destinatário. Valida e guarda o aviso, responde 202 e entrega depois, com retry. Design completo em `docs/design.md`.

## Stack
Node 22+ (JavaScript, ESM), Fastify, PostgreSQL com driver `pg` (SQL escrito à mão, sem ORM), `node:test` para testes, ESLint.

## Comandos
- Instalar: `npm install`
- Banco local: `docker compose up -d db`
- Dev: `npm run dev` (`node --watch src/server.js`)
- Testes (todos): `npm test` (`node --test`)
- Testes (um arquivo): `node --test test/<arquivo>.test.js`
- Lint: `npm run lint`

## Decisões de design (não reabrir sem me perguntar)
- Entrega pelo menos uma vez; duplicidade é esperada. Sem garantia de ordem entre avisos.
- Fluxo: validar → gravar → enfileirar → 202 → entregar → registrar resultado.
- O 202 só sai depois do commit que grava o aviso já como "enfileirado" (mesma transação). Assim uma queda entre gravar e enfileirar não perde aviso.
- O banco é a fila: tabela com status e `proxima_tentativa`. Não adicionar Redis nem outro serviço de fila sem perguntar.
- O produtor só recebe 202, 400 (corpo vazio ou JSON inválido) ou 401 (assinatura). Nunca recebe a resposta do destinatário nem aviso de descarte.
- Avisos rejeitados não são guardados: só motivo e hora, sem conteúdo.
- Fase rápida: timeout 5 s; 5 tentativas; intervalos 10, 20, 30, 40, 50 s; jitter ±20%.
- Fase lenta: rodada a cada 3 min, lote de 20, mais antigos primeiro (hora de chegada); teto de 60 min desde a chegada; depois vira "descartado".
- Ao esgotar a fase rápida, o aviso espera a próxima rodada da fase lenta.
- Resposta 429 com Retry-After: respeitar; próxima tentativa em min(valor recebido, tempo que falta até o teto de 60 min).

## Classificação de falhas (somente em `classificarFalha()`; alterar com testes)
- Entregue: qualquer 2xx. Não analisar o corpo da resposta.
- Temporária (tenta de novo): 5xx, 429, 408, timeout, conexão recusada, erro de DNS e qualquer código inesperado.
- Permanente (sai da fila de reenvio): 400, 401, 403, 404, 410 e 3xx. Não seguir redirecionamento.
- Falha permanente e descarte nunca apagam o registro: ficam no histórico com status e código.

## Concorrência e duplicidade
- Dois entregadores nunca pegam o mesmo aviso: claim atômico no banco com lease maior que o timeout de entrega. Se o entregador morrer, a lease expira e o aviso volta à fila.
- ID do aviso com restrição `UNIQUE`. ID já visto: responder 202 sem gravar de novo. Nunca gerar outro ID para um aviso recebido.
- O mesmo ID vai em todas as tentativas de entrega ao destinatário, que deduplica. IDs guardados por 24 h.

## Convenções que fogem do padrão
- Assinatura HMAC-SHA256 sobre o corpo cru. No Fastify, parser de `Buffer` para `application/json`: validar a assinatura antes do `JSON.parse`; comparar com `crypto.timingSafeEqual`.
- Testes de rota usam `app.inject()`, sem abrir porta.
- Claim do aviso: `SELECT ... FOR UPDATE SKIP LOCKED` dentro de transação.
- Tempo vem do relógio injetável; nunca chamar a hora do sistema direto no código de entrega.
- Intervalos, lote, teto, timeout e validade dos IDs ficam em configuração, não fixos no código.
- Logs só com ID, status e latência. Nunca payload, cabeçalhos de autorização nem segredos.

## Armadilhas
- Teste de retry com espera real é proibido: usar o relógio falso.
- Testes usam um destinatário falso local; não chamar URLs externas.

## Ainda não decidido (pergunte antes de implementar)
- Mesmo ID com corpo diferente: rejeitar ou ignorar?
- Duração da lease.
- Cadastro de produtor e destinatário (URL, segredo) e tamanho máximo do corpo.

## Limites
- Sempre: rodar testes e lint antes de dar a tarefa por concluída.
- Perguntar antes: mudar a política de retry, o schema do banco, `classificarFalha()` ou adicionar dependência.
- Nunca: aceitar destino em IP interno ou de metadados (SSRF). Nunca commitar `.env` ou segredos.
