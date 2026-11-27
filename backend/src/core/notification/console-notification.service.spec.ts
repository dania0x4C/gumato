import { Logger } from '@nestjs/common';
import { ConsoleNotificationService } from './console-notification.service';

describe('ConsoleNotificationService', () => {
  it('연락처는 가리고 메시지를 로그로 남기며 정상적으로 완료된다', async () => {
    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const service = new ConsoleNotificationService();

    await expect(service.send('010-1234-5678', '테스트 메시지')).resolves.toBeUndefined();
    expect(logSpy).toHaveBeenCalledWith(expect.not.stringContaining('010-1234-5678'));
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('테스트 메시지'));

    logSpy.mockRestore();
  });
});
