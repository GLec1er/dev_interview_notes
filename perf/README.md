# Нагрузочные сценарии (k6) и baseline

```bash
# k6 в Docker (адрес хоста из контейнера — host.docker.internal)
docker run --rm -v "$PWD/perf/k6:/k6" -e BASE_URL=http://host.docker.internal:8888/api/v1 grafana/k6 run /k6/anonymous.js
docker run --rm -v "$PWD/perf/k6:/k6" -e BASE_URL=http://host.docker.internal:8888/api/v1 \
  -e K6_EMAIL=perf@example.com -e K6_PASSWORD='Passw0rd!x' grafana/k6 run /k6/learner.js
```

Сценарии читают заголовок `Server-Timing` и пишут метрику `sql_queries` по эндпоинтам.
Результаты и методика замера: [docs/perf-baseline.md](../docs/perf-baseline.md).
