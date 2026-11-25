import { ApiProperty } from '@nestjs/swagger';
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsString,
  IsUrl,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { NotificationType } from '../entities/notification-channel.entity.js';

export class CreateNotificationChannelDto {
  @ApiProperty({ enum: NotificationType, example: NotificationType.WEBHOOK })
  @IsEnum(NotificationType)
  @IsNotEmpty()
  type: NotificationType;

  @ApiProperty({
    example: 'https://discord.com/api/webhooks/123456789/abcdef',
    maxLength: 1024,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1024)
  @ValidateIf((o) => o.type === NotificationType.WEBHOOK)
  @IsUrl(
    { require_tld: false, require_protocol: true },
    {
      message: 'Webhook destination must be a valid URL',
    },
  )
  @ValidateIf((o) => o.type === NotificationType.EMAIL)
  @IsEmail({}, { message: 'Email destination must be a valid email address' })
  destination: string;
}
