import * as tracing from './tracing';
import { AppModule } from './app.module';

describe('AppModule telemetry shutdown', () => {
  it('flushes OpenTelemetry via shutdownTracing on Nest application shutdown', async () => {
    const spy = jest
      .spyOn(tracing, 'shutdownTracing')
      .mockResolvedValue(undefined);
    try {
      const mod = new AppModule();
      await mod.onApplicationShutdown();
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });
});
