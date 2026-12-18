import { createMockBillersApp } from './app';

const port = Number(process.env.PORT ?? 4000);
const aquaCoDefaultDelayMs = Number(process.env.AQUACO_DEFAULT_DELAY_MS ?? 2000);
const callbackDelayMs = Number(process.env.TOPUPNET_CALLBACK_DELAY_MS ?? 100);

const { app } = createMockBillersApp({
  aquaCoDefaultDelayMs,
  callbackDelayMs,
  electroCoV2Secret: process.env.ELECTROCO_V2_SECRET,
});

const server = app.listen(port, () => {
  console.log(`Mock billers server listening on port ${port}`);
});

function shutdown(): void {
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
