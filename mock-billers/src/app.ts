import express, { type Express, type Request } from 'express';
import { MockBillersState, type MockBillersOptions } from './state';
import { createAquaCoRouter } from './routes/aquaco';
import { createControlRouter } from './routes/control';
import { createElectroCoRouter } from './routes/electroco';
import { createTopUpNetRouter } from './routes/topupnet';

export interface RequestWithRawBody extends Request {
  rawBody?: Buffer;
}

export function createMockBillersApp(options: MockBillersOptions = {}): {
  app: Express;
  state: MockBillersState;
} {
  const app = express();
  const state = new MockBillersState(options);

  app.use(
    express.json({
      verify: (req, _res, buf) => {
        (req as RequestWithRawBody).rawBody = buf;
      },
    }),
  );

  app.use(createElectroCoRouter(state));
  app.use(createAquaCoRouter(state));
  app.use(createTopUpNetRouter(state));
  app.use(createControlRouter(state));

  return { app, state };
}
