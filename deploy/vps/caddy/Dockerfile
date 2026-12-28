# Caddy with the rate-limit plugin (github.com/mholt/caddy-ratelimit) for the BATI VPS.
# Built by docker-compose.bati.yml. The limits themselves live in ratelimit/*.caddy, copied
# into the image: the main Caddyfile imports them from /etc/bati-caddy/, so a plain Caddy
# (without the plugin) still loads the Caddyfile, just without rate limits.
ARG CADDY_VERSION=2
FROM caddy:${CADDY_VERSION}-builder AS builder
RUN xcaddy build --with github.com/mholt/caddy-ratelimit

FROM caddy:${CADDY_VERSION}
COPY --from=builder /usr/bin/caddy /usr/bin/caddy
COPY ratelimit/ /etc/bati-caddy/
RUN caddy list-modules | grep -q '^http.handlers.rate_limit$'
