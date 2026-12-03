import http from "k6/http";
import { check } from "k6";
import { Counter } from "k6/metrics";
import exec from "k6/execution";

const BASE_URL = __ENV.BASE_URL || "http://api:8000";
const RUN_ID = __ENV.RUN_ID;
const TOTAL_REQUESTS = 10000;
const URL_COUNT = 10;

const successfulRedirects = new Counter(
    "successful_redirects"
);

const failedRedirects = new Counter(
    "failed_redirects"
);

const rateLimitedRequests = new Counter(
    "rate_limited_requests"
);

http.setResponseCallback(
    http.expectedStatuses(302)
);

export const options = {
    scenarios: {
        redirect_load: {
            executor: "shared-iterations",
            vus: 100,
            iterations: TOTAL_REQUESTS,
            maxDuration: "10m",
        },
    },

    thresholds: {
        http_req_failed: ["rate==0"],
        http_req_duration: ["p(95)<1000"],
        checks: ["rate==1"],
        successful_redirects: ["count==10000"],
        failed_redirects: ["count==0"],
        rate_limited_requests: ["count==0"],
    },

    noConnectionReuse: true,
    discardResponseBodies: true,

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
    if (!RUN_ID || !/^[a-f0-9]{12}$/.test(RUN_ID)) {
        throw new Error("Invalid or missing RUN_ID");
    }

    console.log(`Run ID: ${RUN_ID}`);
    console.log(`Target: ${BASE_URL}`);
    console.log(`Total requests: ${TOTAL_REQUESTS}`);
}

export default function () {
    const index =
        exec.scenario.iterationInTest % URL_COUNT;

    const code = `lt-${RUN_ID}-${index}`;

    const expectedLocation =
        `https://example.com/load-test/${RUN_ID}/${index}`;

    const response = http.get(
        `${BASE_URL}/${code}`,
        {
            redirects: 0,
            timeout: "10s",

            headers: {
                "User-Agent": "LinkForge-k6-Redirect-Test",
            },

            tags: {
                endpoint: "short-url-redirect",
                name: "GET /{short_code}",
            },
        }
    );

    const passed = check(response, {
        "HTTP status is 302":
            (r) => r.status === 302,

        "Correct redirect destination":
            (r) =>
                r.headers["Location"] === expectedLocation,
    });

    successfulRedirects.add(passed ? 1 : 0);

    failedRedirects.add(passed ? 0 : 1);

    rateLimitedRequests.add(
        response.status === 429 ? 1 : 0
    );
}