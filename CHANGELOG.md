# Changelog

## Next

- Producción en `openf1-free`: GP y sesiones vigentes, histórico tras finalizar y replay sólo explícito.
- Selección temporal de sesión, tolerancia a endpoints históricos parciales y estados health `schedule`/`historical`.
- Catálogo v2 con agenda completa y retry corto ante fallos de sincronización.
- Catálogo 2026 completo: 22 pilotos, 11 equipos y 25 registros de GP.
- Mapas de circuito oficiales con manifest aprobado y fallback fail-closed; asociaciones incorrectas de Madring/Sepang quedan ocultas.
- Replay real del Hungarian Grand Prix 2026; eliminados sectores y layouts inventados.
- Sync OpenF1 diario con respaldo versionado y APIs de temporada.

## 1.0.0 - 2026-08-10

- Primera release productiva.
- Replay determinístico aislado por navegador.
- Adaptador histórico/live OpenF1 con OAuth, pacing y retry.
- Métricas, batallas, estrategia, Explain y Race Control.
- REST BFF, SSE, polling fallback y estados de salud.
- PWA instalable y offline.
- Suite unitaria, integración, E2E y smokes productivos.
- Deploy standalone atómico con systemd y Cloudflare Tunnel.
