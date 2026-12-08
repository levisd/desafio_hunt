
# Seat Reservation — Backend Challenge

[![Backend CI](https://github.com/levisd/desafio_hunt/actions/workflows/ci.yml/badge.svg)](https://github.com/levisd/desafio_hunt/actions/workflows/ci.yml)

Sistema distribuído de reserva de assentos para eventos, com controle de concorrência, idempotência persistida, processamento assíncrono de pagamentos e observabilidade.

## 1. Tecnologias

- Node.js 24
- TypeScript
- NestJS
- MongoDB 8 com Replica Set
- Mongoose
- RabbitMQ
- Nginx
- Docker e Docker Compose
- Prometheus
- Grafana
- OpenTelemetry
- Grafana Tempo
- Jest
- k6
- GitHub Actions

## 2. Executando o projeto

### Pré-requisitos

- Git
- Docker
- Docker Compose v2

Não é necessário instalar Node.js localmente para executar a aplicação via Docker.

### Clonar o repositório

```bash
git clone https://github.com/levisd/desafio_hunt.git
cd desafio_hunt
```

### Subir a infraestrutura

```bash
docker compose up -d --build --scale api=3 --scale worker=2
```

Verificar os serviços:

```bash
docker compose ps
```

Aguardar as APIs, o MongoDB e o RabbitMQ ficarem saudáveis.

### Endereços

| Serviço | Endereço |
|---|---|
| API / Nginx | http://localhost:8080 |
| Grafana | http://localhost:3000 |
| Prometheus | http://localhost:9090 |
| RabbitMQ Management | http://localhost:15672 |
| MongoDB | localhost:27017 |

### Credenciais locais

Grafana:

- Usuário: admin
- Senha: admin
- Visualização anônima habilitada

RabbitMQ:

- Usuário: app
- Senha: localdev

Essas credenciais são destinadas exclusivamente ao ambiente local de desenvolvimento.

## 3. Arquitetura

```mermaid
flowchart TD
    Client[Cliente / k6] --> Nginx[Nginx]

    Nginx --> API1[API 1]
    Nginx --> API2[API 2]
    Nginx --> API3[API 3]

    API1 --> Mongo[(MongoDB Replica Set)]
    API2 --> Mongo
    API3 --> Mongo

    API1 --> Rabbit[RabbitMQ]
    API2 --> Rabbit
    API3 --> Rabbit

    Rabbit --> Worker1[Worker 1]
    Rabbit --> Worker2[Worker 2]

    Worker1 --> Mongo
    Worker2 --> Mongo

    API1 -. Metricas .-> Prometheus
    API2 -. Metricas .-> Prometheus
    API3 -. Metricas .-> Prometheus
    Worker1 -. Metricas .-> Prometheus
    Worker2 -. Metricas .-> Prometheus

    API1 -. Traces .-> Tempo
    API2 -. Traces .-> Tempo
    API3 -. Traces .-> Tempo
    Worker1 -. Traces .-> Tempo
    Worker2 -. Traces .-> Tempo

    Prometheus --> Grafana
    Tempo --> Grafana
```

As APIs são stateless e podem ser escaladas horizontalmente.

O Nginx distribui as requisições entre as réplicas.

O MongoDB mantém o estado persistido do sistema.

O RabbitMQ desacopla a criação das reservas do processamento de pagamentos.

Os Workers são processos independentes da API.

## 4. Regras de negócio

### Double Booking

A reserva de assentos utiliza transações MongoDB e atualizações condicionais.

Somente assentos disponíveis podem ser reservados.

Uma reserva com múltiplos assentos é realizada de maneira atômica: todos os assentos são reservados ou nenhum deles.

### Idempotência

A chave Idempotency-Key é persistida no MongoDB com índice único.

O conteúdo da requisição é representado por um hash SHA-256.

Requisições repetidas com a mesma chave e conteúdo retornam a mesma reserva.

A reutilização da chave com conteúdo diferente retorna HTTP 422.

A solução funciona entre diferentes réplicas da API.

### Optimistic Locking

Os eventos possuem um campo version.

As consultas retornam o cabeçalho ETag.

As atualizações exigem o cabeçalho If-Match.

A atualização é condicionada à versão persistida e incrementa a versão atomicamente.

- Versão desatualizada: HTTP 412.
- Ausência de If-Match: HTTP 428.

### Estados da reserva

```mermaid
stateDiagram-v2
    [*] --> PENDING
    PENDING --> CONFIRMED: Pagamento aprovado
    PENDING --> CANCELLED: Pagamento recusado
```

### Estados dos assentos

```mermaid
stateDiagram-v2
    [*] --> AVAILABLE
    AVAILABLE --> HELD: Reserva criada
    HELD --> SOLD: Pagamento aprovado
    HELD --> AVAILABLE: Pagamento recusado
```

A atualização da reserva e dos respectivos assentos ocorre dentro de uma transação MongoDB.

## 5. Processamento assíncrono

O pagamento é simulado por Workers independentes.

A reserva é criada inicialmente com status PENDING.

O Worker processa a mensagem e determina o resultado do pagamento.

Em caso de aprovação, a reserva passa para CONFIRMED e os assentos para SOLD.

Em caso de recusa, a reserva passa para CANCELLED e os assentos voltam para AVAILABLE.

### Transactional Outbox

A criação da reserva e do registro de outbox ocorre na mesma transação MongoDB.

Um publicador consulta os registros pendentes e publica mensagens persistentes no RabbitMQ.

O registro é marcado como publicado após a confirmação do broker.

A utilização de locks temporários permite a recuperação de registros caso uma réplica seja interrompida.

### Confiabilidade das mensagens

- Fila durável.
- Mensagens persistentes.
- Publisher confirms.
- ACK manual após processamento.
- Reentrega em caso de falha.
- Processamento idempotente no Worker.

A entrega de mensagens segue o modelo at-least-once.

O processamento utiliza atualização condicional do estado da reserva para impedir a aplicação duplicada dos efeitos de negócio.

## 6. Configuração

O arquivo .env.example contém um exemplo das configurações locais.

| Variável | Valor padrão |
|---|---|
| PORT | 3001 |
| RABBITMQ_QUEUE | reservation.created |
| PAYMENT_MIN_LATENCY_MS | 200 |
| PAYMENT_MAX_LATENCY_MS | 1500 |
| PAYMENT_DECLINE_RATE | 0.2 |

A configuração padrão simula uma taxa de recusa de pagamentos de 20%.

O Docker Compose configura as conexões internas com MongoDB, RabbitMQ e Tempo.

## 7. Endpoints

| Método | Endpoint | Finalidade |
|---|---|---|
| POST | /events | Criar evento |
| GET | /events/:id | Consultar evento |
| PATCH | /events/:id | Atualizar evento |
| GET | /events/:id/seats | Consultar assentos |
| POST | /events/:id/reservations | Criar reserva |
| GET | /reservations/:id | Consultar reserva |
| GET | /health/live | Liveness |
| GET | /health/ready | Readiness |
| GET | /metrics | Métricas Prometheus |

A especificação original da API está disponível em [openapi.yaml](openapi.yaml).

### Exemplo de criação de evento

```json
{
  "name": "Evento de demonstração",
  "startsAt": "2027-03-10T20:00:00Z",
  "rows": 3,
  "seatsPerRow": 10
}
```

### Exemplo de reserva

Cabeçalho:

```text
Idempotency-Key: exemplo-reserva-001
```

Corpo:

```json
{
  "seatIds": ["A1", "A2"]
}
```

## 8. Observabilidade

### Métricas

O Prometheus coleta métricas das réplicas da API e dos Workers.

O Grafana possui dashboard provisionado automaticamente.

O dashboard apresenta indicadores como:

- Taxa de requisições.
- Latência P95.
- Respostas HTTP 4xx e 5xx.
- Reservas criadas.
- Reservas confirmadas.
- Reservas canceladas.
- Conflitos de negócio.
- Tempo de processamento das reservas.
- Disponibilidade das instâncias.
- Consumo de memória.

### Logs

A aplicação utiliza logs estruturados em JSON.

Os logs HTTP incluem identificadores de trace, método, rota, status e duração.

Os Workers registram identificadores das reservas processadas e resultados dos pagamentos.

Consultar os logs:

```bash
docker compose logs -f api
```

```bash
docker compose logs -f worker
```

### Tracing

O OpenTelemetry realiza a instrumentação da aplicação.

Os traces são exportados para o Grafana Tempo.

O Grafana possui datasource do Tempo provisionado.

As respostas HTTP incluem X-Trace-Id quando existe um contexto de trace ativo.

### Health checks

- Liveness verifica se a aplicação está em execução.
- Readiness verifica a conectividade com MongoDB e RabbitMQ.

## 9. Testes automatizados

Para executar os testes localmente, instalar Node.js 24 e as dependências:

```bash
npm ci
```

### Testes unitários

```bash
npm test -- --runInBand
```

Resultado local: 7 suítes, 11 testes aprovados.

### Testes de integração

Com a infraestrutura Docker em execução:

```bash
npm run test:e2e
```

Resultado local: 6 testes aprovados.

Os testes verificam:

- Health checks.
- Criação de eventos e assentos.
- Optimistic Locking concorrente.
- Idempotência.
- Atomicidade de reservas inválidas.
- Processamento de pagamentos e consistência dos assentos.

## 10. Testes oficiais k6

Os scripts originais foram preservados sem alterações.

Com o k6 instalado:

```bash
k6 run k6/double-booking.js
k6 run k6/idempotency.js
k6 run k6/lost-update.js
k6 run k6/chaos.js
k6 run k6/load.js
```

Por padrão, os scripts utilizam http://localhost:8080.

### Executar via Docker no Windows PowerShell

```powershell
docker run --rm -e BASE_URL=http://host.docker.internal:8080 -v "$($PWD.Path)/k6:/scripts:ro" grafana/k6:latest run /scripts/double-booking.js
```

Substituir o nome do script para executar os demais cenários.

### Resultados locais

Testes realizados em 08/12/2026 com três APIs e dois Workers.

| Cenário | Resultado |
|---|---|
| Double Booking | 0 violações |
| Idempotency | 0 violações |
| Lost Update | 0 violações |
| Chaos | 0 violações na execução k6 |
| Load | Concluído com limitações de desempenho |

### Double Booking

- 100 usuários virtuais.
- 2.000 iterações concluídas.
- 2.528 requisições HTTP.
- Zero violações.
- Zero erros 5xx.

### Idempotency

- 30 usuários virtuais.
- 355 requisições HTTP.
- Zero violações sequenciais.
- Zero violações paralelas.

### Lost Update

- 250 tentativas de atualização.
- 5 atualizações aceitas.
- 245 conflitos corretamente bloqueados.
- Zero violações.

### Chaos

- 151 iterações concluídas.
- Zero falhas na criação de reservas.
- Zero violações.
- Latência P95 de 73,94 ms.

### Load Test

| Indicador | Resultado |
|---|---|
| Requisições HTTP | 11.330 |
| Reservas criadas | 1.420 |
| Conflitos de reserva | 289 |
| Taxa de falhas HTTP | 0,21% |
| Latência P50 | 98,3 ms |
| Latência P95 | 4,21 s |
| Latência P99 | 5,50 s |
| Iterações descartadas | 827 |
| Duração | 2m55s |

Foram observadas falhas de conexão e saturação do gerador de carga durante o pico de 150 iterações por segundo.

Os containers permaneceram em execução e as três APIs estavam saudáveis após o teste.

Os resultados representam o ambiente local utilizado, não uma garantia de capacidade em produção.

## 11. Operação e resiliência

### Escalar os serviços

```bash
docker compose up -d --scale api=3 --scale worker=2
```

### Interromper abruptamente um Worker

```bash
docker kill desafio_hunt-worker-1
```

### Restaurar o Worker

```bash
docker start desafio_hunt-worker-1
```

### Monitorar recursos

```bash
docker stats
```

### Encerrar a infraestrutura

```bash
docker compose down
```

Os volumes persistentes são preservados.

Para remover também os dados locais:

```bash
docker compose down -v
```

ATENÇÃO: esse último comando remove os volumes e seus dados.

## 12. Integração contínua

O GitHub Actions está configurado para executar:

1. Instalação das dependências.
2. Validação TypeScript.
3. Testes unitários.
4. Compilação da aplicação.
5. Validação do Docker Compose.
6. Build da imagem Docker.
7. Inicialização da infraestrutura distribuída.
8. Testes de integração.
9. Limpeza do ambiente temporário.

O resultado das execuções pode ser consultado na aba Actions do repositório.

## 13. Decisões técnicas e trade-offs

### MongoDB

O Replica Set permite transações envolvendo reservas, assentos e registros de outbox.

A utilização de transações simplifica a garantia de atomicidade, mas possui custo adicional sob concorrência elevada.

### RabbitMQ

Foi escolhido por oferecer filas duráveis, confirmação de publicação, ACK manual, reentrega e integração com múltiplos consumidores.

Para este cenário, oferece uma solução direta para processamento assíncrono de tarefas.

### Nginx

Foi escolhido como balanceador de carga por sua simplicidade e baixo consumo de recursos.

### Transactional Outbox

Reduz o risco de uma reserva persistida não gerar uma mensagem de processamento.

O custo é a necessidade de consultas periódicas, armazenamento adicional e tratamento de possíveis mensagens duplicadas.

### Optimistic Locking

Evita bloqueios prolongados durante atualizações concorrentes de eventos.

O cliente precisa consultar a versão atual quando recebe HTTP 412.

## 14. Limitações e melhorias futuras

- Ambiente local sem autenticação de clientes.
- MongoDB e RabbitMQ sem alta disponibilidade entre múltiplos servidores.
- Pagamento simulado, sem integração financeira real.
- Limpeza periódica de registros antigos de outbox e idempotência.
- Política de dead-letter queue e tratamento de mensagens com falhas persistentes.
- Rotação e centralização dos logs.
- Propagação completa do contexto de tracing entre API, outbox e Worker.
- Ajuste de sampling de traces para cargas elevadas.
- Investigação dos gargalos identificados no teste de carga.
- Ampliação da cobertura dos testes automatizados.
- Gerenciamento seguro de segredos em produção.

A solução prioriza consistência das regras de negócio, recuperação de falhas, simplicidade operacional e execução reproduzível do desafio.

## 15. Uso de inteligência artificial

Foi utilizado o ChatGPT, da OpenAI, como ferramenta de apoio durante o desenvolvimento.

O auxílio incluiu:

- Planejamento da arquitetura.
- Sugestões e geração de código.
- Configuração da infraestrutura Docker.
- Implementação de mecanismos de concorrência e mensageria.
- Configuração de observabilidade.
- Criação de testes automatizados.
- Diagnóstico de erros.
- Revisão e documentação do projeto.

A implementação foi construída de forma incremental, com execução local dos comandos, testes e validação dos resultados.

Os scripts oficiais k6 foram preservados.

O uso de IA não substitui a necessidade de compreender, explicar, operar e modificar a solução durante a avaliação técnica.

## 16. Enunciado original

O enunciado original do desafio está preservado em [CHALLENGE.md](CHALLENGE.md).

## Autor

Levi

GitHub: https://github.com/levisd
