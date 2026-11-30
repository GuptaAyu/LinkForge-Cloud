LinkForge is a production-style URL shortening platform built with **FastAPI, React, Redis, PostgreSQL, and Docker**.
It provides fast URL redirection with Redis caching, asynchronous click analytics, concurrency-safe rate limiting, JWT authentication, custom aliases, URL expiration, QR-code generation, and a web-based dashboard.
The redirect path is optimized to keep analytics processing and other non-critical operations away from the main request path.
---
## 🚀 Features
- 🔗 **URL Shortening**: Automatically generated short codes using CSPRNG.
- ✏️ **Custom Aliases**: Support for user-defined custom short links.
- ⏳ **URL Expiration**: Optional configurable expiration date and time.
- 🟢 **Dynamic Status Tracking**: Real-time status evaluation (🟢 Active / 🔴 Expired / ⚪ Disabled).
- 🚀 **Redis Cache-Aside Strategy**: Sub-millisecond URL resolution and cache warming.
- 📊 **Asynchronous Analytics Pipeline**: Event queueing via Redis lists to decouple analytics writes from redirects.
- ⚡ **Concurrency-Safe Rate Limiting**: Redis-backed sliding-window algorithm using Sorted Sets and Lua scripts.
- 🔐 **JWT Authentication**: Secure access and refresh token management.
- 🔄 **Refresh Token Rotation**: Automatic token rotation with SHA-256 hashed storage.
- 📱 **QR Code Generation**: On-the-fly QR code generation and direct PNG browser download.
- 🛡️ **SSRF Protection**: Strict host, IP, and scheme validation for submitted URLs.
- 📈 **SaaS Analytics Dashboard**: Real-time visualization of click metrics, geo-locations, devices, and referrers.
- 🐳 **Containerized Infrastructure**: Fully orchestrated with Docker and Docker Compose.
- 🧪 **Automated Testing**: Comprehensive unit and integration test suite using Pytest.
- ⚙️ **k6 Load Testing**: Benchmarked under high concurrency workloads.

🏗️ Architecture

                         ┌──────────────────────┐
                         │     React Frontend   │
                         │    Vite + Tailwind   │
                         └──────────┬───────────┘
                                    │ HTTP
                                    ▼
                         ┌──────────────────────┐
                         │      FastAPI API     │
                         │    Async / Uvicorn   │
                         └──────────┬───────────┘
                                    │
                 ┌──────────────────┼──────────────────┐
                 │                  │                  │
                 ▼                  ▼                  ▼
          ┌─────────────┐   ┌──────────────┐   ┌──────────────┐
          │    Redis    │   │  PostgreSQL  │   │ Background   │
          │             │   │              │   │ Analytics    │
          │ URL Cache   │   │ Short URLs   │   │ Worker       │
          │ Rate Limit  │   │ Click Events │   │              │
          │ Analytics   │   │ Users        │   │ Redis → DB   │
          │ QR Cache    │   │ Tokens       │   │              │
          └─────────────┘   └──────────────┘   └──────────────┘


⚡ Redirect Flow

GET /{short_code}
        │
        ▼
   Redis GET
        │
   ┌────┴────┐
   │         │
  HIT       MISS
   │         │
   │         ▼
   │    PostgreSQL
   │         │
   │         ▼
   │    Cache result
   │
   ▼
Validate active/expiration
        │
        ▼
    HTTP 302
        │
        ├── Click tracking
        ├── Analytics event
        └── Cache operations
             (background)

📊 Analytics Pipeline

User Click
    │
    ▼
Redirect API
    │
    ▼
Redis Analytics Queue
    │
    ▼
Background Analytics Worker
    │
    ▼
Batch Processing
    │
    ▼
PostgreSQL

🚦 Rate Limiting
LinkForge implements a Redis-based **sliding-window rate limiter** using Sorted Sets.
For each incoming request, the rate limiter performs the following steps:
1. Remove expired timestamps outside the current window duration.
2. Count remaining requests inside the active window.
3. If the count is below the configured limit → admit the request.
4. Otherwise → reject with `HTTP 429 Too Many Requests`.
The entire operation uses a **Redis Lua script (`evalsha`)** to guarantee atomic behavior under high concurrency.

# Default Rate Limits
| Request Type | Limit | Window |
|---|---|---|
| **Authenticated Users** | 100 requests | 60 seconds |
| **Anonymous Users** | 20 requests | 60 seconds |
| **Registration** | 10 attempts | 1 hour |
| **Login** | 20 attempts | 5 minutes |
---
## 💾 Caching Strategy
LinkForge utilizes a **Redis cache-aside pattern** for high-frequency data access.
| Key Pattern | Purpose | TTL |
|---|---|---|
| `url:{short_code}` | Cached URL payload | 1 hour |
| `hot:{short_code}` | Hot URL click counter | 1 hour |
| `qr:{short_code}` | Cached QR-code data | 24 hours |
| `analytics:summary:{code}` | Analytics summary response | 5 minutes |
| `ratelimit:{id}:{endpoint}` | Rate-limit state (Sorted Set) | Window duration |
| `analytics:queue` | Click event queue (Redis List) | Persistent (drained every 5s) |
### Hot URL Detection
When a URL crosses the configured click threshold (`HOT_URL_CLICK_THRESHOLD`), its Redis TTL is automatically doubled to keep frequently accessed links cached longer and prevent cache evictions.

⏳ URL Expiration & Status
LinkForge supports optional URL expiration. Users can create URLs with:
- **No expiration** (`expires_at: null`)
- **A custom expiration date and time** (`expires_at: "future ISO datetime"`)
The backend dynamically calculates and returns the current status:
| Condition | Status |
|---|---|
| **Enabled + not expired** | 🟢 **Active** |
| **Expiration time has passed** | 🔴 **Expired** |
| **Manually disabled** | ⚪ **Disabled** |
| **Disabled + expired** | ⚪ **Disabled** *(Disabled priority)* |
> **Note:** The backend remains the authoritative source of truth. Expired and disabled URLs are strictly refused during redirection.

🔐 Authentication
LinkForge utilizes JWT-based authentication with access tokens and rotated refresh tokens.
Supported endpoints:
- `POST /api/v1/auth/register` – Register a new user
- `POST /api/v1/auth/login` – Authenticate and receive token pair
- `POST /api/v1/auth/refresh` – Rotate refresh token and issue new access token
- `POST /api/v1/auth/logout` – Revoke refresh token
- `GET /api/v1/auth/me` – Retrieve current user profile
Refresh tokens are stored as **SHA-256 hashes** in the database to protect user sessions.
---
## 📱 QR Code Generation
Each shortened URL can be converted into a downloadable PNG QR code:
- `GET /api/v1/qr/{short_code}`
The endpoint returns raw binary PNG data with appropriate attachment headers for direct browser downloading.

🧪 Load Testing
The redirection endpoint was load-tested using **k6** under the following parameters:
- **Virtual Users (VUs):** 100
- **Duration:** 10 seconds
### Local Benchmark Results
```text
Total Requests:     2818
Throughput:         ~276 requests/sec
Success Rate:       100%
Average Latency:    ~356 ms
Median Latency:     ~318 ms
P90 Latency:        ~416 ms
P95 Latency:        ~600 ms
Maximum Latency:    ~2.24 sec
```
*Note: This benchmark was performed locally using Docker and 100 concurrent virtual users. Performance may vary depending on hardware, network conditions, database, Redis configuration, and deployment infrastructure.*

Running the Load Test
Ensure the application API is running, then execute:
```bash
k6 run loadtest.js
```
The load test verifies that the redirect endpoint consistently returns `HTTP 302 Found`.
---
## 🛠️ Tech Stack
| Component | Technology |

| **Frontend** | React, Vite, Tailwind CSS |
| **Backend** | Python, FastAPI |
| **Runtime** | Uvicorn |
| **Database** | PostgreSQL 16 |
| **ORM** | SQLAlchemy 2.0 |
| **Async Driver** | asyncpg |
| **Cache** | Redis 7 |
| **Authentication** | JWT |
| **Validation** | Pydantic v2 |
| **Migrations** | Alembic |
| **QR Codes** | qrcode, Pillow |
| **Testing** | Pytest, pytest-asyncio, httpx |
| **Load Testing** | k6 |
| **Containerization** | Docker, Docker Compose |


📁 Project Structure
LinkForge/
│
├── app/
│   ├── api/
│   │   └── v1/
│   │       ├── endpoints/
│   │       │   ├── analytics.py
│   │       │   ├── auth.py
│   │       │   ├── health.py
│   │       │   ├── qr.py
│   │       │   └── urls.py
│   │       └── router.py
│   │
│   ├── analytics/
│   │   ├── events.py
│   │   └── processor.py
│   │
│   ├── cache/
│   │   ├── analytics_cache.py
│   │   ├── client.py
│   │   ├── rate_limiter.py
│   │   └── url_cache.py
│   │
│   ├── core/
│   │   ├── config.py
│   │   ├── exceptions.py
│   │   ├── logging.py
│   │   └── security.py
│   │
│   ├── db/
│   │   ├── base.py
│   │   └── session.py
│   │
│   ├── dependencies/
│   ├── middleware/
│   ├── models/
│   ├── repositories/
│   ├── schemas/
│   ├── services/
│   ├── tasks/
│   └── utils/
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── context/
│   │   ├── pages/
│   │   └── services/
│   ├── package.json
│   └── vite.config.js
│
├── alembic/
├── tests/
├── loadtest.js
├── Dockerfile
├── docker-compose.yml
├── requirements.txt
├── .env.example
└── README.md

🚀 Getting Started
### Prerequisites
Make sure you have the following installed:
- Python 3.12+
- Node.js
- Docker Desktop
- Docker Compose
- k6 (optional, for load testing)

🔌 API Reference
### Authentication
| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/v1/auth/register` | Register a new user |
| POST | `/api/v1/auth/login` | Login and receive tokens |
| POST | `/api/v1/auth/refresh` | Refresh access token |
| POST | `/api/v1/auth/logout` | Revoke refresh token |
| GET | `/api/v1/auth/me` | Get current user |
### URLs
| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/v1/urls` | Create a shortened URL |
| GET | `/api/v1/urls` | List user's URLs |
| GET | `/api/v1/urls/{id}` | Get URL details |
| PATCH | `/api/v1/urls/{id}` | Update URL |
| DELETE | `/api/v1/urls/{id}` | Delete URL |

# Analytics
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/v1/analytics/{short_code}/summary` | Get URL analytics |
### QR Codes
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/v1/qr/{short_code}` | Download QR code |
### Redirect
| Method | Endpoint | Description |
|---|---|---|
| GET | `/{short_code}` | Redirect to original URL |
### Health
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/v1/health` | Check API, database and Redis health |

⚙️ Environment Variables
The following environment variables are used by LinkForge.
| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL async connection string |
| `DATABASE_POOL_SIZE` | Database connection pool size |
| `DATABASE_MAX_OVERFLOW` | Maximum additional database connections |
| `REDIS_URL` | Redis connection string |
| `REDIS_POOL_SIZE` | Redis connection pool size |
| `SECRET_KEY` | JWT signing secret |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Access token expiration |
| `REFRESH_TOKEN_EXPIRE_DAYS` | Refresh token expiration |
| `BASE_URL` | Base URL used for generated short links |
| `SHORT_CODE_LENGTH` | Length of generated short codes |
| `RATE_LIMIT_REQUESTS` | Rate limit request count |
| `RATE_LIMIT_WINDOW` | Rate limit window in seconds |
| `ANALYTICS_BATCH_SIZE` | Number of analytics events per batch |
| `ANALYTICS_FLUSH_INTERVAL` | Analytics flush interval |
| `HOT_URL_CLICK_THRESHOLD` | Click threshold for hot URL detection |
| `DEBUG` | Enables development/debug behavior |

🔒 Security
LinkForge includes several security mechanisms:
- Password hashing with bcrypt
- JWT authentication
- Refresh token rotation
- Hashed refresh tokens in the database
- SSRF protection for submitted URLs
- URL scheme validation
- Host validation
- Redis-based rate limiting
- Secure short-code generation
- Request ID tracking

📈 Performance Design
LinkForge separates the redirect critical path from non-critical processing.
```text
Critical Path
Request ──► Redis Lookup ──► URL Validation ──► HTTP 302 Redirect
Background Processing
Click ──► Redis Queue ──► Analytics Worker ──► Batch Processing ──► PostgreSQL
```
This architecture minimizes unnecessary database work during URL redirection while allowing analytics to be processed asynchronously.

 🐳 Docker Services
The Docker Compose environment contains the main application infrastructure:
```text
┌─────────────────────────────┐
│          Docker             │
│                             │
│  ┌─────────┐                │
│  │ FastAPI │                │
│  │   API   │                │
│  └────┬────┘                │
│       │                     │
│  ┌────┴────┐   ┌─────────┐  │
│  │ Redis   │   │Postgres │  │
│  └─────────┘   └─────────┘  │
│                             │
└─────────────────────────────┘

📊 Monitoring and Logging
The backend includes structured request logging and request ID tracking.
Each request can be traced using the:
`X-Request-ID` header.

🎯 Project Highlights
LinkForge demonstrates practical backend and distributed-system concepts including:
- Asynchronous API development
- Redis caching
- Cache-aside architecture
- Database connection pooling
- Background event processing
- Batch database writes
- Sliding-window rate limiting
- Atomic Redis operations
- Lua scripting
- JWT authentication
- Refresh-token rotation
- URL expiration management
- SSRF protection
- Dockerized infrastructure
- Concurrent load testing
- React frontend integration

📌 Load Testing Disclaimer
The reported performance numbers are from a local k6 benchmark using 100 virtual users.
The benchmark result:
- ~276 requests/sec
- 100% successful responses
- ~600 ms p95 latency
represents the tested local environment and should not be interpreted as a guaranteed production throughput.

👨‍💻 Author
**Ayush Kumar**
- **GitHub:** [https://github.com/GuptaAyu](https://github.com/GuptaAyu)
- **LinkedIn:** [https://www.linkedin.com/in/ayush-kumar-gupta08/](https://www.linkedin.com/in/ayush-kumar-gupta08/)