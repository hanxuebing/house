#!/bin/sh
exec certbot renew --non-interactive \
  --cert-name asi.antnest.top \
  --config-dir /www/district17-house/letsencrypt \
  --work-dir /www/district17-house/certbot-work \
  --logs-dir /www/district17-house/certbot-logs \
  --deploy-hook 'docker compose -f /www/studyii2/compose.yaml -f /www/district17-house/nginx.override.yaml exec -T nginx nginx -s reload' \
  "$@"
