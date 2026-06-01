# Stack tecnológico — IMB Institute

> **Documento:** `docs/stack-tecnologico.md`
> **Versión:** 1.0.0
> **Fecha:** Mayo 2026
> **Autor:** Martín Alejandro Carrizo (Encargado Growth / Líder de Proyecto)
> **Estado:** Aprobado

---

## Contexto del sistema

IMB Institute requiere una plataforma de gestión interna escalable que soporte la estructura organizacional actual (~60 personas) con proyección a 300 y luego 1000 empleados. El sistema gestiona recursos humanos, asistencia, tareas, comunicación interna y analítica operacional.

---

## Decisiones arquitectónicas

### Estilo: Microservicios

Se adopta una arquitectura de microservicios con comunicación híbrida:

- **Síncrona (REST/HTTP):** para operaciones que requieren respuesta inmediata (auth, consultas de datos).
- **Asíncrona (eventos):** para operaciones de negocio desacopladas (notificaciones, analítica, onboarding triggers).

Cada servicio es dueño de su propio schema de base de datos. No se comparten tablas entre servicios.

---

## Stack por capa

### Frontend — Web

| Tecnología | Versión | Rol |
|-----------|---------|-----|
| React | 18+ | Framework UI |
| TypeScript | 5+ | Tipado estático |
| Vite | 5+ | Build tool / dev server |
| React Router | 6+ | Routing client-side |
| TanStack Query | 5+ | Server state / cache / fetching |
| Zustand | 4+ | Client state global |
| Tailwind CSS | 3+ | Estilos utilitarios |
| Axios | 1+ | HTTP client con interceptors |

**Criterio de selección:** Ecosistema maduro, excelente DX con TypeScript, optimal para dashboards con tablas complejas, filtros y analítica en tiempo real.

---

### Frontend — Mobile

| Tecnología | Versión | Rol |
|-----------|---------|-----|
| PWA (fase 1) | — | App instalable desde el browser |
| Expo / React Native | 51+ | App nativa (fase 2, si se requiere) |

**Criterio de selección:** La fase 1 cubre los casos de uso móviles (fichar asistencia, notificaciones push via Web Push API) sin duplicar codebase. Se evalúa Expo si aparecen requisitos de features nativas (biometría, BLE, etc.).

---

### Backend — Servicios

| Tecnología | Versión | Rol |
|-----------|---------|-----|
| Node.js | 20 LTS | Runtime |
| TypeScript | 5+ | Tipado estático |
| Fastify | 4+ | HTTP framework (performance > Express) |
| Prisma | 5+ | ORM type-safe + migrations |
| Zod | 3+ | Validación de schemas y DTOs |
| Passport.js | — | Estrategias de autenticación |
| jsonwebtoken | 9+ | Firma y verificación JWT |
| bcryptjs | — | Hash de contraseñas |

**Criterio de selección Fastify vs Express:** Fastify tiene 2-3x mayor throughput en benchmarks reales, schema validation nativa, y mejor soporte de TypeScript out-of-the-box. Para un sistema que va a 1000 usuarios con operaciones de asistencia frecuentes, la diferencia es relevante.

---

### Bases de datos

| Tecnología | Rol | Scope |
|-----------|-----|-------|
| PostgreSQL 16 | Base de datos principal | Schema separado por servicio |
| Redis 7 | Cache · Sesiones · Rate limiting | Compartido entre servicios |
| PgBouncer | Connection pooling (fase 3) | Cuando se superen 300 conexiones concurrentes |

**Estrategia de schemas:**

```
imb_auth         → users, refresh_tokens, password_resets
imb_employees    → employees, departments, positions, documents
imb_attendance   → records, schedules, shifts
imb_tasks        → tasks, flows, assignments
imb_notifications → notifications, templates, preferences
imb_analytics    → events, aggregations, reports
```

Cada schema es propiedad exclusiva de su servicio. Ningún servicio consulta el schema de otro directamente; la comunicación es via API o eventos.

---

### Message Broker

| Tecnología | Versión | Rol |
|-----------|---------|-----|
| RabbitMQ | 3.13+ | Broker de eventos asíncronos |
| amqplib | — | Client Node.js para AMQP |

**Eventos principales:**

| Evento | Publicado por | Consumido por |
|--------|--------------|---------------|
| `employee.created` | employee-svc | notification-svc, analytics-svc |
| `employee.onboarding_started` | employee-svc | task-svc, notification-svc |
| `attendance.marked` | attendance-svc | analytics-svc |
| `task.assigned` | task-svc | notification-svc |
| `task.completed` | task-svc | analytics-svc |
| `user.password_reset` | auth-svc | notification-svc |

**Criterio RabbitMQ vs Kafka:** RabbitMQ es suficiente para 1000 empleados con patrones de uso RRHH (no es streaming de alta frecuencia). Si en fase 3 se incorpora auditoría de eventos con retención larga o event sourcing, se evalúa migración a Kafka.

---

### Servicios de dominio

| Servicio | Puerto | Responsabilidad |
|---------|--------|----------------|
| `auth-service` | 3001 | JWT, refresh tokens, OAuth Google, roles y permisos |
| `employee-service` | 3002 | CRUD empleados, legajos, onboarding, organigrama |
| `attendance-service` | 3003 | Registro asistencia, horarios, turnos, modalidades |
| `task-service` | 3004 | Tareas, flujos de trabajo, asignaciones |
| `notification-service` | 3005 | Email, push, in-app, templates |
| `analytics-service` | 3006 | KPIs, reportes, agregaciones, métricas |
| `ai-service` | 3007 | Proxy Anthropic, asistente virtual, contexto IMB |
| `api-gateway` | 3000 | Routing, auth check, rate limiting, logging |

---

### API Gateway

| Tecnología | Rol |
|-----------|-----|
| Fastify custom (TS) | Routing, validación de JWT, rate limiting, logging centralizado |
| `@fastify/http-proxy` | Proxy transparente a servicios internos |
| `@fastify/rate-limit` | Protección contra abuso por IP y por usuario |

**Criterio custom vs Kong/Traefik:** Para el MVP, un gateway custom en Fastify da control total sin complejidad operacional adicional. Se puede migrar a Kong en fase 3 si aparecen necesidades de plugins complejos (transformaciones, monetización de API, etc.).

---

### Observabilidad

| Tecnología | Rol |
|-----------|-----|
| Pino | Logging estructurado JSON en todos los servicios |
| OpenTelemetry | Distributed tracing (correlación de requests entre servicios) |
| Prometheus + Grafana | Métricas de sistema (fase 2) |

---

### Infraestructura y DevOps

| Tecnología | Entorno | Rol |
|-----------|---------|-----|
| Docker | Dev + Staging + Prod | Containerización de cada servicio |
| Docker Compose | Dev | Orquestación local del stack completo |
| GitHub Actions | CI/CD | Tests, build, deploy automático |
| Railway / Render | Prod (fase 1) | Hosting managed, bajo costo para MVP |
| VPS (Hetzner/DigitalOcean) | Prod (fase 2+) | Control total de infra cuando escale |

**`docker-compose.yml` levanta:** todos los servicios + PostgreSQL + Redis + RabbitMQ en un solo comando para desarrollo local.

---

## Plan de escala

### Fase 1 — MVP (hasta 60 empleados)
- 1 instancia por servicio
- PostgreSQL single instance con schemas separados
- RabbitMQ básico (1 nodo)
- Redis single instance
- Deploy en Railway/Render

### Fase 2 — Crecimiento (60 → 300 empleados)
- Read replicas en PostgreSQL para analytics-svc y reports
- Redis en modo cluster o Upstash
- Horizontal scaling en `attendance-svc` y `employee-svc` (mayor carga)
- Prometheus + Grafana para observabilidad activa

### Fase 3 — Escala (300 → 1000 empleados)
- PgBouncer para connection pooling
- Evaluar Kafka si RabbitMQ satura (>10k eventos/día)
- CDN para assets estáticos del frontend
- Evaluar migración API Gateway a Kong si se necesitan plugins enterprise
- Separar PostgreSQL por servicio si algún dominio supera 50M de registros

---

## Seguridad — principios base

- **JWT:** access token de 15 minutos, refresh token de 7 días (httpOnly cookie).
- **Passwords:** bcrypt con cost factor 12.
- **Roles:** `empleado | supervisor | rrhh | admin`. Validado en API Gateway y reforzado en cada servicio.
- **HTTPS:** obligatorio en todos los entornos (Let's Encrypt).
- **Variables de entorno:** nunca en código, siempre en `.env` con `.env.example` documentado.
- **Rate limiting:** por IP en endpoints públicos, por usuario en endpoints autenticados.
- **CORS:** whitelist explícita de orígenes permitidos.
- **Secrets:** rotación de JWT secrets y DB passwords en cada deploy de producción.

---

## Estructura de repositorio

```
imb-platform/
├── apps/
│   ├── web/                    # React + TS + Vite
│   └── mobile/                 # PWA / Expo (fase 2)
├── services/
│   ├── api-gateway/            # Fastify + TS
│   ├── auth-service/           # Fastify + TS + Prisma
│   ├── employee-service/       # Fastify + TS + Prisma
│   ├── attendance-service/     # Fastify + TS + Prisma
│   ├── task-service/           # Fastify + TS + Prisma
│   ├── notification-service/   # Fastify + TS + Nodemailer
│   ├── analytics-service/      # Fastify + TS + Prisma
│   └── ai-service/             # Fastify + TS + Anthropic SDK
├── packages/
│   ├── shared-types/           # DTOs y tipos compartidos entre servicios
│   ├── shared-events/          # Definición de eventos RabbitMQ
│   └── shared-utils/           # Helpers comunes (fechas, validaciones)
├── infrastructure/
│   ├── docker-compose.yml      # Stack completo para dev
│   ├── docker-compose.prod.yml # Stack producción
│   └── nginx/                  # Configuración reverse proxy
├── docs/
│   ├── stack-tecnologico.md    # Este documento
│   ├── arquitectura.md         # Diagramas y decisiones de arquitectura
│   ├── api-contracts/          # Contratos OpenAPI por servicio
│   └── adr/                    # Architecture Decision Records
└── .github/
    └── workflows/              # CI/CD pipelines
```

---

## Architecture Decision Records (ADRs)

Los ADRs documentan el razonamiento detrás de decisiones técnicas importantes. Se guardan en `docs/adr/`.

| ADR | Decisión | Estado |
|-----|---------|--------|
| ADR-001 | Microservicios como estilo arquitectónico | Aprobado |
| ADR-002 | PostgreSQL con schemas separados por servicio | Aprobado |
| ADR-003 | RabbitMQ sobre Kafka para fase 1 y 2 | Aprobado |
| ADR-004 | Fastify sobre Express para servicios backend | Aprobado |
| ADR-005 | PWA sobre Ionic para el cliente mobile | Aprobado |
| ADR-006 | API Gateway custom sobre Kong para fase 1 | Aprobado |

---

*Documento vivo — se actualiza con cada decisión técnica validada en sesión de equipo.*
