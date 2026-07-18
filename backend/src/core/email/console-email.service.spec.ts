import { Logger } from '@nestjs/common';
import { ConsoleEmailService } from './console-email.service';

describe('ConsoleEmailService', () => {
  it('수신자, 제목, 본문을 로그로 남기고 정상적으로 완료된다', async () => {
    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const service = new ConsoleEmailService();

    await expect(service.send('customer@example.com', '제목', '본문')).resolves.toBeUndefined();
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('customer@example.com'));
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('제목'));
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('본문'));

    logSpy.mockRestore();
  });
});
