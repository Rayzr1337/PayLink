import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { UserService } from '../application/user.service';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UserService) {}

  @Post('register')
  @HttpCode(201)
  async register(@Body() body: unknown) {
    return this.users.register(this.asObject(body));
  }

  private asObject(body: unknown): Record<string, unknown> {
    return body !== null && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  }
}
