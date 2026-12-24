import { REQUIRES_KEY } from '../identity/access.decorators';
import {
  WorkflowRunCallbackController,
  WorkflowsController,
} from './workflows.controller';

const RUN = '7b1c1f0e-0000-4000-8000-000000000001';

describe('WorkflowsController', () => {
  it.each([
    ['list', 'workflow.view'],
    ['get', 'workflow.view'],
    ['runs', 'workflow.view'],
    ['run', 'workflow.view'],
    ['create', 'workflow.manage'],
    ['update', 'workflow.manage'],
    ['remove', 'workflow.manage'],
    ['takeOver', 'workflow.manage'],
    ['start', 'workflow.manage'],
    ['cancel', 'workflow.manage'],
  ] as const)('%s needs %s', (method, capability) => {
    const handler = Object.getOwnPropertyDescriptor(
      WorkflowsController.prototype,
      method,
    )!.value as object;
    expect(Reflect.getMetadata(REQUIRES_KEY, handler)).toBe(capability);
  });
});

describe('WorkflowRunCallbackController', () => {
  const run = { id: RUN };
  const setup = (known: boolean) => {
    const runs = {
      authenticate: jest.fn(() =>
        known ? Promise.resolve(run) : Promise.reject(new Error('no token')),
      ),
      read: jest.fn().mockResolvedValue({ id: 'q-1' }),
      readState: jest.fn().mockResolvedValue({ status: 'SUCCESS' }),
      readResult: jest.fn().mockResolvedValue(Buffer.from('arrow')),
      outputTarget: jest.fn().mockResolvedValue({ url: 'https://s3' }),
      stage: jest.fn().mockResolvedValue(undefined),
      finish: jest.fn().mockResolvedValue(undefined),
    };
    return {
      runs,
      controller: new WorkflowRunCallbackController(runs as never),
    };
  };
  const reply = () => {
    const sent = { header: jest.fn(), send: jest.fn() };
    sent.header.mockReturnValue(sent);
    return sent;
  };
  const calls = (controller: WorkflowRunCallbackController) => [
    () => controller.read(RUN, 't', { input: 'orders' }),
    () => controller.readState(RUN, 'q-1', 't'),
    () => controller.readResult(RUN, 'q-1', 't', reply() as never),
    () => controller.outputTarget(RUN, 'totals', 't', { bytes: 9 }),
    () => controller.stage(RUN, 'totals', 't', { bytes: 9 }),
    () => controller.result(RUN, 't', { status: 'success' }),
  ];

  it('does nothing at all without the token of the run', async () => {
    const { runs, controller } = setup(false);
    for (const call of calls(controller)) {
      await expect(call()).rejects.toThrow('no token');
    }
    const { authenticate, ...others } = runs;
    expect(authenticate).toHaveBeenCalledTimes(6);
    for (const other of Object.values(others)) {
      expect(other).not.toHaveBeenCalled();
    }
  });

  it('works on the run the token is for', async () => {
    const { runs, controller } = setup(true);
    for (const call of calls(controller)) await call();
    expect(runs.authenticate).toHaveBeenCalledWith(RUN, 't');
    expect(runs.read).toHaveBeenCalledWith(run, { input: 'orders' });
    expect(runs.outputTarget).toHaveBeenCalledWith(run, 'totals', { bytes: 9 });
    expect(runs.stage).toHaveBeenCalledWith(run, 'totals', { bytes: 9 });
    expect(runs.finish).toHaveBeenCalledWith(RUN, { status: 'success' });
  });
});
