<div align="center">

# 📡 PulseWave Engine API

**Production-grade, self-hosted uptime, latency and incident monitoring backend.**

[**Live API**](https://pulsewave-engine-api.onrender.com) · [**Swagger Docs**](https://pulsewave-engine-api.onrender.com/api/docs)

![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-12_(ESM)-E0234E?style=for-the-badge&logo=nestjs&logoColor=white)
![Bun](https://img.shields.io/badge/Bun-runtime-000000?style=for-the-badge&logo=bun&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-24-5FA04E?style=for-the-badge&logo=nodedotjs&logoColor=white)

![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![TypeORM](https://img.shields.io/badge/TypeORM-ORM-FE0803?style=flat-square&logo=typeorm&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-ioredis-FF4438?style=flat-square&logo=redis&logoColor=white)
![BullMQ](https://img.shields.io/badge/BullMQ-6-CB3837?style=flat-square)
![Passport](https://img.shields.io/badge/Passport-JWT-34E27A?style=flat-square&logo=passport&logoColor=black)
![bcrypt](https://img.shields.io/badge/bcrypt-hashing-4A4A4A?style=flat-square)
![Swagger](https://img.shields.io/badge/Swagger-OpenAPI-85EA2D?style=flat-square&logo=swagger&logoColor=black)
![Helmet](https://img.shields.io/badge/Helmet-security-4A4A4A?style=flat-square)
![Nodemailer](https://img.shields.io/badge/Nodemailer-SMTP-22B573?style=flat-square)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white)

![Render](https://img.shields.io/badge/Render-API_%26_Worker-000000?style=flat-square&logo=render&logoColor=white)
![Neon](https://img.shields.io/badge/Neon-Serverless_Postgres-00E599?style=flat-square)
![Upstash](https://img.shields.io/badge/Upstash-Serverless_Redis-00E9A3?style=flat-square&logo=upstash&logoColor=black)

![Stars](https://img.shields.io/github/stars/Infer-dot/pulsewave-engine-api?style=flat-square)
![Forks](https://img.shields.io/github/forks/Infer-dot/pulsewave-engine-api?style=flat-square)
![Issues](https://img.shields.io/github/issues/Infer-dot/pulsewave-engine-api?style=flat-square)
![Pull Requests](https://img.shields.io/github/issues-pr/Infer-dot/pulsewave-engine-api?style=flat-square)
![Last Commit](https://img.shields.io/github/last-commit/Infer-dot/pulsewave-engine-api?style=flat-square)

</div>

---

PulseWave Engine API is built with NestJS (ESM), TypeScript, PostgreSQL (TypeORM), Redis and BullMQ. It runs recurring health checks, tracks incidents through a transactional state machine and dispatches alerts asynchronously.

## ✨ Key Features

### Monitoring
- **Multi-strategy health checks:** `HTTP`, `API` and `PING`, implemented with the Strategy Pattern and an O(1) `Map` resolver.
- **Autonomous scheduling:** recurring checks run on BullMQ (`check-queue`), with a standalone `worker.ts` entrypoint.
- **Self-healing bootstrap:** Redis schedules are synced from PostgreSQL on startup.

### Incidents and Alerting
- **ACID incident state machine:** `HEALTHY → SUSPECTED_DOWN → CONFIRMED_DOWN → RESOLVED`, using `SELECT ... FOR UPDATE` pessimistic row locking.
- **Noise control:** 3-strike false-alarm filtering and alert fatigue throttling.
- **Decoupled dispatch:** a second queue (`notification-queue`) with per-channel error isolation.
- **Pluggable channels:**
  - `WEBHOOK` for Discord, Slack or generic JSON, with a 5s `AbortController` timeout and socket cleanup.
  - `EMAIL` via Nodemailer, with a local `[MOCK EMAIL]` fallback when `SMTP_HOST` is unset.

### Security and Reliability
- **Authentication and authorization:** JWT auth, bcrypt password hashing and strict owner-scoped access.
- **Input and HTTP hardening:** global `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`), conditional DTO validation and Helmet.
- **SSRF protection:** `assertSafeUrl` guards monitor URLs and webhook destinations.
- **Duplicate prevention:** handling of PostgreSQL `23505` unique-constraint violations.
- **Network tuning:** Node Happy Eyeballs timeout set to `2000ms`.
- **Clear diagnostics:** `fetch()` errors are unwrapped to expose `ETIMEDOUT`, `ENETUNREACH` and `ENOTFOUND`.

## 🏗️ Architecture

```mermaid
flowchart TD
    Client["Client / Swagger UI"] --> API["NestJS API<br/>JWT · Monitors · Incidents"]
    API --> DB[("PostgreSQL")]
    API --> CQ["check-queue<br/>BullMQ / Redis"]
    CQ --> CP["CheckProcessor"]
    CP --> IS["IncidentService<br/>ACID transaction"]
    IS <--> DB
    IS --> NQ["notification-queue<br/>BullMQ / Redis"]
    NQ --> NP["NotificationProcessor"]
    NP --> WH["Webhook strategy"]
    NP --> EM["Email strategy"]
```

## 🔌 API Endpoints

Full request and response schemas are available in the [Swagger docs](https://pulsewave-engine-api.onrender.com/api/docs).

| Group | Method | Endpoint | Description |
|---|---|---|---|
| Health | `GET` | `/` | Health check |
| Docs | `GET` | `/api/docs` | Swagger UI |
| Auth | `POST` | `/auth/register` | Register an account |
| Auth | `POST` | `/auth/login` | Log in |
| Users | `POST` | `/users` | Create a user |
| Users | `GET` | `/users` | List users |
| Users | `GET` | `/users/me` | Get the current user |
| Users | `GET` | `/users/:id` | Get a user |
| Users | `PATCH` | `/users/:id` | Update a user |
| Users | `DELETE` | `/users/:id` | Delete a user |
| Monitors | `POST` | `/monitors` | Create a monitor |
| Monitors | `GET` | `/monitors` | List monitors |
| Monitors | `GET` | `/monitors/:id` | Get a monitor |
| Monitors | `PATCH` | `/monitors/:id` | Update a monitor |
| Monitors | `DELETE` | `/monitors/:id` | Delete a monitor |
| Checks | `POST` | `/monitors/:id/check` | Run a check |
| Checks | `GET` | `/monitors/:id/checks` | List check results |
| Incidents | `GET` | `/monitors/:id/incidents` | List incidents |
| Notifications | `POST` | `/monitors/:id/notifications` | Add a channel |
| Notifications | `GET` | `/monitors/:id/notifications` | List channels |
| Notifications | `DELETE` | `/monitors/:id/notifications/:channelId` | Remove a channel |

## 🚀 Local Quickstart

### Prerequisites
- [Bun](https://bun.sh)
- [Docker and Docker Compose](https://docs.docker.com/compose/)

### Setup

```bash
# 1. Clone the repository
git clone https://github.com/Infer-dot/pulsewave-engine-api.git
cd pulsewave-engine-api

# 2. Install dependencies
bun install

# 3. Configure the environment (local defaults match docker-compose.yml)
cp .env.example .env

# 4. Start uptime-postgres (5432) and uptime-redis (6379)
docker compose up -d

# 5. Start the development server
bun run start:dev
```

Swagger is then available at `http://localhost:3000/api/docs`.

### Other Scripts

| Command | Purpose |
|---|---|
| `bun run build` | Build for production |
| `bun run start:prod` | Run the production build |
| `bun run lint` | Lint the codebase |

## ⚙️ Environment Variables

### Core and Development

| Variable | Description |
|---|---|
| `PORT` | API server port |
| `NODE_ENV` | Runtime environment |
| `DB_HOST` | PostgreSQL host |
| `DB_PORT` | PostgreSQL port |
| `DB_USERNAME` | PostgreSQL username |
| `DB_PASSWORD` | PostgreSQL password |
| `DB_NAME` | PostgreSQL database name |
| `JWT_SECRET` | Secret used to sign JWTs |
| `JWT_EXPIRES_IN` | JWT lifetime |
| `REDIS_HOST` | Redis host |
| `REDIS_PORT` | Redis port |
| `REDIS_PASSWORD` | Redis password |

### Production

| Variable | Description |
|---|---|
| `DATABASE_URL` | Neon PostgreSQL connection string |
| `REDIS_URL` | Upstash TCP connection string (`rediss://`) |
| `CORS_ORIGIN` | Allowed CORS origin |

### SMTP (Optional)

| Variable | Description |
|---|---|
| `SMTP_HOST` | SMTP server host. If unset, emails are mocked |
| `SMTP_PORT` | SMTP server port |
| `SMTP_SECURE` | Whether to use a secure connection |
| `SMTP_USER` | SMTP username |
| `SMTP_PASS` | SMTP password |
| `SMTP_FROM` | Sender address |

## 🗺️ Roadmap

- [x] Phases 0–6
- [ ] Phase 7: Real-time updates (WebSockets / SSE) *(next)*
- [ ] Phase 8: Public status pages and multi-tenancy
- [ ] Pre-deployment hardening: Vitest tests

## 🤝 Contributing

1. Fork [`Infer-dot/pulsewave-engine-api`](https://github.com/Infer-dot/pulsewave-engine-api).
2. Create a feature branch: `git checkout -b feature/your-feature`
3. Commit and push your changes.
4. Open a pull request into `main`.

## 📄 License

A license file is pending. The project is currently marked `UNLICENSED` in `package.json`.
