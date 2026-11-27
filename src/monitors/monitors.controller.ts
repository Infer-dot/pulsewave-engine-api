import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { MonitorsService } from './monitors.service.js';
import { CreateMonitorDto } from './dto/create-monitor.dto.js';
import { UpdateMonitorDto } from './dto/update-monitor.dto.js';
import { CreateNotificationChannelDto } from './dto/create-notification-channel.dto.js';
import { IncidentService } from './incident.service.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';

@ApiTags('monitors')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('monitors')
export class MonitorsController {
  constructor(
    private readonly monitorsService: MonitorsService,
    private readonly incidentService: IncidentService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Create a new monitor scoped to the authenticated user' })
  @ApiResponse({ status: 201, description: 'Monitor created successfully' })
  create(
    @CurrentUser('userId') userId: string,
    @Body() createMonitorDto: CreateMonitorDto,
  ) {
    return this.monitorsService.create(userId, createMonitorDto);
  }

  @Get()
  @ApiOperation({ summary: 'Retrieve all monitors belonging to the authenticated user' })
  @ApiResponse({ status: 200, description: 'List of user monitors' })
  findAll(@CurrentUser('userId') userId: string) {
    return this.monitorsService.findAll(userId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get details of a specific monitor' })
  @ApiResponse({ status: 200, description: 'Monitor details' })
  @ApiResponse({ status: 404, description: 'Monitor not found or unauthorized' })
  findOne(
    @Param('id') id: string,
    @CurrentUser('userId') userId: string,
  ) {
    return this.monitorsService.findOne(id, userId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update monitor configuration' })
  @ApiResponse({ status: 200, description: 'Monitor updated successfully' })
  @ApiResponse({ status: 404, description: 'Monitor not found or unauthorized' })
  update(
    @Param('id') id: string,
    @CurrentUser('userId') userId: string,
    @Body() updateMonitorDto: UpdateMonitorDto,
  ) {
    return this.monitorsService.update(id, userId, updateMonitorDto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a monitor and all its associated check logs' })
  @ApiResponse({ status: 200, description: 'Monitor deleted successfully' })
  @ApiResponse({ status: 404, description: 'Monitor not found or unauthorized' })
  remove(
    @Param('id') id: string,
    @CurrentUser('userId') userId: string,
  ) {
    return this.monitorsService.remove(id, userId);
  }

  // 🚀 Step 4.5: On-demand check trigger endpoint
  @Post(':id/check')
  @ApiOperation({ summary: 'Trigger an immediate on-demand health check for a monitor' })
  @ApiResponse({ status: 201, description: 'Health check executed and time-series result stored' })
  @ApiResponse({ status: 404, description: 'Monitor not found or unauthorized' })
  runCheck(
    @Param('id') id: string,
    @CurrentUser('userId') userId: string,
  ) {
    return this.monitorsService.runCheck(id, userId);
  }

  // 🚀 Step 4.5: Historical check latency & uptime logs
  @Get(':id/checks')
  @ApiOperation({ summary: 'Get recent health check history and latency logs for a monitor' })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Number of recent checks to return (default: 50)',
  })
  @ApiResponse({ status: 200, description: 'List of recent checks ordered by checkedAt DESC' })
  @ApiResponse({ status: 404, description: 'Monitor not found or unauthorized' })
  getChecks(
    @Param('id') id: string,
    @CurrentUser('userId') userId: string,
    @Query('limit') limit?: number,
  ) {
    return this.monitorsService.getMonitorChecks(id, userId, limit ? +limit : 50);
  }

  // 🚀 Step 6.5: Create notification channel for a monitor
  @Post(':id/notifications')
  @ApiOperation({
    summary: 'Configure an alert notification channel (Webhook/Email) for a monitor',
  })
  @ApiResponse({ status: 201, description: 'Notification channel created successfully' })
  @ApiResponse({
    status: 400,
    description: 'Invalid destination format or private/loopback address rejected (SSRF protection)',
  })
  @ApiResponse({ status: 404, description: 'Monitor not found or unauthorized' })
  @ApiResponse({ status: 409, description: 'Duplicate notification channel already configured' })
  createNotificationChannel(
    @Param('id') id: string,
    @CurrentUser('userId') userId: string,
    @Body() dto: CreateNotificationChannelDto,
  ) {
    return this.monitorsService.createNotificationChannel(id, userId, dto);
  }

  // 🚀 Step 6.5: List notification channels for a monitor
  @Get(':id/notifications')
  @ApiOperation({ summary: 'List all configured notification channels for a monitor' })
  @ApiResponse({ status: 200, description: 'List of notification channels' })
  @ApiResponse({ status: 404, description: 'Monitor not found or unauthorized' })
  getNotificationChannels(
    @Param('id') id: string,
    @CurrentUser('userId') userId: string,
  ) {
    return this.monitorsService.getNotificationChannels(id, userId);
  }

  // 🚀 Step 6.5: Delete a notification channel
  @Delete(':id/notifications/:channelId')
  @ApiOperation({ summary: 'Delete a notification channel from a monitor' })
  @ApiResponse({ status: 200, description: 'Notification channel deleted successfully' })
  @ApiResponse({ status: 404, description: 'Monitor or channel not found or unauthorized' })
  removeNotificationChannel(
    @Param('id') id: string,
    @Param('channelId') channelId: string,
    @CurrentUser('userId') userId: string,
  ) {
    return this.monitorsService.removeNotificationChannel(id, channelId, userId);
  }

  // 🚀 Step 6.5: Incident history logs for a monitor
  @Get(':id/incidents')
  @ApiOperation({ summary: 'Get recent incident and outage history for a monitor' })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Number of recent incidents to return (default: 50, max: 100)',
  })
  @ApiResponse({ status: 200, description: 'List of incidents ordered by startedAt DESC' })
  @ApiResponse({ status: 404, description: 'Monitor not found or unauthorized' })
  getIncidents(
    @Param('id') id: string,
    @CurrentUser('userId') userId: string,
    @Query('limit') limit?: number,
  ) {
    return this.incidentService.getIncidentsForMonitor(
      id,
      userId,
      limit ? +limit : 50,
    );
  }
}
