# Sistema de Biblioteca
## Arquitetura escolhida
Monolito em camadas com camadas fechadas:
Controller < Service < Repository < Banco de dados

- Cada domínio é um módulo NestJS (`LivroModule`, `EmprestimoModule`)
- Controller: recebe HTTP, valida entrada (DTO/Pipe), chama o Service. Não deverá acessar o Repository.
- Service: regras de negócio. Não deve conhecer SQL.
- Repository: acessa os dados. Não tem regras de negócio.
- Injeção de dependência via container Nest; repositórios serão registrados por tokens (Symbol).

## Entidades do sistema
### Livro
* id
* titulo (string)
* autor (string)
* isbn (string)
* disponivel (boolean, default true)

### Emprestimo
* id
* livro_id
* leitor (string)
* data_emprestimo
* data_devolucao
* status (ATIVO ou DEVOLVIDO)

## Rotas
| Método | Rota | Função |
|---|---|---|
| POST | /livros | Cadastra livro |
| GET | /livros | Lista os livros |
| POST | /emprestimos | Cria empréstimo (valida se o livro está disponível |
| PUT | /emprestimos/{id}/devolucao | Registra quando o livro é devolvido |
| GET | /emprestimos | Lista os empréstimos |

## Regras de negócio (Camada Service)
1. Não emprestar um livro indisponível - retornar HTTP 409
2. Ao criar um empréstimo: livro.disponivel = false
3. Ao devolver um livro: livro.disponivel = true, data_devolucao = now(), status = DEVOLVIDO
4. Não devolver empréstimo já devolvido - retornar HTTP 409

## Stack
- NestJS
- TypeORM + PostgreSQL
- Docker Compose

## Esqueleto do Sistema

```text
src/
├── main.ts
├── app.module.ts
├── livro/
│   ├── livro.module.ts
│   ├── livro.controller.ts
│   ├── livro.service.ts
│   ├── livro.entity.ts
│   ├── dto/
│   │   └── criar-livro.dto.ts
│   └── repository/
│       ├── livro.repository.ts          (interface + token)
│       └── livro.repository.typeorm.ts  (implementação)
└── emprestimo/
    ├── emprestimo.module.ts
    ├── emprestimo.controller.ts
    ├── emprestimo.service.ts
    ├── emprestimo.entity.ts
    ├── dto/
    │   └── criar-emprestimo.dto.ts
    └── repository/
        ├── emprestimo.repository.ts
        └── emprestimo.repository.typeorm.ts
```

# Comportamento do Sistema

**Atenção**: Os testes abaixo foram feitos em um momento mais recente, portanto o arquivo diario_de_desenvolvimento/d07 - testes.md está desatualizado e serviu apenas para registro durante a criação do sistema.

## Preparação do ambiente

```bash
cp .env.example .env        # e definir DATABASE_PASSWORD
docker compose up -d db     # sobe só o PostgreSQL, em segundo plano (-d)
npm run start:dev           # inicia a API em modo watch
```

Para zerar o banco entre execuções: `docker compose down -v`.

Para facilitar a leitura, os comandos abaixo usam este formato:

```bash
curl -s -w '\nHTTP %{http_code}\n' <demais argumentos>
```

---

## Teste 1 – Cadastrar livro

**Esperado:** 201 e livro criado com `disponivel: true`.

```bash
curl -s -w '\nHTTP %{http_code}\n' -X POST http://localhost:3000/livros \
  -H "Content-Type: application/json" \
  -d '{"titulo":"Dom Casmurro","autor":"Machado de Assis","isbn":"123"}'
```

Saída:

```
{"id":1,"titulo":"Dom Casmurro","autor":"Machado de Assis","isbn":"123","disponivel":true}
HTTP 201
```

Conferência com `GET /livros`:

```bash
curl -s -w '\nHTTP %{http_code}\n' http://localhost:3000/livros
```

```
[{"id":1,"titulo":"Dom Casmurro","autor":"Machado de Assis","isbn":"123","disponivel":true}]
HTTP 200
```

---

## Teste 2 – Validação de entrada

**Esperado:** 400 com mensagens de validação.

```bash
curl -s -w '\nHTTP %{http_code}\n' -X POST http://localhost:3000/livros \
  -H "Content-Type: application/json" \
  -d '{"titulo":""}'
```

Saída:

```
{"message":["titulo should not be empty","autor should not be empty","autor must be a string","isbn should not be empty","isbn must be a string"],"error":"Bad Request","statusCode":400}
HTTP 400
```

---

## Teste 3 – Criar empréstimo

**Esperado:** 201, empréstimo `ATIVO`, `data_devolucao` nula e livro com `disponivel: false`.

```bash
curl -s -w '\nHTTP %{http_code}\n' -X POST http://localhost:3000/emprestimos \
  -H "Content-Type: application/json" \
  -d '{"livro_id":1,"leitor":"João"}'

curl -s -w '\nHTTP %{http_code}\n' http://localhost:3000/livros
```

Saída:

```
{"id":1,"livro":{"id":1,"titulo":"Dom Casmurro","autor":"Machado de Assis","isbn":"123","disponivel":false},"leitor":"João","data_emprestimo":"2026-11-30T02:20:12.524Z","data_devolucao":null,"status":"ATIVO"}
HTTP 201

[{"id":1,"titulo":"Dom Casmurro","autor":"Machado de Assis","isbn":"123","disponivel":false}]
HTTP 200
```

---

## Teste 4 – Emprestar livro indisponível

**Esperado:** 409.

O livro 1 continua emprestado (empréstimo 1, criado no teste 3, ainda `ATIVO`), então não é preciso nenhuma preparação: basta repetir o pedido.

```bash
curl -s -w '\nHTTP %{http_code}\n' -X POST http://localhost:3000/emprestimos \
  -H "Content-Type: application/json" \
  -d '{"livro_id":1,"leitor":"João"}'
```

Saída:

```
{"message":"Livro indisponível para empréstimo","error":"Conflict","statusCode":409}
HTTP 409
```

---

## Teste 5 – Livro que não existe

**Esperado:** 404.

```bash
curl -s -w '\nHTTP %{http_code}\n' -X POST http://localhost:3000/emprestimos \
  -H "Content-Type: application/json" \
  -d '{"livro_id":999,"leitor":"Maria"}'
```

Saída:

```
{"message":"Livro não encontrado","error":"Not Found","statusCode":404}
HTTP 404
```

---

## Teste 6 – Devolver livro

**Esperado:** 200, status `DEVOLVIDO`, `data_devolucao` preenchida e livro com `disponivel: true`.

```bash
curl -s -w '\nHTTP %{http_code}\n' -X PUT http://localhost:3000/emprestimos/1/devolucao
```

Saída:

```
{"id":1,"livro":{"id":1,"titulo":"Dom Casmurro","autor":"Machado de Assis","isbn":"123","disponivel":true},"leitor":"João","data_emprestimo":"2026-11-30T06:46:52.808Z","data_devolucao":"2026-11-30T02:48:19.759Z","status":"DEVOLVIDO"}
HTTP 200
```

Conferência do livro:

```bash
curl -s -w '\nHTTP %{http_code}\n' http://localhost:3000/livros
```

```
[{"id":1,"titulo":"Dom Casmurro","autor":"Machado de Assis","isbn":"123","disponivel":true}]
HTTP 200
```

Conferência da lista de empréstimos (apenas o empréstimo 1 existe; os pedidos dos testes 4 e 5 foram recusados e não criaram nada):

```bash
curl -s -w '\nHTTP %{http_code}\n' http://localhost:3000/emprestimos
```

```
[{"id":1,"livro":{"id":1,"titulo":"Dom Casmurro","autor":"Machado de Assis","isbn":"123","disponivel":true},"leitor":"João","data_emprestimo":"2026-11-30T06:28:54.639Z","data_devolucao":"2026-11-30T02:29:38.236Z","status":"DEVOLVIDO"}]
HTTP 200
```

---

## Teste 7 – Devolver duas vezes

**Esperado:** 409.

```bash
curl -s -w '\nHTTP %{http_code}\n' -X PUT http://localhost:3000/emprestimos/1/devolucao
```

Saída:

```
{"message":"Empréstimo já devolvido","error":"Conflict","statusCode":409}
HTTP 409
```

## Teste 8 - Devolver empréstimo inexistente

**Esperado:** 404

```bash
curl -s -w '\nHTTP %{http_code}\n' -X PUT http://localhost:3000/emprestimos/999/devolucao
```

Saída:

```bash
{"message":"Empréstimo não encontrado","error":"Not Found","statusCode":404}
HTTP 404
```

## Teste 9 - Id inválido

**Esperado:** 400

```bash
curl -s -w '\nHTTP %{http_code}\n' -X PUT http://localhost:3000/emprestimos/abc/devolucao
```

Saída:

```bash
{"message":"Validation failed (numeric string is expected)","error":"Bad Request","statusCode":400}
HTTP 400
```

## Teste 10 - Leitor inválido

**Esperado:** 400


```bash
curl -s -w '\nHTTP %{http_code}\n' -X POST http://localhost:3000/emprestimos \
  -H "Content-Type: application/json" -d '{"livro_id":1,"leitor":""}'
```

Saída:

```bash
{"message":["leitor should not be empty"],"error":"Bad Request","statusCode":400}
HTTP 400
```

## Teste 11 - Livro_id inválido

**Esperado:** 400


```bash
curl -s -w '\nHTTP %{http_code}\n' -X POST http://localhost:3000/emprestimos \
  -H "Content-Type: application/json" -d '{"livro_id":"1","leitor":"João"}'
```

Saída:

```bash
{"message":["livro_id must be an integer number"],"error":"Bad Request","statusCode":400}
HTTP 400
```

---

## Resumo

| # | Cenário | Esperado | Obtido |
|---|---|---|---|
| 1 | Cadastrar livro | 201 | 201 |
| 2 | Body inválido | 400 | 400 |
| 3 | Criar empréstimo | 201 | 201 |
| 4 | Emprestar livro indisponível | 409 | 409 |
| 5 | Livro inexistente | 404 | 404 |
| 6 | Devolver empréstimo | 200 | 200 |
| 7 | Devolver de novo | 409 | 409 |
| 8 | Devolver empréstimo inexistente | 404 | 404 |
| 9 | Id inválido | 400 | 400 |
| 10 | Leitor inválido | 400 | 400 |
| 11 | Livro_id inválido | 400 | 400 |

---

### Ordem de execução

```
Teste 1 → Teste 2 → Teste 3 → Teste 4 → Teste 5 → Teste 6 → Teste 7
```

> **Atenção:** os testes dependem da ordem

---

### Encerrando

```bash
docker compose down        # para e remove os containers
docker compose down -v     # também APAGA o volume do banco
```
