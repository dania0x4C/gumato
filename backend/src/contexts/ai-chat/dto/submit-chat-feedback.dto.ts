import { IsIn } from 'class-validator';

export class SubmitChatFeedbackDto {
  @IsIn(['up', 'down'])
  feedback: 'up' | 'down';
}
