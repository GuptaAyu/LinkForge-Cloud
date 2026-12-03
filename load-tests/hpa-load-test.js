import http from "k6/http";
import { check, sleep } from "k6";
import { Counter, Rate } from "k6/metrics";

const BASE_URL = __ENV.BASE_URL || "http://api:8000";

const successfulRequests = new Counter(
    "successful_requests"
);

const failedRequests = new Counter(
    "failed_requests"
);

const rateLimitedRequests = new Counter(
    "rate_limited_requests"
);

const applicationErrorRate = new Rate(
    "application_error_rate"
);

export const options = {
    stages: [
        { duration: "30s", target: 20 },
        { duration: "60s", target: 50 },
        { duration: "60s", target: 100 },
        { duration: "60s", target: 200 },
        { duration: "120s", target: 200 },
        { duration: "60s", target: 50 },
        { duration: "30s", target: 0 },
    ],

    thresholds: {
        http_req_failed: ["rate<0.01"],
        http_req_duration: ["p(95)<1000"],
        checks: ["rate>0.99"],
        application_error_rate: ["rate<0.01"],
        rate_limited_requests: ["count==0"],
    },

    discardResponseBodies: true,

    noConnectionReuse: true,

    summaryTrendStats: [
        "avg",
        "min",
        "med",
        "max",
        "p(90)",
        "p(95)",
        "p(99)",
    ],
};

export function setup() {
    const response = http.get(
        `${BASE_URL}/api/v1/health/live`
    );

    if (response.status !== 200) {
        throw new Error(
            `Backend unavailable: HTTP ${response.status}`
        );
    }

    console.log(`Testing backend: ${BASE_URL}`);
}

export default function () {
    const response = http.get(
        `${BASE_URL}/api/v1/health/live`,
        {
            timeout: "5s",
            tags: {
                endpoint: "backend-liveness",
            },
        }
    );

    const passed = check(response, {
        "HTTP status is 200": (r) => r.status === 200,
    });

    applicationErrorRate.add(!passed);

    if (passed) {
        successfulRequests.add(1);
    } else {
        failedRequests.add(1);
    }

    rateLimitedRequests.add(
        response.status === 429 ? 1 : 0
    );

    sleep(0.01);
}