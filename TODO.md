# TODO

## Security

- [ ] Reserve the panel's names on the shared `berth` network. Service names and internal domains become network aliases (`service_network_aliases` in `apps/berth-agent/src/docker.rs`), so a service called `server`, `postgres`, `redis`, `berth-ui` or `berth-caddy` also answers to the panel's own lookups. Reproduced for `server`: about half of the panel's API requests reached the other container. Fix by moving panel-internal traffic to a private network and/or rejecting reserved names in the panel and agent, including existing services.
