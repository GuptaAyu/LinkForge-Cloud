import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

const status302 = new Counter('status_302');
const status404 = new Counter('status_404');
const status429 = new Counter('status_429');
const status500 = new Counter('status_500');
const statusOther = new Counter('status_other');

export const options = {
    vus: 100,
    duration: '10s',
};

export default function () {
    const response = http.get('http://localhost:8000/resumeFolder', {
        redirects: 0,
    });

    if (response.status === 302) {
        status302.add(1);
    } else if (response.status === 404) {
        status404.add(1);
    } else if (response.status === 429) {
        status429.add(1);
    } else if (response.status === 500) {
        status500.add(1);
    } else {
        statusOther.add(1);
    }

    check(response, {
        'status is 302': (r) => r.status === 302,
    });
}