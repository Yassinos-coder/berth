# TODO

## Security

- [ ] Key panel rate limits and auto-ban on the real client IP: nginx sets X-Real-IP (overwriting any client value), nestjs-shield `ipHeader` reads it in `apps/berth-server/src/app.module.ts`, and the server port is reachable only through the nginx proxy (`apps/berth-ui/nginx.conf.template`). Today all browser traffic shares the UI container's IP, so one abusive client (e.g. spamming `POST /api/auth/register`) can throttle or ban everyone.
