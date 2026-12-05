# Throwaway databases in Apple containers. source db.sh; db_up; db_down
PG1=postgres://postgres:e17@127.0.0.1:55471/postgres
PG2=postgres://postgres:e17@127.0.0.1:55472/postgres
NEO=http://127.0.0.1:55474
db_down() { for n in pg1 pg2 neo; do container rm -f "aixf-e17b-$n" >/dev/null 2>&1 || true; done; }
db_up() {
  db_down
  container run -d --name aixf-e17b-pg1 -e POSTGRES_PASSWORD=e17 -p 127.0.0.1:55471:5432 docker.io/library/postgres:17-alpine >/dev/null
  container run -d --name aixf-e17b-pg2 -e POSTGRES_PASSWORD=e17 -p 127.0.0.1:55472:5432 docker.io/library/postgres:17-alpine >/dev/null
  container run -d --name aixf-e17b-neo -m 2g -e NEO4J_AUTH=none -p 127.0.0.1:55474:7474 docker.io/library/neo4j:5-community >/dev/null
  for n in pg1 pg2; do for _ in $(seq 60); do container exec "aixf-e17b-$n" psql -h 127.0.0.1 -U postgres -c 'select 1' >/dev/null 2>&1 && break; perl -e 'select(undef,undef,undef,0.5)'; done; done
  for _ in $(seq 180); do curl -fs "$NEO" >/dev/null && break; perl -e 'select(undef,undef,undef,0.5)'; done
}
