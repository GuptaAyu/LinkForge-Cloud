# LinkForge Cloud

### Scalable URL Shortening Platform with Reliable Event-Driven Analytics, Kubernetes and Automated CI/CD

![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-Frontend-61DAFB?logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-7-DC382D?logo=redis&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Containerized-2496ED?logo=docker&logoColor=white)
![Kubernetes](https://img.shields.io/badge/Kubernetes-Orchestration-326CE5?logo=kubernetes&logoColor=white)
![Jenkins](https://img.shields.io/badge/Jenkins-CI%2FCD-D24939?logo=jenkins&logoColor=white)
![Prometheus](https://img.shields.io/badge/Prometheus-Metrics-E6522C?logo=prometheus&logoColor=white)
![Grafana](https://img.shields.io/badge/Grafana-Observability-F46800?logo=grafana&logoColor=white)

---

## Overview

LinkForge Cloud is a production-style, cloud-native URL shortening
platform designed to demonstrate scalable backend engineering,
distributed event processing, container orchestration, automated
software delivery and infrastructure observability.

The platform provides URL shortening, custom aliases, expiration
management, QR-code generation, authenticated URL management and
asynchronous click analytics through a React-based dashboard.

Redis caching optimizes URL resolution, while a reliable Redis
Streams pipeline decouples analytics persistence from the redirect
request path.

The application is deployed on a local Kubernetes cluster using
Minikube, with horizontal autoscaling, persistent storage, automated
Jenkins CI/CD, Prometheus metrics and Grafana dashboards.

## Engineering Highlights

| Metric | Verified Result |
|---|---:|
| Kubernetes load-test requests | 10,000 |
| Concurrent virtual users | 100 |
| Optimized throughput | 164.51 requests/sec |
| Throughput improvement | 29.3% |
| P95 latency reduction | Approximately 33% |
| Backend autoscaling | 1 to 5 replicas |
| Analytics worker replicas | 2 |
| Backend automated tests | 72 |
| CI validation checks | 121 |
| Final deployment smoke checks | 22/22 passed |
| Prometheus scrape jobs | 9 |
| Healthy scrape targets | 10 |
| Grafana dashboards | 3 |
| Grafana monitoring panels | 37 |
| Prometheus alert rules | 16 |

These results were measured in a local development and Kubernetes
testing environment. They are not guaranteed production capacity.

---

## Application Dashboard

The LinkForge dashboard provides URL creation, link management,
click statistics, custom aliases and expiration settings.

![LinkForge Application Dashboard](docs/screenshots/linkforge-dashboard.png)

---

## Table of Contents

- [Key Features](#key-features)
- [Technology Stack](#technology-stack)
- [System Architecture](#system-architecture)
- [URL Redirection Flow](#url-redirection-flow)
- [Reliable Analytics Pipeline](#reliable-analytics-pipeline)
- [Caching and Rate Limiting](#caching-and-rate-limiting)
- [Kubernetes Deployment](#kubernetes-deployment)
- [CI/CD Pipeline](#cicd-pipeline)
- [Monitoring and Observability](#monitoring-and-observability)
- [Performance Benchmarks](#performance-benchmarks)
- [Testing and Reliability](#testing-and-reliability)
- [API Reference](#api-reference)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Security Design](#security-design)
- [Engineering Trade-offs](#engineering-trade-offs)
- [Future Improvements](#future-improvements)
- [Author](#author)

---

## Key Features

### Application

- Secure random short-code generation using CSPRNG.
- Custom aliases and configurable URL expiration.
- URL creation, retrieval, modification and deletion.
- Active, expired and disabled URL status management.
- Downloadable QR codes.
- JWT-based authentication and refresh-token rotation.
- Interactive React dashboard and click analytics.

### Backend Engineering

- Asynchronous FastAPI endpoints.
- Redis cache-aside architecture.
- PostgreSQL persistence with SQLAlchemy and asyncpg.
- Database and Redis connection pooling.
- Atomic Redis operations using Lua scripts.
- Concurrency-safe sliding-window rate limiting.
- Hot URL detection and cache TTL optimization.
- Structured logging and request ID tracking.

### Distributed Systems

- Redis Streams-based asynchronous event processing.
- Consumer groups and independent analytics workers.
- Batch database persistence.
- At-least-once processing semantics.
- Idempotent database writes for duplicate-event handling.
- Recovery of abandoned pending messages.
- Dead-letter stream for failed or invalid events.

### Infrastructure and DevOps

- Docker and Docker Compose environments.
- Kubernetes Deployments and StatefulSets.
- CPU-based Horizontal Pod Autoscaling.
- Persistent volumes for stateful services.
- Automated Jenkins CI/CD.
- Container vulnerability scanning.
- Verified image distribution.
- Deployment smoke testing and automatic rollback.
- Prometheus metrics and Grafana dashboards.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, Vite, Tailwind CSS |
| Reverse Proxy | Nginx |
| Backend | Python 3.12, FastAPI, Uvicorn |
| Validation | Pydantic |
| Database | PostgreSQL 16 |
| ORM | SQLAlchemy 2.0 |
| Async Database Driver | asyncpg |
| Database Migrations | Alembic |
| Cache | Redis 7 |
| Event Processing | Redis Streams, Consumer Groups |
| Authentication | JWT, bcrypt |
| Containerization | Docker, Docker Compose |
| Orchestration | Kubernetes, Minikube |
| Autoscaling | Kubernetes HPA, Metrics Server |
| CI/CD | Jenkins |
| Security Scanning | Trivy, pip-audit, npm audit |
| Monitoring | Prometheus |
| Visualization | Grafana |
| Infrastructure Metrics | Redis Exporter, PostgreSQL Exporter, kube-state-metrics, cAdvisor |
| Testing | Pytest, pytest-asyncio, HTTPX |
| Load Testing | k6 |
| Version Control | Git, GitHub |

---

## System Architecture

```mermaid
flowchart TB
    U["Users / Browser"] --> FE["React + Nginx Frontend"]

    subgraph APP["Kubernetes - linkforge namespace"]
        FE --> SVC["Backend Service"]
        SVC --> API["FastAPI Backend Pods"]
        HPA["Horizontal Pod Autoscaler<br/>1-5 replicas"] -. scales .-> API

        API --> CACHE["Redis<br/>Cache and Rate Limiting"]
        API --> DB["PostgreSQL<br/>Persistent Database"]
        API --> STREAM["Redis Streams<br/>analytics:stream"]

        STREAM --> CG["Consumer Group<br/>analytics-workers"]
        CG --> W1["Analytics Worker 1"]
        CG --> W2["Analytics Worker 2"]

        W1 --> DB
        W2 --> DB
        W1 --> DLQ["Dead-letter Stream"]
        W2 --> DLQ
    end

    subgraph MON["Kubernetes - monitoring namespace"]
        RE["Redis Exporter"]
        PE["PostgreSQL Exporter"]
        KSM["kube-state-metrics"]
        CAD["Kubelet / cAdvisor"]
        PROM["Prometheus"]
        GRAF["Grafana"]

        PROM -. scrapes .-> RE
        PROM -. scrapes .-> PE
        PROM -. scrapes .-> KSM
        PROM -. scrapes .-> CAD
        GRAF --> PROM
    end

    RE --> CACHE
    PE --> DB
    PROM -. scrapes .-> API
    PROM -. scrapes .-> W1
    PROM -. scrapes .-> W2
```

Redis caching and Redis Streams use the same Redis service in the
current local deployment. They are shown separately to illustrate
their different responsibilities.

### Architectural Principles

- Separate the redirect request path from analytics database writes.
- Use Redis to reduce repeated database lookups.
- Scale stateless backend replicas independently.
- Process analytics using independent worker deployments.
- Persist application and monitoring data using Kubernetes volumes.
- Observe application behavior through metrics and dashboards.

---

## URL Redirection Flow

```mermaid
flowchart TD
    A["GET /short_code"] --> B["Redis Cache Lookup"]
    B --> C{"Cache hit?"}
    C -->|Yes| F["Validate URL status and expiration"]
    C -->|No| D["Query PostgreSQL"]
    D --> E["Populate Redis Cache"]
    E --> F
    F --> G{"Valid URL?"}
    G -->|No| H["Return appropriate error"]
    G -->|Yes| I["Publish click analytics event"]
    I --> J["HTTP 302 Redirect"]
    I -. asynchronous processing .-> K["Analytics Workers"]
    K --> L["PostgreSQL"]
```

The redirect endpoint resolves the destination using Redis or
PostgreSQL, validates the URL and publishes an analytics event.

Analytics database persistence is handled separately by worker
processes, avoiding synchronous analytics database writes on
the redirect path.

---

## Reliable Analytics Pipeline

The analytics architecture was upgraded from a Redis List-based
queue to Redis Streams to improve recovery and processing reliability.

### Event Processing Architecture

```mermaid
flowchart LR
    A["Redirect API"] -->|"XADD"| B["Redis Stream"]
    B -->|"XREADGROUP"| C["Analytics Consumer Group"]
    C --> D["Batch Processing"]
    D --> E["Idempotent PostgreSQL Transaction"]
    E -->|"Commit successful"| F["XACK"]
    C -->|"Abandoned pending events"| G["XAUTOCLAIM"]
    G --> D
    D -->|"Failed / invalid events"| H["Dead-letter Stream"]
```

### Reliability Mechanisms

| Mechanism | Purpose |
|---|---|
| XADD | Publish click events to Redis Streams |
| XREADGROUP | Distribute events across consumer-group workers |
| Pending Entries List | Track delivered but unacknowledged events |
| XAUTOCLAIM | Recover abandoned pending messages |
| XACK | Acknowledge successfully handled events |
| Batch transactions | Reduce database write overhead |
| Idempotent persistence | Prevent duplicate database effects |
| Dead-letter stream | Isolate failed or invalid events |
| Redis AOF persistence | Improve event durability across restarts |

### Delivery Semantics

The system implements at-least-once event processing with
idempotent database persistence.

Events are acknowledged after successful database processing.
If a worker stops before acknowledgment, pending events can
be reclaimed by another worker.

This design does not claim exactly-once message delivery or
zero data loss under every possible infrastructure failure.

### Verified Recovery Behavior

- Multiple analytics workers operating in the same consumer group.
- Recovery of a deliberately abandoned pending event.
- Duplicate-event handling.
- Persisted analytics after worker processing.
- Zero consumer lag and zero pending messages after the final smoke test.
- No additional dead-letter entries during final verification.

---

## Caching and Rate Limiting

### Cache-Aside Strategy

Redis is used for frequently accessed URL data, QR-code data,
analytics summaries and rate-limiting state.

| Redis Key / Structure | Purpose |
|---|---|
| `url:{short_code}` | Cached URL information |
| `hot:{short_code}` | Hot URL click tracking |
| `qr:{short_code}` | Cached QR-code data |
| `analytics:summary:{code}` | Cached analytics summaries |
| `ratelimit:{id}:{endpoint}` | Sliding-window rate-limit state |
| `analytics:stream` | Reliable click-event stream |
| `analytics:dead-letter` | Failed-event stream |

Frequently accessed URLs can receive an extended cache TTL
based on the configured hot URL threshold.

### Concurrency-Safe Rate Limiting

The rate limiter uses Redis Sorted Sets and atomic Lua scripts.

For each request:

1. Remove timestamps outside the active window.
2. Count requests within the window.
3. Compare the count against the configured limit.
4. Admit the request or return HTTP 429.

Executing these operations atomically prevents race conditions
between concurrent requests.

---

## Kubernetes Deployment

The application runs on a local Minikube Kubernetes cluster.

### Application Workloads

| Workload | Resource Type | Replicas |
|---|---|---:|
| FastAPI Backend | Deployment | 1-5 |
| React/Nginx Frontend | Deployment | 1 |
| Analytics Workers | Deployment | 2 |
| PostgreSQL | StatefulSet | 1 |
| Redis | StatefulSet | 1 |
| Database Migration | Job | On demand |

### Monitoring Workloads

| Workload | Replicas |
|---|---:|
| Prometheus | 1 |
| Grafana | 1 |
| Redis Exporter | 1 |
| PostgreSQL Exporter | 1 |
| kube-state-metrics | 1 |

### Horizontal Pod Autoscaling

The backend uses CPU-based Horizontal Pod Autoscaling.

| Configuration | Value |
|---|---:|
| Minimum replicas | 1 |
| Maximum replicas | 5 |
| Target CPU utilization | 60% |

The backend was observed scaling from one replica to five
replicas during load testing and scaling down after the load
subsided.

### Persistent Storage

| Component | PVC Capacity |
|---|---:|
| PostgreSQL | 2 GiB |
| Redis | 1 GiB |
| Prometheus | 5 GiB |
| Grafana | 2 GiB |

All four original persistent volumes remained bound throughout
the final monitoring and application verification.

### Deployment Reliability

- Rolling updates for application Deployments.
- Startup, readiness and liveness probes for supported workloads.
- Separate application and monitoring namespaces.
- ClusterIP services for internal communication.
- Restricted deployment service account permissions.
- Persistent storage for stateful workloads.

---

## CI/CD Pipeline

Jenkins provides separate continuous integration and continuous
deployment pipelines.

```mermaid
flowchart TD
    A["Git Source Code"] --> B["Jenkins CI"]
    B --> C["Backend Tests"]
    C --> D["Frontend Build"]
    D --> E["Dependency Audits"]
    E --> F["Docker Image Build"]
    F --> G["Trivy Vulnerability Gates"]
    G --> H["Isolated Integration Tests"]
    H --> I["Publish Release Metadata"]
    I --> J["Trigger Jenkins CD"]
    J --> K["Verify and Distribute Images"]
    K --> L["Pre-deployment Smoke Test"]
    L --> M["Capture Deployment Snapshot"]
    M --> N["Kubernetes Rolling Update"]
    N --> O["Post-deployment Smoke Test"]
    O --> P{"Deployment healthy?"}
    P -->|Yes| Q["Successful Release"]
    P -->|No| R["Restore Previous Images"]
    R --> S["Verify Rollback"]
```

### Continuous Integration

Implemented in [`Jenkinsfile`](Jenkinsfile).

The pipeline performs:

- Git source checkout.
- Backend compilation and automated tests.
- Python dependency auditing.
- Frontend dependency auditing and production build.
- Docker image creation.
- Trivy vulnerability scanning and configured security gates.
- Isolated Docker Compose integration tests.
- Reliable analytics integration checks.
- Prometheus instrumentation integration checks.
- Release metadata generation and artifact archival.
- Automatic triggering of the CD pipeline after successful CI.

### Continuous Deployment

Implemented in [`Jenkinsfile.cd`](Jenkinsfile.cd).

The deployment pipeline:

1. Retrieves artifacts from a successful CI build.
2. Validates release metadata and image identities.
3. Distributes images to the Minikube container runtime.
4. Verifies runtime image content.
5. Runs pre-deployment smoke tests.
6. Captures the existing deployment image configuration.
7. Performs Kubernetes rolling updates.
8. Runs post-deployment smoke tests.
9. Restores previous images if deployment verification fails.

### Automatic Rollback

A deliberately failed deployment smoke test was used to verify
that the CD pipeline restores the previous application images
and checks the recovered deployment.

Image-based rollback assumes compatible database schemas.

The Jenkins pipelines were verified in the local Jenkins and
Minikube environment. The current CI source uses a local Git
bundle rather than a GitHub webhook.

---

## Monitoring and Observability

LinkForge includes application metrics, infrastructure exporters,
persistent Prometheus storage and provisioned Grafana dashboards.

### Monitoring Coverage

| Component | Coverage |
|---|---:|
| Prometheus scrape jobs | 9 |
| Healthy scrape targets at final verification | 10 |
| Application dashboard panels | 10 |
| Reliable analytics dashboard panels | 11 |
| Infrastructure dashboard panels | 16 |
| Total dashboard panels | 37 |
| Alert rules | 16 |

### 1. Application Overview

Monitors application health and HTTP request behavior.

- Request throughput.
- HTTP status codes.
- P50, P95 and P99 latency.
- HTTP 5xx error percentage.
- Active backend scrape targets.
- Frequently accessed API endpoints.

![Grafana Application Overview](docs/screenshots/grafana-application.png)

### 2. Reliable Analytics

Monitors asynchronous event processing.

- Active analytics workers.
- Published and processed events.
- Analytics event throughput.
- Publication and processing errors.
- Duplicate and recovered events.
- Dead-letter event rates.
- Batch processing metrics.

![Grafana Reliable Analytics](docs/screenshots/grafana-analytics.png)

### 3. Infrastructure Overview

Monitors Redis, PostgreSQL and Kubernetes infrastructure.

- Healthy Prometheus targets.
- Redis and PostgreSQL connectivity.
- Analytics consumer lag.
- Pending analytics messages.
- PostgreSQL cache hit ratio.
- Container CPU and memory usage.
- Redis memory consumption.
- PostgreSQL connections.
- HPA replica counts.
- Deployment availability.
- Persistent volume status.
- Container restarts and firing alerts.

![Grafana Infrastructure Overview](docs/screenshots/grafana-infrastructure.png)

The screenshots show actual metrics from the local running
deployment. They represent a monitoring snapshot rather than
the maximum load-test throughput.

### Prometheus Scrape Jobs

| Job | Purpose |
|---|---|
| prometheus | Prometheus self-monitoring |
| linkforge-backend | Backend HTTP and application metrics |
| linkforge-analytics-worker | Analytics worker metrics |
| redis-exporter | Redis and stream metrics |
| postgres-exporter | PostgreSQL metrics |
| kube-state-metrics | Kubernetes resource state |
| kube-state-metrics-telemetry | Exporter telemetry |
| kubelet | Kubernetes node metrics |
| cadvisor | Container resource usage |

### Alert Rules

Sixteen Prometheus alert rules cover:

| Category | Alerts |
|---|---|
| Availability | Scrape target, backend, worker, Redis and PostgreSQL availability |
| Application | HTTP errors, latency, analytics publication and processing errors |
| Event Processing | Consumer lag, pending messages and new dead-letter events |
| Infrastructure | Deployment replica mismatch, PVC health, HPA saturation and container restarts |

All 16 rules were loaded successfully and evaluated without
errors during final verification.

External alert notification delivery is not configured.

### Monitoring Security

- Namespace-scoped Kubernetes resource discovery.
- Restricted monitoring service accounts.
- Authenticated kubelet and cAdvisor scraping.
- TLS certificate verification for kubelet endpoints.
- Dedicated PostgreSQL monitoring role.
- Non-root monitoring containers.
- Persistent Prometheus and Grafana storage.
- Internal application metrics endpoints blocked at the public frontend proxy.

---

## Performance Benchmarks

### Kubernetes Load Test

The redirect endpoint was benchmarked using k6 in the local
Kubernetes environment.

| Parameter | Value |
|---|---:|
| Virtual users | 100 |
| Iterations | 10,000 |
| Optimized test duration | Approximately 60.8 seconds |
| Optimized throughput | 164.51 requests/sec |
| Persisted click events | 10,000 |
| Remaining pending events | 0 |
| Additional dead-letter events | 0 |

### Before and After Optimization

| Metric | Baseline | Optimized | Improvement |
|---|---:|---:|---:|
| Throughput | 127.25 req/s | 164.51 req/s | 29.3% |
| Average latency | 780.65 ms | 603.91 ms | 22.6% lower |
| P95 latency | Approx. 1.49 s | 998.17 ms | Approx. 33% lower |
| Failed requests | 13 | 0 | Reduced to zero |

### Throughput Comparison

```mermaid
xychart-beta
    title "Kubernetes Redirect Throughput"
    x-axis ["Baseline", "Optimized"]
    y-axis "Requests per second" 0 --> 180
    bar [127.25, 164.51]
```

### Optimization Techniques

- Redis cache-aside URL resolution.
- Atomic Redis hot URL tracking.
- Redis connection pooling.
- PostgreSQL connection pool tuning.
- Independent analytics workers.
- Batched database persistence.
- Asynchronous event processing.
- Kubernetes backend autoscaling.

The benchmark measures the combined effect of these changes.
It does not isolate the performance contribution of each
individual optimization.

### Earlier Docker Benchmark

An earlier Docker-based benchmark recorded approximately
276 requests per second over 2,818 requests with 100 virtual
users and a 10-second test duration.

That benchmark used a different environment and workload
configuration, so it is not directly comparable with the
later Kubernetes benchmark.

---

## Testing and Reliability

### Automated CI Validation

| Test Category | Checks |
|---|---:|
| Backend automated tests | 72 |
| Application integration smoke checks | 21 |
| Reliable analytics integration checks | 8 |
| Monitoring integration checks | 20 |
| Total CI validation checks | 121 |

### Final Deployment Verification

The final deployment smoke test passed all 22 checks.

Validated functionality includes:

- Frontend availability.
- Backend API health.
- PostgreSQL and Redis connectivity.
- Authentication and user identity.
- Short URL creation and retrieval.
- Correct HTTP redirect status and destination.
- Asynchronous click processing.
- Persisted analytics summaries.
- URL deletion.
- Logout.
- Restricted port forwarding and cleanup.

### Final Analytics Verification

| Metric | Result |
|---|---:|
| New events published | 2 |
| New events processed | 2 |
| Pending messages | 0 |
| Consumer lag | 0 |
| New dead-letter entries | 0 |

Four historical dead-letter entries remained unchanged.

### Additional Reliability Validation

- Worker pending-event recovery.
- Idempotent event persistence.
- Horizontal autoscaling.
- Automatic deployment rollback.
- Persistent Grafana data across pod replacement.
- Prometheus configuration hot reload.
- Kubernetes server-side manifest validation.
- Restricted RBAC permission verification.

---

## API Reference

### Authentication

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/v1/auth/register` | Register user |
| POST | `/api/v1/auth/login` | Authenticate user |
| POST | `/api/v1/auth/refresh` | Rotate refresh token |
| POST | `/api/v1/auth/logout` | Revoke refresh token |
| GET | `/api/v1/auth/me` | Retrieve user profile |

### URL Management

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/v1/urls` | Create short URL |
| GET | `/api/v1/urls` | List user URLs |
| GET | `/api/v1/urls/{id}` | Retrieve URL |
| PATCH | `/api/v1/urls/{id}` | Update URL |
| DELETE | `/api/v1/urls/{id}` | Delete URL |

### Analytics and QR Codes

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/v1/analytics/{short_code}/summary` | Retrieve analytics |
| GET | `/api/v1/qr/{short_code}` | Download QR code |

### Redirect and Health

| Method | Endpoint | Description |
|---|---|---|
| GET | `/{short_code}` | Redirect to original URL |
| GET | `/api/v1/health` | API and dependency health |
| GET | `/api/v1/health/live` | Backend liveness |

### Internal Metrics

| Component | Endpoint |
|---|---|
| Backend | `/internal/metrics` on port 8000 |
| Analytics Worker | `/metrics` on port 9100 |

Internal metrics are intended for Prometheus scraping.

---

## Project Structure

```text
LinkForge-Cloud/
|
|-- app/
|   |-- api/
|   |-- analytics/
|   |-- cache/
|   |-- core/
|   |-- db/
|   |-- dependencies/
|   |-- middleware/
|   |-- models/
|   |-- repositories/
|   |-- schemas/
|   |-- services/
|   |-- tasks/
|   `-- utils/
|
|-- frontend/
|   `-- src/
|       |-- components/
|       |-- context/
|       |-- pages/
|       `-- services/
|
|-- alembic/
|-- tests/
|-- integration_tests/
|-- load-tests/
|-- scripts/
|-- jenkins/
|
|-- k8s/
|   `-- monitoring/
|       |-- prometheus.yaml
|       |-- prometheus-config.yaml
|       |-- prometheus-rbac.yaml
|       |-- grafana.yaml
|       |-- grafana-dashboards.yaml
|       |-- redis-exporter.yaml
|       |-- postgres-exporter.yaml
|       |-- kube-state-metrics.yaml
|       `-- kube-state-metrics-rbac.yaml
|
|-- monitoring/
|   `-- grafana/
|       `-- Dockerfile
|
|-- docs/
|   `-- screenshots/
|       |-- linkforge-dashboard.png
|       |-- grafana-application.png
|       |-- grafana-analytics.png
|       `-- grafana-infrastructure.png
|
|-- Dockerfile
|-- docker-compose.yml
|-- docker-compose.ci.yml
|-- Jenkinsfile
|-- Jenkinsfile.cd
|-- requirements.txt
|-- requirements-dev.txt
|-- .env.example
|-- loadtest.js
`-- README.md
```

---

## Getting Started

### Prerequisites

- Git
- Docker Desktop and Docker Compose
- Python 3.12+
- Node.js
- kubectl and Minikube for Kubernetes
- Jenkins for CI/CD
- k6 for optional load testing

### Clone the Repository

```bash
git clone -b feature/reliable-analytics https://github.com/GuptaAyu/LinkForge-Cloud.git
cd LinkForge-Cloud
```

Repository access is required.

### Docker Compose

Create a local environment file.

For PowerShell:

```powershell
Copy-Item .env.example .env
```

Configure the required environment variables with appropriate
local credentials and signing secrets before starting services.

```bash
docker compose config --services
docker compose up -d --build
docker compose ps
```

Inspect the configured service ports using `docker compose ps`.

The Compose environment and Kubernetes environment are separate
deployment configurations.

### Environment Variables

Refer to [`.env.example`](.env.example) for the environment
configuration supported by the application.

| Variable | Purpose |
|---|---|
| DATABASE_URL | PostgreSQL connection string |
| DATABASE_POOL_SIZE | Database connection pool size |
| DATABASE_MAX_OVERFLOW | Additional database connections |
| REDIS_URL | Redis connection string |
| REDIS_POOL_SIZE | Redis connection pool size |
| SECRET_KEY | JWT signing secret |
| ACCESS_TOKEN_EXPIRE_MINUTES | Access token expiration |
| REFRESH_TOKEN_EXPIRE_DAYS | Refresh token expiration |
| BASE_URL | Base URL for shortened links |
| SHORT_CODE_LENGTH | Generated short-code length |
| RATE_LIMIT_REQUESTS | Request rate limit |
| RATE_LIMIT_WINDOW | Rate-limit window |
| ANALYTICS_BATCH_SIZE | Analytics batch size |
| ANALYTICS_FLUSH_INTERVAL | Analytics flush interval |
| HOT_URL_CLICK_THRESHOLD | Hot URL threshold |
| DEBUG | Development/debug behavior |

Do not commit real environment files or credentials.

### Kubernetes Environment

The Kubernetes manifests are available in [`k8s/`](k8s/).

The verified deployment uses a Minikube profile named
`linkforge`, with locally distributed container images.

A fresh cluster requires:

1. Application and monitoring namespaces.
2. Locally available application and monitoring images.
3. Application secrets and database configuration.
4. PostgreSQL and Redis stateful services.
5. Database migrations.
6. Backend, frontend and analytics worker deployments.
7. Metrics Server and backend HPA.
8. Monitoring service accounts and exporter configuration.
9. Dedicated PostgreSQL monitoring credentials.
10. A trusted CA matching the target kubelet serving certificate.

The monitoring manifests include environment-specific image
references and kubelet configuration. These must be adapted
for a different cluster.

Do not apply example secret manifests over existing credentials.

### Access an Existing Kubernetes Deployment

Check application workloads:

```powershell
kubectl --context linkforge -n linkforge get pods
kubectl --context linkforge -n linkforge get svc
kubectl --context linkforge -n linkforge get hpa
```

Check monitoring workloads:

```powershell
kubectl --context linkforge -n monitoring get pods
kubectl --context linkforge -n monitoring get svc
```

Open the application:

```powershell
kubectl --context linkforge -n linkforge port-forward svc/linkforge-frontend 8081:80 --address 127.0.0.1
```

Application URL: http://localhost:8081

Open Prometheus in a separate terminal:

```powershell
kubectl --context linkforge -n monitoring port-forward svc/prometheus 19090:9090 --address 127.0.0.1
```

Prometheus URL: http://localhost:19090

Open Grafana in a separate terminal:

```powershell
kubectl --context linkforge -n monitoring port-forward svc/grafana 13000:3000 --address 127.0.0.1
```

Grafana URL: http://localhost:13000

### Grafana Dashboard Links

After starting the Grafana port forward:

- [Application Overview](http://localhost:13000/d/linkforge-application)
- [Reliable Analytics](http://localhost:13000/d/linkforge-analytics)
- [Infrastructure Overview](http://localhost:13000/d/linkforge-infrastructure)

### Running Tests

Create an isolated Python development environment and install
the project dependencies.

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pip install -r requirements-dev.txt
```

Configure the isolated test environment before running tests.

```bash
pytest -q
```

The Jenkins CI pipeline uses a separate testing environment
and an isolated Docker Compose integration stack.

Do not point destructive integration tests at the live
application database.

### Load Testing

The repository includes k6 load-testing scripts in
[`load-tests/`](load-tests/) and [`loadtest.js`](loadtest.js).

Inspect the target URL and workload configuration before
running a benchmark against your own test deployment.

---

## Security Design

The application and infrastructure incorporate:

- bcrypt password hashing.
- JWT access and refresh tokens.
- Refresh-token rotation.
- SHA-256 hashed refresh-token storage.
- URL scheme and host validation.
- URL validation intended to mitigate SSRF risks.
- Redis-backed atomic rate limiting.
- Cryptographically secure short-code generation.
- Request ID tracking.
- Restricted Kubernetes RBAC.
- Dedicated monitoring credentials.
- Non-root monitoring containers.
- Container vulnerability scanning.
- Authenticated kubelet metrics collection.
- TLS verification for kubelet scraping.

These mechanisms reduce security risks but do not constitute
a comprehensive production security certification.

---

## Engineering Trade-offs

### Redis Streams Instead of Redis Lists

Redis Streams provides consumer groups, pending-event tracking,
acknowledgments and abandoned-event recovery, at the cost of
additional consumer lifecycle and retry management.

### Asynchronous Analytics

Moving analytics persistence away from the redirect path
reduces synchronous database work. Analytics results are
eventually consistent rather than immediately transactional
with the redirect response.

### Independent Worker Deployment

Analytics workers can be managed independently of the API.
The current deployment uses two fixed worker replicas, while
the backend uses CPU-based autoscaling.

### Local Kubernetes Environment

Minikube provides a practical environment for validating
Kubernetes deployment, scaling, observability and CI/CD.

The current single-node deployment does not provide
multi-node high availability.

### Image-Based Rollback

Restoring previously deployed images provides a recovery
mechanism for failed application deployments, assuming
database schema compatibility.

---

## Future Improvements

- Multi-node or managed Kubernetes deployment.
- Managed PostgreSQL and Redis with high availability.
- External alert notification delivery.
- GitHub webhook-based CI triggering.
- Container registry-based image distribution.
- Distributed tracing using OpenTelemetry.
- Analytics worker autoscaling based on queue lag.
- Automated backup and disaster recovery.
- Infrastructure provisioning using Terraform.
- HTTPS ingress and external secret management.

---

## Acknowledgements

The project builds upon an existing FastAPI URL shortener
implementation:

[devloopcode/fastapi-url-shortener](https://github.com/devloopcode/fastapi-url-shortener)

LinkForge Cloud extends the foundation with a React dashboard,
reliable Redis Streams analytics, Kubernetes orchestration,
performance optimization, automated Jenkins CI/CD and
infrastructure observability.

---

## Author

**Ayush Kumar**

M.Tech - Information Technology
ABV-Indian Institute of Information Technology and Management, Gwalior

Interests: Backend Engineering, Distributed Systems,
Cloud-Native Applications, DevOps and Scalable System Design.

- GitHub: [GuptaAyu](https://github.com/GuptaAyu)
- LinkedIn: [Ayush Kumar Gupta](https://www.linkedin.com/in/ayush-kumar-gupta08/)

---

**LinkForge Cloud - From URL Shortening to Cloud-Native System Engineering.**
